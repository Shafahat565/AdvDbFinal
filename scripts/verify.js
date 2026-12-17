'use strict';
// Check the database against the witness.   node scripts/verify.js [--last N] [--json]
const { setup, banner, run, flag, opt } = require('./_common'); const { verifyAll } = require('../server/integrity/verifier');
run(async () => { const { store, witness, cleanup } = await setup(), last = opt('--last'), rep = await verifyAll(store, witness, { lastN: last ? Number(last) : null });
  if (flag('--json')) console.log(JSON.stringify(rep, null, 2));
  else {
    banner('Verification report'); const { layer1: l1, layer2: l2 } = rep;
    console.log(`  Layer 1 (hash chains): ${l1.chains} chains, ${l1.events} events, ${l1.issues.length} issue(s)`);
    console.log(`  Layer 2 (witness):     ${l2.checked} batches checked, ${l2.ok} fully OK, ${l2.problems.length} problem(s), witness reachable: ${l2.witnessReachable}`);
    for (const i of l1.issues) console.log(`    L1 ${i.problem.padEnd(12)} ${i.recordId} #${i.seq}  ${i.detail}`);
    for (const p of l2.problems) console.log(`    L2 ${p.kind.padEnd(12)} ${p.recordId || p.bucket} #${p.seq ?? ''}  ${p.detail}`);
    if (l2.unsealedBuckets.length) console.log(`  note: ${l2.unsealedBuckets.length} minute(s) not sealed yet (protected by Layer 1 only)`);
    console.log('\n  RESULT:', rep.ok ? 'ALL OK' : 'PROBLEMS FOUND');
  }
  await cleanup(); process.exit(rep.ok ? 0 : 1); });
