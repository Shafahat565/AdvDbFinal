'use strict';
const { test, after } = require('node:test'); const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { newStore, startWitness, fake, clock } = require('./helpers');
const { Store } = require('../server/db');
const datagen = require('../server/finops/datagen'), scanner = require('../server/finops/scanner');
const { eventHash, GENESIS } = require('../server/hashing'); const { makeEvent } = require('../server/ledger');
const { sealDue } = require('../server/integrity/sealer'), verifier = require('../server/integrity/verifier'), monitor = require('../server/integrity/monitor');
const recovery = require('../server/integrity/recovery'), backup = require('../server/integrity/backup'), { smartEdit } = require('../server/integrity/attacks');
const { WitnessClient } = require('../server/integrity/witnessClient');
after(() => clock.setClock(null));
const P = 'demo-co', kinds = (rep) => rep.layer2.problems.map((p) => p.kind);

async function prepared() {            // one scan, the minute ends, seal and anchor it
  const { store, fc } = await newStore(), w = await startWitness();
  await datagen.generate(store, P); await scanner.runScan(store, P, 'analyst'); fc.advance({ minutes: 2 }); await sealDue(store, w.witness, 5);
  return { store, fc, witness: w.witness, close: w.close };
}
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cvb-'));

test('a clean database verifies', async () => {
  const { store, witness, close } = await prepared(); const rep = await verifier.verifyAll(store, witness);
  assert.ok(rep.ok && rep.layer2.checked === 1 && rep.layer1.issues.length === 0); assert.equal(await store.receipts.countDocuments({}), 1); assert.ok(await witness.health()); await close();
});
test('the running minute is not sealed until it ends', async () => {
  const { store, fc } = await newStore(), w = await startWitness(); await datagen.generate(store, P); await scanner.runScan(store, P, 'a');
  assert.equal((await sealDue(store, w.witness, 5)).length, 0); fc.advance({ seconds: 30 }); assert.equal((await sealDue(store, w.witness, 5)).length, 0);
  fc.advance({ seconds: 40 }); assert.equal((await sealDue(store, w.witness, 5)).length, 1); await w.close();
});
test('edit without recomputing the hash', async () => {
  const { store, witness, close } = await prepared();
  await store.events.updateOne({ recordId: `${P}/FO-04/vm-dev-02`, seq: 1 }, { $set: { 'payload.monthlySaving': 9999 } });
  const rep = await verifier.verifyAll(store, witness); assert.ok(!rep.ok && kinds(rep).includes('MODIFIED') && rep.layer1.issues.length > 0); await close();
});
test('edit with a recomputed hash is caught only by the witness', async () => {
  const { store, witness, close } = await prepared();
  const ev = await store.events.findOne({ recordId: `${P}/FO-04/vm-dev-02`, seq: 1 }); ev.payload.monthlySaving = 9999; ev.entryHash = eventHash(ev); await store.events.replaceOne({ _id: ev._id }, ev);
  const rep = await verifier.verifyAll(store, witness); assert.equal(rep.layer1.issues.length, 0); assert.ok(kinds(rep).includes('MODIFIED')); await close();
});
test('deleting the last event fools layer 1 but not layer 2', async () => {
  const { store, witness, close } = await prepared(); await store.events.deleteOne({ recordId: `${P}/FO-02/account-budget`, seq: 1 });
  const rep = await verifier.verifyAll(store, witness); assert.ok(rep.layer1.issues.length === 0 && JSON.stringify(kinds(rep)) === '["MISSING"]'); await close();
});
test('an extra (forged) event is detected', async () => {
  const { store, witness, close } = await prepared();
  await store.events.insertOne(makeEvent(`${P}/FO-99/fake`, 1, 'FINDING_FIXED', { project: P, rule: 'FO-99' }, 'mallory', GENESIS, '2026-11-11T12:00:01.000Z'));
  assert.ok(kinds(await verifier.verifyAll(store, witness)).includes('EXTRA')); await close();
});
test('a tampered batch shows BATCH_TAMPERED and WITNESS_MISMATCH', async () => {
  const { store, witness, close } = await prepared(); const b = await store.batches.findOne({}); await store.batches.updateOne({ _id: b._id }, { $set: { root: 'a'.repeat(64) } });
  const k = kinds(await verifier.verifyAll(store, witness)); assert.ok(k.includes('BATCH_TAMPERED') && k.includes('WITNESS_MISMATCH')); await close();
});
test('a witness that is down is reported, never hidden', async () => {
  const { store, close, witness } = await prepared(); const dead = new WitnessClient('http://127.0.0.1:1', 'wt', 'rt', 500);
  const rep = await verifier.verifyAll(store, dead); assert.ok(rep.layer2.witnessReachable === false && !rep.ok); await close(); void witness;
});
test('the sealer retries anchoring when the witness was down', async () => {
  const { store, fc } = await newStore(), w = await startWitness(); await datagen.generate(store, P); await scanner.runScan(store, P, 'a'); fc.advance({ minutes: 2 });
  const dead = new WitnessClient('http://127.0.0.1:1', 'wt', 'rt', 500), res = await sealDue(store, dead, 5);
  assert.ok(res[0].error && (await store.receipts.countDocuments({})) === 0 && (await store.batches.countDocuments({})) === 1);
  const res2 = await sealDue(store, w.witness, 5); assert.ok(res2[0].anchored && (await store.receipts.countDocuments({})) === 1 && (await verifier.verifyAll(store, w.witness)).ok); await w.close();
});
test('the witness refuses to overwrite an anchor', async () => {
  const { store, witness, close } = await prepared(); const b = await store.batches.findOne({});
  await assert.rejects(witness.anchor({ ...b, batchHash: 'b'.repeat(64) }), /409/); await close();
});
test('an inclusion proof checks out against the witness root', async () => {
  const { store, witness, close } = await prepared(); const r = await verifier.proveEvent(store, witness, `${P}/FO-02/account-budget`, 1);
  assert.ok(r.ok && r.rootFrom === 'witness' && r.proofSteps >= 1); await close();
});
test('ransomware wipe is detected and recovered from a backup', async () => {
  const { store, witness, close } = await prepared(); const [folder, manifest] = await backup.makeBackup(store, tmp()); const n = await store.events.countDocuments({});
  assert.ok(backup.checkBackup(folder)[0] && manifest.files['events.jsonl'].documents === n);
  await store.events.deleteMany({}); const rep = await verifier.verifyAll(store, witness); assert.equal(kinds(rep).filter((k) => k === 'MISSING').length, n);
  const out = await recovery.recover(store, witness, [new recovery.BackupFileSource(folder)]); assert.ok(out.restored === n && out.failed === 0 && out.after.ok); await close();
});
test('recovery from the delayed replica restores only the damaged records', async () => {
  const { store, witness, close } = await prepared(); fake.cloneServer('mongodb://primary', 'mongodb://delayed');
  const delayed = new Store(new fake.FakeClient('mongodb://delayed'), 'cvf_test', false), victim = { recordId: `${P}/FO-04/vm-dev-02`, seq: 1 };
  await store.events.updateOne(victim, { $set: { 'payload.severity': 'Low' } }); await store.events.deleteOne({ recordId: `${P}/FO-02/account-budget`, seq: 1 });
  const out = await recovery.recover(store, witness, [new recovery.DelayedReplicaSource(delayed)]);
  assert.ok(out.restored === 2 && out.after.ok); assert.equal(await store.quarantine.countDocuments({ recordId: victim.recordId }), 1);
  assert.equal((await store.events.findOne(victim)).payload.severity, 'High'); await close();
});
test('recovery refuses a poisoned backup', async () => {
  const { store, witness, close } = await prepared(); const [folder] = await backup.makeBackup(store, tmp()), file = path.join(folder, 'events.jsonl');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replaceAll('"severity":"High"', '"severity":"Low"'));
  assert.ok(!backup.checkBackup(folder)[0]); await store.events.deleteMany({ recordId: `${P}/FO-04/vm-dev-02` });
  const out = await recovery.recover(store, witness, [new recovery.BackupFileSource(folder)]);
  assert.ok(out.failed >= 1 && !out.after.ok); assert.equal(await store.events.countDocuments({ recordId: `${P}/FO-04/vm-dev-02` }), 0); await close();
});
test('the monitor raises alerts for updates and deletes but not inserts', async () => {
  const { store } = await newStore();
  assert.equal(await monitor.handleChange(store, { operationType: 'insert', ns: { coll: 'events' } }), null);
  const a = await monitor.handleChange(store, { operationType: 'update', ns: { coll: 'events' }, documentKey: { _id: 'x1' }, updateDescription: { updatedFields: { 'payload.severity': 'Low' } } });
  assert.ok(a.severity === 'critical' && a.kind === 'EVENT_UPDATED' && JSON.stringify(a.detail.fields) === '["payload.severity"]');
  assert.equal(await monitor.handleChange(store, { operationType: 'delete', ns: { coll: 'alerts' } }), null);
  await monitor.setMaintenance(store, true); const b = await monitor.handleChange(store, { operationType: 'delete', ns: { coll: 'events' }, documentKey: { _id: 'x2' } });
  assert.ok(b.severity === 'info' && b.expected === true); assert.equal(await store.alerts.countDocuments({}), 2);
});
test('a smart edit of a multi-event chain fools layer 1 only', async () => {
  const { store, fc } = await newStore(), w = await startWitness(); await datagen.generate(store, P); await scanner.runScan(store, P, 'a'); await datagen.applyFixes(store, P, 1); await scanner.runScan(store, P, 'a');
  fc.advance({ minutes: 2 }); await sealDue(store, w.witness, 5); await smartEdit(store, `${P}/FO-04/vm-dev-02`, 1, (e) => { e.payload.monthlySaving = 9999; });
  const rep = await verifier.verifyAll(store, w.witness); assert.equal(rep.layer1.issues.length, 0);
  assert.deepEqual(rep.layer2.problems.map((p) => `${p.kind}:${p.seq}`).sort(), ['MODIFIED:1', 'MODIFIED:2']); await w.close();
});
