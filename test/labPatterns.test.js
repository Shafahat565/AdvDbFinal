'use strict';
// Unit & API tests for CSC316 MongoDB Labs 1, 3, 4, 5, 10, and 11 features.
const test = require('node:test');
const assert = require('node:assert/strict');
const { newStore, startWitness } = require('./helpers');
const { loadSettings } = require('../server/config');
const { createContext, dispatch } = require('../server/api');
const datagen = require('../server/finops/datagen');
const scanner = require('../server/finops/scanner');
const lab = require('../server/finops/labPatterns');

test('Lab 1: CRUD insertOne, deleteOne, and safe preview-before-delete (find -> deleteMany)', async () => {
  const { store } = await newStore();
  await datagen.generate(store, 'demo-co');
  const created = await lab.createResource(store, 'demo-co', { resourceId: 'vm-new-1', type: 'vm', env: 'dev', avgCpu7d: 15 });
  assert.ok(created.insertedId);
  assert.match(created.querySpec.mongosh, /db\.resources\.insertOne/);
  await assert.rejects(() => lab.createResource(store, 'demo-co', { resourceId: 'vm-new-1', type: 'vm' }), { status: 409 });

  const prev = await lab.previewCleanup(store, 'demo-co', { kind: 'old_snapshots', threshold: 90 });
  assert.equal(prev.count, 3);
  const del = await lab.executeCleanup(store, 'demo-co', { kind: 'old_snapshots', threshold: 90 });
  assert.equal(del.deletedCount, 3);
  const after = await lab.previewCleanup(store, 'demo-co', { kind: 'old_snapshots', threshold: 90 });
  assert.equal(after.count, 0);

  const one = await lab.deleteResource(store, 'demo-co', 'vm-new-1');
  assert.equal(one.deletedCount, 1);
});

test('Lab 3: nested dot notation, $in, $all, $size, $elemMatch vs dot-notation pitfall, $exists, $type, projection, sort, limit', async () => {
  const { store } = await newStore();
  await datagen.generate(store, 'demo-co');

  const rAll = await lab.searchResources(store, 'demo-co', { env: 'prod', complianceTags: 'encrypted,backup', tagMode: 'all', sort: 'cpu_desc', limit: 3 });
  assert.equal(rAll.rows.length, 3);
  assert.equal(rAll.rows[0].resourceId, 'db-prod-1');
  assert.equal(rAll.rows[0]._id, undefined); // projection _id: 0

  const rIn = await lab.searchResources(store, 'demo-co', { complianceTags: 'unverified,backup', tagMode: 'in' });
  assert.ok(rIn.totalMatched > rAll.totalMatched);

  const rSize = await lab.searchResources(store, 'demo-co', { tagSize: 3 });
  assert.ok(rSize.rows.every((r) => r.complianceTags.length === 3));

  // $elemMatch vs dot notation on checkHistory: vm-dev-02 has FO-01 passed=true AND FO-04 passed=false
  const rElem = await lab.searchResources(store, 'demo-co', { checkRule: 'FO-04', checkPassed: 'true', elemMatchMode: 'elemMatch' });
  const rDot = await lab.searchResources(store, 'demo-co', { checkRule: 'FO-04', checkPassed: 'true', elemMatchMode: 'dot' });
  assert.ok(!rElem.rows.some((r) => r.resourceId === 'vm-dev-02'));
  assert.ok(rDot.rows.some((r) => r.resourceId === 'vm-dev-02'));
  assert.equal(rDot.totalMatched, rElem.totalMatched + 1);

  const rExists = await lab.searchResources(store, 'demo-co', { hasField: 'ageDays', existsVal: 'true' });
  assert.equal(rExists.totalMatched, 4);

  const rType = await lab.searchResources(store, 'demo-co', { cpuType: 'number' });
  assert.equal(rType.totalMatched, 12);
});

test('Lab 4: 1:1 embedded dot-notation update preserves sibling fields + M:N junction unique compound index blocks E11000', async () => {
  const { store } = await newStore();
  await datagen.generate(store, 'demo-co');

  const up = await lab.updateOwnerProfile(store, 'demo-co', 'web-prod-1', { region: 'eu-central-1' });
  assert.equal(up.modifiedCount, 1);
  assert.equal(up.resource.ownerProfile.region, 'eu-central-1');
  assert.equal(up.resource.ownerProfile.team, 'web-team'); // sibling preserved!
  assert.equal(up.resource.ownerProfile.email, 'web@demo-co.internal');

  const a1 = await lab.assignPolicy(store, { resourceId: 'web-prod-2', policyCode: 'POL-TAG', quarter: '2026-Q4', priority: 'High' }, 'admin');
  assert.ok(a1.insertedId);
  await assert.rejects(
    () => lab.assignPolicy(store, { resourceId: 'web-prod-2', policyCode: 'POL-TAG', quarter: '2026-Q4' }, 'admin'),
    { status: 409, code: 11000 }
  );
  // Same resource + same policy in a DIFFERENT quarter succeeds
  const a2 = await lab.assignPolicy(store, { resourceId: 'web-prod-2', policyCode: 'POL-TAG', quarter: '2027-Q1' }, 'admin');
  assert.ok(a2.insertedId);
});

test('Lab 5: Denormalization snapshots, Bucket rollover, Computed atomic pipeline, Subset view', async () => {
  const { store } = await newStore();
  await datagen.generate(store, 'demo-co');
  await scanner.runScan(store, 'demo-co', 'analyst');
  await datagen.applyFixes(store, 'demo-co', 1);
  await scanner.runScan(store, 'demo-co', 'analyst');

  // Bucket rollover: bucket 2 starts at 2/5 -> 3 pushes fill it to 5 -> 4th push rolls over to bucket 3
  for (let i = 0; i < 3; i++) {
    const r = await lab.recordMetricReading(store, { resourceId: 'web-prod-1', time: `1${5 + i}:00`, cpuPct: 55 + i });
    assert.equal(r.rolledOver, false);
    assert.equal(r.bucket.bucketNo, 2);
  }
  const rolled = await lab.recordMetricReading(store, { resourceId: 'web-prod-1', time: '18:00', cpuPct: 60 });
  assert.equal(rolled.rolledOver, true);
  assert.equal(rolled.bucket.bucketNo, 3);
  assert.equal(rolled.bucket.count, 1);

  const pat = await lab.getPatternsSummary(store, 'demo-co');
  // Computed pattern: 2 scans (scores 19 and 69 -> sum 88, avg 44)
  assert.equal(pat.computed.totalScans, 2);
  assert.equal(pat.computed.scoreSum, 88);
  assert.equal(pat.computed.avgScore, 44);
  // Subset pattern: at most 5 top findings
  assert.ok(pat.subset.topFindings.length <= 5 && pat.subset.topFindings.length > 0);
  // Denormalization snapshot present in ledger events
  assert.ok(pat.denormalizedSnapshots.length > 0);
  assert.ok(pat.denormalizedSnapshots[0].payload.ruleTitleSnapshot);
});

test('Lab 10: Atomic $inc with $gte guard prevents negative reserve & OCC version field rejects stale writes (409)', async () => {
  const { store } = await newStore();
  await datagen.generate(store, 'demo-co'); // budget=1400, reserve=350, version=1

  const okAlloc = await lab.allocateBudgetReserve(store, 'demo-co', { amount: 150 });
  assert.equal(okAlloc.matchedCount, 1);
  assert.equal(okAlloc.budget.availableReserve, 200);
  assert.equal(okAlloc.budget.allocatedTotal, 150);

  await assert.rejects(() => lab.allocateBudgetReserve(store, 'demo-co', { amount: 500 }), { status: 409 });
  const still = await store.budgets.findOne({ project: 'demo-co' });
  assert.equal(still.availableReserve, 200); // unchanged!

  // OCC: Writer A succeeds (v1 -> v2), Writer B with stale v1 fails with 409
  const wA = await lab.updateBudgetOCC(store, 'demo-co', { expectedVersion: 1, monthlyBudget: 1600, alertThreshold: 0.85 });
  assert.equal(wA.budget.version, 2);
  assert.equal(wA.budget.monthlyBudget, 1600);
  await assert.rejects(() => lab.updateBudgetOCC(store, 'demo-co', { expectedVersion: 1, monthlyBudget: 1700 }), { status: 409 });
});

test('Lab 11 & API dispatch: Cluster/CAP endpoint and RBAC/CSRF protection on new lab routes', async () => {
  const { store } = await newStore();
  const w = await startWitness();
  try {
    await datagen.generate(store, 'demo-co');
    const ctx = createContext({ store, witness: w.witness, settings: loadSettings() });
    const login = async (u, p) => {
      const r = await dispatch(ctx, { method: 'POST', path: '/api/login', body: { username: u, password: p } });
      return { cookie: { cv_session: r.cookie.split(';')[0].split('=')[1] }, csrf: r.body.csrf };
    };
    const rev = await login('reviewer', 'reviewer123');
    const ana = await login('analyst', 'analyst123');

    // Reviewer can read /api/cluster and /api/resources
    const cl = await dispatch(ctx, { method: 'GET', path: '/api/cluster', query: { readPref: 'secondaryPreferred' }, cookies: rev.cookie });
    assert.equal(cl.status, 200);
    assert.equal(cl.body.readPreferenceUsed, 'secondaryPreferred');
    assert.equal(cl.body.replSet.members.length, 4);

    // Reviewer cannot mutate budgets (403)
    const forb = await dispatch(ctx, { method: 'PATCH', path: '/api/budgets', body: { expectedVersion: 1, monthlyBudget: 2000 }, cookies: rev.cookie, headers: { 'x-csrf-token': rev.csrf } });
    assert.equal(forb.status, 403);

    // Analyst can update budget via OCC and gets 409 on stale retry
    const ok1 = await dispatch(ctx, { method: 'PATCH', path: '/api/budgets', body: { expectedVersion: 1, monthlyBudget: 1800 }, cookies: ana.cookie, headers: { 'x-csrf-token': ana.csrf } });
    assert.equal(ok1.status, 200);
    assert.equal(ok1.body.budget.version, 2);
    const conflict = await dispatch(ctx, { method: 'PATCH', path: '/api/budgets', body: { expectedVersion: 1, monthlyBudget: 1900 }, cookies: ana.cookie, headers: { 'x-csrf-token': ana.csrf } });
    assert.equal(conflict.status, 409);
  } finally { await w.close(); }
});

test('Live Free-API Cloud Offers & Dynamic CRUD (sync, create, update, bookmark, apply, delete, E11000)', async () => {
  const { store } = await newStore();
  const liveFeeds = require('../server/finops/liveFeeds');
  // Mocked free APIs so tests are 100% deterministic offline
  const mockFetcher = async (url) => {
    if (url.includes('open.er-api.com')) return { rates: { PKR: 277.5, EUR: 0.93, GBP: 0.79, AED: 3.67 } };
    if (url.includes('prices.azure.com')) return { Items: [{ armSkuName: 'Standard_B2s', skuName: 'B2s Spot', meterName: 'B2s Spot', productName: 'Virtual Machines BS Series', armRegionName: 'eastus', retailPrice: 0.02, type: 'Consumption' }] };
    if (url.includes('api.github.com')) return { tag_name: 'v8.0.0', published_at: '2026-12-01T00:00:00Z', html_url: 'https://github.com/mongodb/mongo' };
    throw new Error('unexpected url');
  };

  const synced = await liveFeeds.syncLiveOffers(store, 'demo-co', { customFetcher: mockFetcher });
  assert.equal(synced.synced, 1);
  assert.equal(synced.fx.rates.PKR, 277.5);
  assert.equal(synced.releases.length, 2);

  // Create custom offer + E11000 duplicate check
  const created = await liveFeeds.createOffer(store, 'demo-co', { offerId: 'AWS-RI-1', provider: 'AWS', category: 'Commitment', skuName: 't4g.medium 1-Yr RI', monthlyUSD: 18.5, discountPct: 40 });
  assert.equal(created.offer.offerId, 'AWS-RI-1');
  await assert.rejects(() => liveFeeds.createOffer(store, 'demo-co', { offerId: 'AWS-RI-1', skuName: 'dup', monthlyUSD: 10 }), { status: 409 });

  // Update (bookmark + apply + price)
  const patched = await liveFeeds.updateOffer(store, 'demo-co', 'AWS-RI-1', { bookmarked: true, status: 'Applied', monthlyUSD: 16.0 });
  assert.equal(patched.offer.bookmarked, true);
  assert.equal(patched.offer.status, 'Applied');
  assert.equal(patched.offer.monthlyUSD, 16);

  // Filter & stats
  const listed = await liveFeeds.listOffers(store, 'demo-co', { bookmarked: 'true' });
  assert.equal(listed.offers.length, 1);
  assert.equal(listed.stats.applied, 1);

  // Delete
  const del = await liveFeeds.deleteOffer(store, 'demo-co', 'AWS-RI-1');
  assert.equal(del.deletedCount, 1);
});

test('Dynamic Resource Full Update (PATCH /api/resources/:id) via dot-notation $set', async () => {
  const { store } = await newStore();
  await datagen.generate(store, 'demo-co');
  const up = await lab.updateResourceFull(store, 'demo-co', 'vm-dev-01', { env: 'stage', region: 'eu-west-1', avgCpu7d: 42, scheduleOff: true });
  assert.equal(up.modifiedCount, 1);
  assert.equal(up.resource.tags.env, 'stage');
  assert.equal(up.resource.tags.owner, 'web-team'); // sibling tag preserved!
  assert.equal(up.resource.ownerProfile.region, 'eu-west-1');
  assert.equal(up.resource.avgCpu7d, 42);
  assert.equal(up.resource.scheduleOff, true);
});

test('Full FinOps Policies CRUD (create, update, assign, unassign, delete cascade) & Reserve Top-Up', async () => {
  const { store } = await newStore();
  await datagen.generate(store, 'demo-co');

  const p = await lab.createPolicy(store, { policyCode: 'POL-GPU', title: 'GPU Idle Shutdown', stage: 'Optimize', targetSavingPct: 70 });
  assert.equal(p.policy.policyCode, 'POL-GPU');
  await assert.rejects(() => lab.createPolicy(store, { policyCode: 'POL-GPU', title: 'Dup' }), { status: 409 });

  const pu = await lab.updatePolicy(store, 'POL-GPU', { title: 'GPU Night Shutdown', targetSavingPct: 60 });
  assert.equal(pu.policy.title, 'GPU Night Shutdown');
  assert.equal(pu.policy.targetSavingPct, 60);

  await lab.assignPolicy(store, { resourceId: 'web-prod-1', policyCode: 'POL-GPU', quarter: '2026-Q4' }, 'admin');
  const un = await lab.unassignPolicy(store, { resourceId: 'web-prod-1', policyCode: 'POL-GPU', quarter: '2026-Q4' });
  assert.equal(un.deletedCount, 1);

  await lab.assignPolicy(store, { resourceId: 'web-prod-2', policyCode: 'POL-GPU', quarter: '2026-Q4' }, 'admin');
  const del = await lab.deletePolicy(store, 'POL-GPU');
  assert.equal(del.deletedCount, 1);
  assert.equal(del.unlinkedAssignments, 1);

  const top = await lab.topUpBudgetReserve(store, 'demo-co', { amount: 250 });
  assert.equal(top.budget.availableReserve, 600); // 350 + 250
});
