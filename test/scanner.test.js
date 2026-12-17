'use strict';
const { test, after } = require('node:test'); const assert = require('node:assert');
const { newStore, clock } = require('./helpers');
const analytics = require('../server/finops/analytics'), datagen = require('../server/finops/datagen'), scanner = require('../server/finops/scanner'), rules = require('../server/finops/rules');
const { verifyChains } = require('../server/ledger');
after(() => clock.setClock(null));
const P = 'demo-co';
const open = async (store) => new Set((await store.findings.find({ status: 'OPEN' }).toArray()).map((d) => `${d.rule}:${d.resource}`));

test('data generation and aggregation analytics', async () => {
  const { store } = await newStore(); const info = await datagen.generate(store, P);
  assert.equal(info.resources, 25); assert.ok(info.cost_items > 2000);
  const daily = await analytics.dailyTotals(store, P);
  assert.equal(daily.length, 90); assert.equal(daily[daily.length - 1][0], '2026-11-11');
  const spike = daily.find((d) => d[0] === '2026-11-09')[1], avg = daily.filter((d) => d[0] !== '2026-11-09').reduce((s, d) => s + d[1], 0) / 89;
  assert.ok(spike > 1.3 * avg);
  assert.deepEqual(Object.keys((await analytics.monthlyByService(store, P))['2026-11']).sort(), ['compute', 'network', 'storage']);
  const byProj = Object.fromEntries((await analytics.costByProjectTag(store, P, '2026-10-01')).map((r) => [r.project, r.cost]));
  assert.ok('UNTAGGED' in byProj && 'platform' in byProj);
  const bs = await analytics.budgetStatus(store, P);
  assert.ok(bs.budget === 1400 && bs.spent > 0 && bs.alertThreshold === null && bs.forecast > bs.spent && bs.variancePct > 0);
});
test('the first scan finds every planted problem', async () => {
  const { store } = await newStore(); await datagen.generate(store, P); const r = await scanner.runScan(store, P, 'analyst');
  const got = await open(store);
  for (const k of ['FO-02:account-budget', 'FO-03:day-2026-11-09', 'FO-04:vm-dev-02', 'FO-04:vm-tmp-9', 'FO-05:vm-test-1', 'FO-06:disk-old-7', 'FO-06:disk-old-8', 'FO-07:snap-db-2026-05',
    'FO-07:snap-db-2026-06', 'FO-07:snap-web-2026-07', 'FO-08:vm-dev-01', 'FO-08:vm-dev-03', 'FO-01:vm-analytics-1', 'FO-01:vm-tmp-9']) assert.ok(got.has(k), k);
  assert.ok(r.open === got.size && got.size === 14 && r.score === 19 && r.scanNo === 1 && r.estimatedMonthlySaving > 200);
  assert.equal((await verifyChains(store)).issues.length, 0);
});
test('a rescan without changes only adds SCAN_DONE', async () => {
  const { store } = await newStore(); await datagen.generate(store, P); await scanner.runScan(store, P, 'a');
  const n = await store.events.countDocuments({}); const r = await scanner.runScan(store, P, 'a');
  assert.ok((await store.events.countDocuments({})) === n + 1 && r.scanNo === 2 && r.raised === 0 && r.fixed === 0);
});
test('fixes give FIXED events and better scores', async () => {
  const { store } = await newStore(); await datagen.generate(store, P); await scanner.runScan(store, P, 'a');
  await datagen.applyFixes(store, P, 1); const r1 = await scanner.runScan(store, P, 'a'); assert.ok(r1.score === 69 && r1.fixed > 0);
  await datagen.applyFixes(store, P, 2); const r2 = await scanner.runScan(store, P, 'a'); assert.ok(r2.score === 90 && r2.open === 1);
  assert.equal((await store.events.findOne({ recordId: `${P}/FO-04/vm-dev-02`, seq: 2 })).type, 'FINDING_FIXED');
  assert.equal((await verifyChains(store)).issues.length, 0);
});
test('a finding is REOPENED when the problem returns', async () => {
  const { store } = await newStore(); await datagen.generate(store, P); await scanner.runScan(store, P, 'a'); await datagen.applyFixes(store, P, 1); await scanner.runScan(store, P, 'a');
  await store.budgets.updateOne({ project: P }, { $set: { alertThreshold: null } }); const r = await scanner.runScan(store, P, 'a');
  assert.equal(r.reopened, 1);
  assert.deepEqual((await store.events.find({ recordId: `${P}/FO-02/account-budget` }).sort({ seq: 1 }).toArray()).map((e) => e.type), ['FINDING_RAISED', 'FINDING_FIXED', 'FINDING_REOPENED']);
});
test('a scan is all-or-nothing', async () => {
  const { store } = await newStore(); await datagen.generate(store, P);
  const orig = store.events.insertOne.bind(store.events); let n = 0;
  store.events.insertOne = async (...a) => { if (++n === 6) throw new Error('disk full'); return orig(...a); };
  await assert.rejects(scanner.runScan(store, P, 'a'), /disk full/);
  assert.ok((await store.events.countDocuments({})) === 0 && (await store.findings.countDocuments({})) === 0);
});
test('rule unit checks', () => {
  const ctx = { resources: [{ resourceId: 'v', type: 'vm', size: 'xlarge', avgCpu7d: 6, peakCpu7d: 10, tags: { env: 'test' } }], budget: { monthlyBudget: 100, alertThreshold: 0.5 }, daily: [], monthlyCost: { v: 100 }, today: '2026-11-11' };
  assert.deepEqual(new Set(rules.evaluate(ctx).map((f) => f.rule)), new Set(['FO-01', 'FO-05', 'FO-08'])); assert.equal(rules.score([]), 100);
});
