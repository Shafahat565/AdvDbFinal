'use strict';
const { test, after } = require('node:test'); const assert = require('node:assert');
const { newStore, clock } = require('./helpers');
const { GENESIS } = require('../server/hashing');
const { appendEvent, verifyChains, history, makeEvent, rebuildFindingsCurrent } = require('../server/ledger');
const datagen = require('../server/finops/datagen'), scanner = require('../server/finops/scanner');
after(() => clock.setClock(null));
const RID = 'p/FO-04/vm-1', PAY = { project: 'p', rule: 'FO-04', stage: 'Optimize', severity: 'High', resource: 'vm-1', monthlySaving: 10 };
async function chain(store, n = 3) { for (let i = 0; i < n; i++) await appendEvent(store, RID, i === 0 ? 'FINDING_RAISED' : 'FINDING_FIXED', PAY, 'tester'); }

test('chain links and verifies', async () => {
  const { store } = await newStore(); await chain(store, 3);
  const evs = await history(store, RID);
  assert.deepEqual(evs.map((e) => e.seq), [1, 2, 3]); assert.equal(evs[0].prevHash, GENESIS); assert.equal(evs[1].prevHash, evs[0].entryHash);
  const r = await verifyChains(store); assert.deepEqual([r.issues.length, r.events, r.chains], [0, 3, 1]);
});
test('an edit is detected by layer 1', async () => {
  const { store } = await newStore(); await chain(store);
  await store.events.updateOne({ recordId: RID, seq: 2 }, { $set: { 'payload.severity': 'Low' } });
  assert.ok((await verifyChains(store)).issues.some((i) => i.problem === 'BAD_HASH'));
});
test('a deleted middle event is detected', async () => {
  const { store } = await newStore(); await chain(store); await store.events.deleteOne({ recordId: RID, seq: 2 });
  const p = (await verifyChains(store)).issues.map((i) => i.problem); assert.ok(p.includes('GAP') && p.includes('BROKEN_LINK'));
});
test('a deleted tail is NOT detected by layer 1 (the reason layer 2 exists)', async () => {
  const { store } = await newStore(); await chain(store); await store.events.deleteOne({ recordId: RID, seq: 3 });
  assert.equal((await verifyChains(store)).issues.length, 0);
});
test('the unique index blocks a duplicate sequence number', async () => {
  const { store } = await newStore(); await chain(store, 1);
  await assert.rejects(store.events.insertOne(makeEvent(RID, 1, 'FINDING_RAISED', {}, 'x', GENESIS)), (e) => e.code === 11000);
});
test('the validator rejects malformed events', async () => {
  const { store } = await newStore();
  const bad = makeEvent(RID, 1, 'FINDING_RAISED', {}, 'x', GENESIS); bad.type = 'SOMETHING_ELSE';
  await assert.rejects(store.events.insertOne(bad), (e) => e.code === 121);
  const bad2 = makeEvent(RID, 1, 'FINDING_RAISED', {}, 'x', GENESIS); bad2.prevHash = 'short';
  await assert.rejects(store.events.insertOne(bad2), (e) => e.code === 121);
});
test('the findings cache can be rebuilt from the events', async () => {
  const { store } = await newStore(); await datagen.generate(store, 'demo-co'); await scanner.runScan(store, 'demo-co', 't');
  const snap = async () => Object.fromEntries((await store.findings.find({}).toArray()).map((d) => [d.recordId, d.status]));
  const before = await snap(); await store.findings.deleteMany({});
  assert.equal(await rebuildFindingsCurrent(store), Object.keys(before).length); assert.deepEqual(await snap(), before);
});
