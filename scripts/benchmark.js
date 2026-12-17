'use strict';
/* Four small experiments for the report.   node scripts/benchmark.js [--compute-only] [--events 2000] [--fake]
   E1 write cost       insert_one vs appendEvent (find last + hash + insert), w=1 vs w=majority
   E2 sealing cost     Merkle root for 100 / 1 000 / 10 000 / 100 000 leaves (pure computation) + sealing a real batch
   E3 verification     time to verify N events (Layer 1 + Layer 2)
   E4 recovery         surgical recovery of 1 % damaged records vs reading everything                                */
const os = require('os'), fs = require('fs'), path = require('path');
const { setup, banner, run, flag, opt } = require('./_common'); const { merkleRoot, sha256Hex } = require('../server/hashing');
const ms = () => Number(process.hrtime.bigint()) / 1e6;
run(async () => {
  banner('E2a  Merkle root computation time (pure CPU, no database)'); console.log(`  ${'leaves'.padStart(9)} ${'time (ms)'.padStart(11)} ${'per leaf (us)'.padStart(14)}`);
  for (const n of [100, 1000, 10000, 100000]) { const leaves = Array.from({ length: n }, (_, i) => sha256Hex(String(i))); const t = ms(); merkleRoot(leaves); const dt = ms() - t;
    console.log(`  ${n.toLocaleString().padStart(9)} ${dt.toFixed(1).padStart(11)} ${((dt * 1000) / n).toFixed(2).padStart(14)}`); }
  if (flag('--compute-only')) return;
  const { store, witness, settings, cleanup } = await setup({ fake: flag('--fake') });
  const { Store } = require('../server/db'), { initDb } = require('../server/schema'), { appendEvent, makeEvent } = require('../server/ledger'), clock = require('../server/clock');
  const sealer = require('../server/integrity/sealer'), verifier = require('../server/integrity/verifier'), recovery = require('../server/integrity/recovery'), backup = require('../server/integrity/backup');
  const bench = new Store(store.client, settings.dbName + '_bench', store.majority), raw = new Store(store.client, settings.dbName + '_bench', false); await initDb(bench);
  const N = Number(opt('--events', 2000)), M = Math.min(N, 300), payload = { project: 'b', rule: 'FO-04', stage: 'Optimize', severity: 'High', resource: 'x', detail: 'd', monthlySaving: 1 };
  const timed = async (fn, n) => { const xs = []; for (let i = 0; i < n; i++) { const t = ms(); await fn(i); xs.push(ms() - t); } xs.sort((a, b) => a - b); return [xs.reduce((a, b) => a + b, 0) / n, xs[Math.floor(n * 0.95)] ?? xs[n - 1]]; };
  const line = (l, [m, p]) => console.log(`  ${l.padEnd(32)} mean ${m.toFixed(2)} ms   p95 ${p.toFixed(2)} ms`);
  banner(`E1  Write cost (${M} writes each)`);
  line('raw insertOne, w=1', await timed((i) => raw.events.insertOne(makeEvent(`b/raw/${i}`, 1, 'FINDING_RAISED', payload, 'bench', '0'.repeat(64))), M));
  line('appendEvent (hash+chain), w=1', await timed((i) => appendEvent(raw, `b/ae1/${i}`, 'FINDING_RAISED', payload, 'bench'), M));
  line('appendEvent, w=majority', await timed((i) => appendEvent(bench, `b/aem/${i}`, 'FINDING_RAISED', payload, 'bench'), M));
  banner(`E2b  Seal everything written so far (${N} new events plus the E1 writes)`);
  for (let i = 0; i < N; i++) await appendEvent(raw, `b/seal/${i}`, 'FINDING_RAISED', payload, 'bench');
  clock.setClock(() => new Date(Date.now() + 5 * 60000));
  let t = ms(); const res = await sealer.sealDue(bench, witness, 0, true); console.log(`  sealed ${res.reduce((s, r) => s + r.count, 0)} events in ${(ms() - t).toFixed(0)} ms (incl. witness round-trip)`);
  banner('E3  Verification time'); t = ms(); const rep = await verifier.verifyAll(bench, witness); console.log(`  verifyAll: ${(ms() - t).toFixed(0)} ms for ${rep.layer1.events} events, ok=${rep.ok}`);
  banner('E4  Recovery: surgical vs restore-everything');
  const [folder] = await backup.makeBackup(bench, fs.mkdtempSync(path.join(os.tmpdir(), 'cvbench-')));
  const victims = await bench.events.find({}).limit(Math.max(1, Math.floor((await bench.events.estimatedDocumentCount()) / 100))).toArray(); for (const v of victims) await bench.events.deleteOne({ _id: v._id });
  t = ms(); const out = await recovery.recover(bench, witness, [new recovery.BackupFileSource(folder)]); console.log(`  surgical: restored ${out.restored} of ${await bench.events.estimatedDocumentCount()} events in ${(ms() - t).toFixed(0)} ms (ok=${out.after.ok})`);
  t = ms(); const src = new recovery.BackupFileSource(folder); console.log(`  restore-everything would re-read and re-insert all ${src.index.size} events (reading alone: ${(ms() - t).toFixed(0)} ms)`);
  clock.setClock(null); await cleanup();
});
