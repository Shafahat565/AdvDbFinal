'use strict';
// Generate 90 days of demo cloud costs.   node scripts/loadDemoData.js [--fix 1|2]
const { setup, banner, run, opt } = require('./_common'); const datagen = require('../server/finops/datagen');
run(async () => { const { store, settings, cleanup } = await setup(), fix = Number(opt('--fix', 0));
  if (fix) { banner(`Applying fix level ${fix}`); for (const l of await datagen.applyFixes(store, settings.project, fix)) console.log(' ', l); }
  else { banner('Loading demo data'); console.log(await datagen.generate(store, settings.project)); } await cleanup(); });
