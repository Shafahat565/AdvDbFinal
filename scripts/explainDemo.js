'use strict';
// Show what an index does: same query with and without it, using explain().   node scripts/explainDemo.js [--rows 100000]
const { setup, banner, run, opt } = require('./_common'); const { Store } = require('../server/db');
run(async () => { const { store, settings, cleanup } = await setup(), rows = Number(opt('--rows', 100000));
  const bench = new Store(store.client, settings.dbName + '_bench', false), col = bench.cost_items; banner(`Index demo on ${rows.toLocaleString()} cost rows (database ${settings.dbName}_bench)`);
  await col.deleteMany({}); let seed = 1; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), docs = [];
  for (let i = 0; i < rows; i++) docs.push({ date: `2026-${String(1 + (i % 11)).padStart(2, '0')}-${String(1 + (Math.floor(i / 11) % 28)).padStart(2, '0')}`, month: `2026-${String(1 + (i % 11)).padStart(2, '0')}`, resourceId: `res-${i % 400}`,
    service: ['compute', 'storage', 'network'][i % 3], project: 'demo-co', costUSD: Math.round(rnd() * 900) / 100 });
  for (let k = 0; k < docs.length; k += 5000) await col.insertMany(docs.slice(k, k + 5000));
  const q = { project: 'demo-co', date: { $gte: '2026-10-01', $lt: '2026-10-08' }, resourceId: 'res-7' };
  const show = async (label, hint) => { let cur = col.find(q); if (hint) cur = cur.hint(hint); const st = ((await cur.explain('executionStats')).executionStats) || {};
    console.log(`  ${label.padEnd(36)} docs examined: ${String(st.totalDocsExamined ?? '?').padStart(8)}   keys examined: ${String(st.totalKeysExamined ?? '?').padStart(8)}   time: ${st.executionTimeMillis ?? '?'} ms`); };
  await show('1) full collection scan (no index)', { $natural: 1 });
  await col.createIndex({ project: 1, date: 1, resourceId: 1 }, { name: 'ix_project_date_res' }); await show('2) with ix_project_date_res', 'ix_project_date_res');
  console.log('\n  Rule of thumb: equality fields first (project), then the range field (date); ESR = Equality, Sort, Range.'); await cleanup(); });
