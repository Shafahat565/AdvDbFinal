'use strict';
/* Guided end-to-end demo of the whole project in one go.
     node scripts/demo.js            uses your real MongoDB + the witness you started
     node scripts/demo.js --fake     self-test WITHOUT MongoDB (in-memory stand-in; no change streams)
     node scripts/demo.js --pause    wait for Enter between steps (good for presenting)                       */
const os = require('os'), fs = require('fs'), path = require('path'), readline = require('readline');
const { setup, banner, run, flag } = require('./_common');
const datagen = require('../server/finops/datagen'), scanner = require('../server/finops/scanner'), { initDb } = require('../server/schema');
const sealer = require('../server/integrity/sealer'), verifier = require('../server/integrity/verifier'), recovery = require('../server/integrity/recovery'), backup = require('../server/integrity/backup');
const { smartEdit } = require('../server/integrity/attacks');
run(async () => {
  const { store, witness, settings, cleanup } = await setup({ fake: flag('--fake') }), P = settings.project, bk = flag('--fake') ? fs.mkdtempSync(path.join(os.tmpdir(), 'cvd-')) : settings.backupDir;
  const rl = flag('--pause') ? readline.createInterface({ input: process.stdin, output: process.stdout }) : null;
  const step = async (t) => { banner(t); if (rl) await new Promise((r) => rl.question('  (press Enter) ', r)); };
  const show = (rep) => console.log(`  Layer 1: ${rep.layer1.issues.length} issue(s)   Layer 2: ${rep.layer2.problems.length} problem(s) ${JSON.stringify([...new Set(rep.layer2.problems.map((p) => p.kind))])}   => ${rep.ok ? 'ALL OK' : 'PROBLEMS FOUND'}`);
  const sealAndVerify = async () => { for (const r of await sealer.sealDue(store, witness, 0, true)) console.log(`  sealed ${r.bucket} (${r.count} events) anchored=${r.anchored}`); const rep = await verifier.verifyAll(store, witness); show(rep); return rep; };
  const after = (o) => (o.after.ok ? 'ALL OK' : 'PROBLEMS');

  await step('1. Create collections, validators, indexes'); console.log('  ', (await initDb(store)).length, 'setup actions');
  await step('2. Load 90 days of demo cloud costs'); console.log('  ', await datagen.generate(store, P));
  await step('3. First scan: a messy account'); let r = await scanner.runScan(store, P, 'analyst'); console.log(`  score ${r.score}/100, ${r.open} open findings, potential saving $${r.estimatedMonthlySaving.toFixed(0)}/month`);
  await step('4. Engineers apply the quick fixes, scan again'); for (const l of await datagen.applyFixes(store, P, 1)) console.log('   -', l);
  r = await scanner.runScan(store, P, 'analyst'); console.log(`  score ${r.score}/100, fixed ${r.fixed}, open ${r.open}`);
  await step('5. Seal the minute, anchor it in the witness, verify'); if (!(await sealAndVerify()).ok) throw new Error('expected a clean state');
  const [folder] = await backup.makeBackup(store, bk); console.log('  backup:', folder);

  await step('6. ATTACK A: edit a saving AND repair every hash after it (smart insider)');
  await smartEdit(store, `${P}/FO-04/vm-dev-02`, 1, (e) => { e.payload.monthlySaving = 9999; });
  let rep = await verifier.verifyAll(store, witness); show(rep);
  console.log('  -> the attacker repaired every hash after the edit, so Layer 1 sees a perfect chain; the witness still catches it:', JSON.stringify(rep.layer2.problems.map((p) => [p.kind, p.recordId, p.seq])));
  await step('7. Surgical recovery from the backup'); let out = await recovery.recover(store, witness, [new recovery.BackupFileSource(folder)]);
  console.log(`  restored ${out.restored}, quarantined tampered copies: ${await store.quarantine.countDocuments({})}, after: ${after(out)}`);

  await step("8. ATTACK B: delete the 'no budget alert' finding (hide a failed check)");
  await store.events.deleteOne({ recordId: `${P}/FO-02/account-budget`, seq: 1 }); show(await verifier.verifyAll(store, witness));
  out = await recovery.recover(store, witness, [new recovery.BackupFileSource(folder)]); console.log(`  recovered ${out.restored} event, after: ${after(out)}`);

  await step('9. ATTACK C: ransomware wipes the whole ledger'); const n = (await store.events.deleteMany({})).deletedCount; show(await verifier.verifyAll(store, witness)); console.log(`  deleted ${n} events`);
  out = await recovery.recover(store, witness, [new recovery.BackupFileSource(folder)]); console.log(`  recovered ${out.restored} events, after: ${after(out)}`);

  await step('10. A proof an auditor can check without trusting us'); console.log('  ', JSON.stringify(await verifier.proveEvent(store, witness, `${P}/FO-02/account-budget`, 1)));
  banner('Demo finished'); if (rl) rl.close(); await cleanup(); process.exit(0);
});
