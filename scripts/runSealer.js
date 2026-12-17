'use strict';
// Seal finished minutes and anchor them in the witness.   node scripts/runSealer.js [--loop] [--interval 30] [--force]
const { setup, run, flag, opt } = require('./_common'); const { sealDue } = require('../server/integrity/sealer');
run(async () => { const { store, witness, settings, cleanup } = await setup();
  do {
    const res = await sealDue(store, witness, settings.sealGrace, flag('--force'));
    for (const r of res) console.log(`  sealed ${r.bucket}  events=${r.count}  root=${r.root.slice(0, 16)}…  anchored=${r.anchored ? 'yes' : 'NO ' + (r.error || '')}`);
    if (!res.length && !flag('--loop')) console.log('  nothing to seal');
    if (flag('--loop')) await new Promise((r) => setTimeout(r, Number(opt('--interval', 30)) * 1000));
  } while (flag('--loop'));
  await cleanup(); });
