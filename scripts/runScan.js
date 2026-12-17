'use strict';
// Run the 8 FinOps rules and store the result in the ledger (one transaction).   node scripts/runScan.js
const { setup, banner, run } = require('./_common'); const { runScan } = require('../server/finops/scanner');
run(async () => { const { store, settings, cleanup } = await setup(), r = await runScan(store, settings.project, 'cli'); banner(`Scan #${r.scanNo} finished`);
  console.log(`  score ${r.score}/100   open ${r.open}   new ${r.raised}   reopened ${r.reopened}   fixed ${r.fixed}`);
  console.log(`  by severity ${JSON.stringify(r.bySeverity)}   by stage ${JSON.stringify(r.byStage)}   potential saving $${r.estimatedMonthlySaving.toFixed(2)}/month`); await cleanup(); });
