'use strict';
// The whole JSON API as plain functions: dispatch(ctx, req) -> { status, body, cookie }.
// Express (server/app.js) only translates HTTP to this shape, so the logic is testable without a web server.
const crypto = require('crypto');
const clock = require('./clock');
const { checkPassword } = require('./schema');
const { sign, verify } = require('./auth');
const { history, verifyChains } = require('./ledger');
const analytics = require('./finops/analytics'), datagen = require('./finops/datagen'), scanner = require('./finops/scanner'), rules = require('./finops/rules'), lab = require('./finops/labPatterns'), liveFeeds = require('./finops/liveFeeds');
const sealer = require('./integrity/sealer'), verifier = require('./integrity/verifier'), backup = require('./integrity/backup'), recovery = require('./integrity/recovery');

const ROLE_CAN = { load: ['analyst', 'admin'], fix1: ['analyst', 'admin'], fix2: ['analyst', 'admin'], scan: ['analyst', 'admin'], seal: ['analyst', 'admin'],
  verify: ['analyst', 'reviewer', 'admin'], backup: ['admin'], recover: ['admin'], ack: ['analyst', 'reviewer', 'admin'] };
const COOKIE = 'cv_session';
const ok = (body, extra = {}) => ({ status: 200, body, ...extra });
const err = (status, message) => ({ status, body: { error: message } });

function createContext({ store, witness, settings, sourcesFactory }) {
  return { store, witness, settings, project: settings.project, sourcesFactory: sourcesFactory || (async () => []), state: { verify: null, proof: null } };
}
const verifySummary = (v) => v && { ok: v.ok, finishedAt: v.finishedAt, layer1: { chains: v.layer1.chains, events: v.layer1.events, issues: v.layer1.issues },
  layer2: { checked: v.layer2.checked, ok: v.layer2.ok, problems: v.layer2.problems, witnessReachable: v.layer2.witnessReachable, unsealedBuckets: v.layer2.unsealedBuckets } };

const routes = {
  async 'GET /api/me'(ctx, req, me) {
    const critical = await ctx.store.alerts.countDocuments({ severity: 'critical', ack: false });
    return ok({ user: { name: me.name, role: me.role }, csrf: me.csrf, project: ctx.project, criticalAlerts: critical, can: Object.fromEntries(Object.entries(ROLE_CAN).map(([k, v]) => [k, v.includes(me.role)])) });
  },
  async 'GET /api/dashboard'(ctx) {
    const { store, project } = ctx;
    const lastEv = await store.events.findOne({ recordId: `${project}/scan`, type: 'SCAN_DONE' }, { sort: { seq: -1 } });
    const scans = (await store.events.find({ recordId: `${project}/scan` }).sort({ seq: -1 }).limit(8).toArray()).reverse();
    const top = await store.findings.find({ status: 'OPEN' }).sort({ sevRank: -1, monthlySaving: -1 }).limit(6).toArray();
    const computed = await store.project_stats.findOne({ project }, { projection: { _id: 0 } });
    const subsetView = await store.dashboard_views.findOne({ project }, { projection: { _id: 0 } });
    return ok({ last: lastEv ? { ...lastEv.payload, scanNo: lastEv.seq, ts: lastEv.ts } : null, trend: scans.map((s) => ({ no: s.seq, score: s.payload.score })),
      budget: await analytics.budgetStatus(store, project), coverage: await analytics.tagCoverage(store, project, clock.daysAgo(29)), top,
      computed, subsetView, verify: verifySummary(ctx.state.verify), titles: Object.fromEntries(Object.values(rules.RULES).map((r) => [r.id, r.title])) });
  },
  async 'GET /api/findings'(ctx, req) {
    const { stage = '', status = 'OPEN' } = req.query, q = {};
    if (stage) q.stage = stage; if (status !== 'ALL') q.status = status;
    const rows = await ctx.store.findings.find(q).toArray();
    rows.sort((a, b) => (a.status < b.status ? 1 : a.status > b.status ? -1 : 0) || b.sevRank - a.sevRank || (b.monthlySaving || 0) - (a.monthlySaving || 0));
    const counts = {}; for (const s of ['Inform', 'Optimize', 'Operate']) counts[s] = await ctx.store.findings.countDocuments({ stage: s, status: 'OPEN' });
    return ok({ rows, counts, totalOpen: Object.values(counts).reduce((a, b) => a + b, 0), rules: rules.RULES });
  },
  async 'GET /api/costs'(ctx) {
    const { store, project } = ctx, monthly = await analytics.monthlyByService(store, project);
    const spikes = (await store.findings.find({ rule: 'FO-03', status: 'OPEN' }).toArray()).map((f) => f.resource.slice(4));
    const waste = await store.findings.find({ status: 'OPEN', monthlySaving: { $gt: 0 } }).sort({ monthlySaving: -1 }).toArray();
    const budgetDoc = await store.budgets.findOne({ project }, { projection: { _id: 0 } });
    return ok({ budget: await analytics.budgetStatus(store, project), budgetDoc, monthly: Object.fromEntries(Object.entries(monthly).slice(-4)),
      monthlyBudget: (budgetDoc || {}).monthlyBudget || 0, daily: (await analytics.dailyTotals(store, project)).slice(-30), spikes,
      alloc: await analytics.costByProjectTag(store, project, clock.daysAgo(29)), waste, saving: Math.round(waste.reduce((s, w) => s + w.monthlySaving, 0) * 100) / 100 });
  },
  async 'GET /api/integrity'(ctx) {
    const { store } = ctx, batches = await store.batches.find({}).sort({ bucket: -1 }).limit(15).toArray();
    const receipts = new Set((await store.receipts.find({}, { projection: { bucket: 1 } }).toArray()).map((r) => r.bucket));
    const v = ctx.state.verify, bad = {};
    if (v) for (const p of v.layer2.problems) (bad[p.bucket] = bad[p.bucket] || []).push(p.kind);
    return ok({ batches: batches.map((b) => ({ bucket: b.bucket, count: b.count, root: b.root, receipt: receipts.has(b.bucket), problems: [...new Set(bad[b.bucket] || [])] })),
      verify: verifySummary(v), nEvents: await store.events.estimatedDocumentCount(), witnessUp: await ctx.witness.health(), proof: ctx.state.proof });
  },
  async 'GET /api/alerts'(ctx) { return ok({ rows: await ctx.store.alerts.find({}).sort({ ts: -1 }).limit(50).toArray() }); },
  async 'GET /api/history'(ctx, req) {
    const rid = req.query.record || '', events = rid ? await history(ctx.store, rid) : [];
    const chain = rid ? await verifyChains(ctx.store, [rid]) : { issues: [] };
    return ok({ rid, events, bad: chain.issues.map((i) => i.seq), known: (await ctx.store.findings.find({}, { projection: { recordId: 1 } }).sort({ recordId: 1 }).toArray()).map((d) => d.recordId) });
  },
  async 'GET /api/prove'(ctx, req) {
    const rid = req.query.record || '', seq = Number(req.query.seq || 1);
    ctx.state.proof = { ...(await verifier.proveEvent(ctx.store, ctx.witness, rid, seq)), record: rid, seq };
    return ok(ctx.state.proof);
  },
  async 'GET /api/summary'(ctx) {
    const last = await ctx.store.events.findOne({ recordId: `${ctx.project}/scan` }, { sort: { seq: -1 } });
    return ok({ project: ctx.project, lastScan: last ? { ...last.payload, scanNo: last.seq } : null, budget: await analytics.budgetStatus(ctx.store, ctx.project) });
  },
  async 'GET /api/verify'(ctx) { return ok(await verifier.verifyAll(ctx.store, ctx.witness)); },
  // ─── CSC316 Labs 1, 3, 4, 5, 10, 11 Endpoints ───
  async 'GET /api/resources'(ctx, req) { return ok(await lab.searchResources(ctx.store, ctx.project, req.query)); },
  async 'POST /api/resources'(ctx, req) { return ok(await lab.createResource(ctx.store, ctx.project, req.body || {})); },
  async 'POST /api/resources/cleanup/preview'(ctx, req) { return ok(await lab.previewCleanup(ctx.store, ctx.project, req.body || {})); },
  async 'POST /api/resources/cleanup/execute'(ctx, req) { return ok(await lab.executeCleanup(ctx.store, ctx.project, req.body || {})); },
  async 'GET /api/policies'(ctx) { return ok(await lab.listPolicies(ctx.store)); },
  async 'POST /api/policies'(ctx, req) { return ok(await lab.createPolicy(ctx.store, req.body || {})); },
  async 'POST /api/policies/assign'(ctx, req, me) { return ok(await lab.assignPolicy(ctx.store, req.body || {}, me.name)); },
  async 'POST /api/policies/unassign'(ctx, req) { return ok(await lab.unassignPolicy(ctx.store, req.body || {})); },
  async 'GET /api/patterns'(ctx) { return ok(await lab.getPatternsSummary(ctx.store, ctx.project)); },
  async 'POST /api/metrics'(ctx, req) { return ok(await lab.recordMetricReading(ctx.store, req.body || {})); },
  async 'GET /api/budgets'(ctx) { return ok({ budget: await ctx.store.budgets.findOne({ project: ctx.project }, { projection: { _id: 0 } }) }); },
  async 'POST /api/budgets/allocate'(ctx, req) { return ok(await lab.allocateBudgetReserve(ctx.store, ctx.project, req.body || {})); },
  async 'POST /api/budgets/topup'(ctx, req) { return ok(await lab.topUpBudgetReserve(ctx.store, ctx.project, req.body || {})); },
  async 'PATCH /api/budgets'(ctx, req) { return ok(await lab.updateBudgetOCC(ctx.store, ctx.project, req.body || {})); },
  async 'GET /api/cluster'(ctx, req) { return ok(await lab.clusterInfo(ctx.store, ctx.project, req.query.readPref)); },
  // ─── Live Free-API Cloud Offers & FX Rates ───
  async 'GET /api/fx'() { return ok(await liveFeeds.fetchLiveRates()); },
  async 'GET /api/offers'(ctx, req) { return ok(await liveFeeds.listOffers(ctx.store, ctx.project, req.query)); },
  async 'POST /api/offers/sync'(ctx) { return ok(await liveFeeds.syncLiveOffers(ctx.store, ctx.project)); },
  async 'POST /api/offers'(ctx, req) { return ok(await liveFeeds.createOffer(ctx.store, ctx.project, req.body || {})); },
};

async function doAction(ctx, name, me) {
  const { store, witness, settings, project } = ctx;
  switch (name) {
    case 'load': { const i = await datagen.generate(store, project); return `Demo data loaded: ${i.resources} resources, ${i.cost_items} cost rows.`; }
    case 'fix1': case 'fix2': return 'Applied: ' + (await datagen.applyFixes(store, project, name === 'fix1' ? 1 : 2)).join('; ');
    case 'scan': { const r = await scanner.runScan(store, project, me.name); return `Scan #${r.scanNo} stored: score ${r.score}, ${r.open} open, ${r.raised} new, ${r.fixed} fixed.`; }
    case 'seal': { const res = await sealer.sealDue(store, witness, settings.sealGrace, true); return `Sealed ${res.length} minute(s); anchored: ${res.filter((r) => r.anchored).length}.`; }
    case 'verify': { ctx.state.verify = await verifier.verifyAll(store, witness); ctx.state.proof = null; return ctx.state.verify.ok ? 'Verification finished: ALL OK' : 'Verification finished: PROBLEMS FOUND'; }
    case 'backup': { const [folder] = await backup.makeBackup(store, settings.backupDir); return `Backup written to ${folder}`; }
    case 'recover': { const out = await recovery.recover(store, witness, await ctx.sourcesFactory()); ctx.state.verify = out.after; ctx.state.proof = null; return `Recovery: ${out.restored} restored, ${out.failed} failed. Verification after: ${out.after.ok ? 'OK' : 'STILL PROBLEMS'}`; }
    case 'ack': await store.alerts.updateMany({ ack: false }, { $set: { ack: true } }); return 'Alerts acknowledged.';
    default: throw new Error('unknown action');
  }
}

async function dispatch(ctx, req) {
  const { method, path } = req;
  try {
    if (method === 'POST' && path === '/api/login') {
      const u = await ctx.store.users.findOne({ username: String(req.body.username || '') });
      if (!u || !checkPassword(String(req.body.password || ''), u.salt, u.pwHash)) return err(401, 'Wrong username or password.');
      const me = { name: u.username, role: u.role, csrf: crypto.randomBytes(16).toString('hex') };
      return { status: 200, body: { user: { name: me.name, role: me.role }, csrf: me.csrf }, cookie: `${COOKIE}=${sign(ctx.settings.secretKey, me)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=28800` };
    }
    if (method === 'POST' && path === '/api/logout') return { status: 200, body: { ok: true }, cookie: `${COOKIE}=; HttpOnly; Path=/; Max-Age=0` };
    const me = verify(ctx.settings.secretKey, (req.cookies || {})[COOKIE]);
    if (!me) return err(401, 'Please sign in.');
    const m = path.match(/^\/api\/action\/(\w+)$/);
    if (method === 'POST' && m) {
      if ((req.headers || {})['x-csrf-token'] !== me.csrf) return err(400, 'bad CSRF token');
      if (!(ROLE_CAN[m[1]] || []).includes(me.role)) return err(403, 'Your role may not do this.');
      try { return ok({ ok: true, message: await doAction(ctx, m[1], me) }); } catch (e) { return ok({ ok: false, message: `${m[1]} failed: ${e.message}` }); }
    }
    if (method !== 'GET') {
      if ((req.headers || {})['x-csrf-token'] !== me.csrf) return err(400, 'bad CSRF token');
      if (!['analyst', 'admin'].includes(me.role)) return err(403, 'Your role may not modify resources or policies.');
    }
    const pm = path.match(/^\/api\/resources\/([^/]+)\/profile$/);
    if (method === 'PATCH' && pm) return ok(await lab.updateOwnerProfile(ctx.store, ctx.project, decodeURIComponent(pm[1]), req.body || {}));
    const rm = path.match(/^\/api\/resources\/([^/]+)$/);
    if (method === 'PATCH' && rm) return ok(await lab.updateResourceFull(ctx.store, ctx.project, decodeURIComponent(rm[1]), req.body || {}));
    if (method === 'DELETE' && rm) return ok(await lab.deleteResource(ctx.store, ctx.project, decodeURIComponent(rm[1])));
    const polm = path.match(/^\/api\/policies\/([^/]+)$/);
    if (method === 'PATCH' && polm) return ok(await lab.updatePolicy(ctx.store, decodeURIComponent(polm[1]), req.body || {}));
    if (method === 'DELETE' && polm) return ok(await lab.deletePolicy(ctx.store, decodeURIComponent(polm[1])));
    const om = path.match(/^\/api\/offers\/([^/]+)$/);
    if (method === 'PATCH' && om) return ok(await liveFeeds.updateOffer(ctx.store, ctx.project, decodeURIComponent(om[1]), req.body || {}));
    if (method === 'DELETE' && om) return ok(await liveFeeds.deleteOffer(ctx.store, ctx.project, decodeURIComponent(om[1])));
    const h = routes[`${method} ${path}`];
    return h ? await h(ctx, req, me) : err(404, 'not found');
  } catch (e) { return { status: e.status || 500, body: { error: e.message, ...(e.querySpec ? { querySpec: e.querySpec } : {}), ...(e.current ? { current: e.current } : {}), ...(e.budget ? { budget: e.budget } : {}) } }; }
}
module.exports = { createContext, dispatch, ROLE_CAN };
