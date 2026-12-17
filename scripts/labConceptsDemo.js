'use strict';
/* Interactive CLI showcase of EVERY CSC316 MongoDB Lab Concept (Labs 1, 3, 4, 5, 10, 11) inside ChainVault FinOps.
   Run with real MongoDB:  node scripts/labConceptsDemo.js
   Run in-memory (no DB):  node scripts/labConceptsDemo.js --fake                                               */
const { flag, setup, banner, run } = require('./_common');
const { initDb } = require('../server/schema');
const datagen = require('../server/finops/datagen');
const scanner = require('../server/finops/scanner');
const lab = require('../server/finops/labPatterns');

run(async () => {
  const { store, settings: s, cleanup } = await setup({ fake: flag('--fake') });
  await initDb(store);

  try {
    await datagen.generate(store, s.project);
    await scanner.runScan(store, s.project, 'viva-demo');

    banner('LAB 1: CRUD + Safe Preview-Before-Delete (find() before deleteMany())');
    const created = await lab.createResource(store, s.project, { resourceId: 'vm-viva-1', type: 'vm', env: 'dev', team: 'qa-team', avgCpu7d: 12, peakCpu7d: 30, complianceTags: ['encrypted', 'monitored'] });
    console.log('Query :', created.querySpec.mongosh);
    const preview = await lab.previewCleanup(store, s.project, { kind: 'old_snapshots', threshold: 90 });
    console.log('Preview Query:', preview.querySpec.mongosh);
    console.log('Matches to delete:', preview.matches.map((m) => `${m.resourceId} (${m.ageDays}d)`));
    const del = await lab.executeCleanup(store, s.project, { kind: 'old_snapshots', threshold: 90 });
    console.log('Delete Query :', del.querySpec.mongosh, '-> deletedCount:', del.deletedCount);

    banner('LAB 3: Nested Fields, $all/$in/$size, $elemMatch vs Dot Notation, $exists, $type, Projection, Sort, Limit');
    const qAll = await lab.searchResources(store, s.project, { env: 'prod', complianceTags: 'encrypted,backup', tagMode: 'all', sort: 'cpu_desc', limit: 3 });
    console.log('1) $all + nested tags.env + sort + limit:');
    console.log('   Query :', qAll.querySpec.mongosh);
    console.log('   Result:', qAll.rows.map((r) => `${r.resourceId} (cpu=${r.avgCpu7d}%, tags=${r.complianceTags.join('|')})`));

    const qElem = await lab.searchResources(store, s.project, { checkRule: 'FO-04', checkPassed: 'true', elemMatchMode: 'elemMatch' });
    const qDot = await lab.searchResources(store, s.project, { checkRule: 'FO-04', checkPassed: 'true', elemMatchMode: 'dot' });
    console.log('2) $elemMatch vs Dot-Notation pitfall on checkHistory (FO-04 passed=true):');
    console.log('   $elemMatch matched:', qElem.totalMatched, '| dot notation matched:', qDot.totalMatched, '(dot notation falsely includes vm-dev-02!)');

    const qType = await lab.searchResources(store, s.project, { hasField: 'avgCpu7d', cpuType: 'number', limit: 5 });
    console.log('3) $exists + $type query:', qType.querySpec.mongosh, '-> matched:', qType.totalMatched);

    banner('LAB 4: 1:1 Embedded Dot-Notation Update + M:N Junction Unique Compound Key (E11000)');
    const prof = await lab.updateOwnerProfile(store, s.project, 'web-prod-1', { region: 'eu-central-1' });
    console.log('1) Dot-notation update preserves sibling fields:', prof.querySpec.mongosh);
    console.log('   After update:', JSON.stringify(prof.resource));
    const pol = await lab.assignPolicy(store, { resourceId: 'web-prod-2', policyCode: 'POL-TAG', quarter: '2026-Q4', priority: 'High' }, 'admin');
    console.log('2) M:N junction insert:', pol.querySpec.mongosh);
    try {
      await lab.assignPolicy(store, { resourceId: 'web-prod-2', policyCode: 'POL-TAG', quarter: '2026-Q4' }, 'admin');
    } catch (e) {
      console.log('3) Duplicate insert correctly blocked ->', e.message);
    }

    banner('LAB 5: Denormalization, Bucket Pattern Rollover, Computed Pattern, Subset Pattern');
    for (let i = 0; i < 4; i++) {
      const m = await lab.recordMetricReading(store, { resourceId: 'web-prod-1', time: `1${5 + i}:00`, cpuPct: 50 + i * 3, costRate: 0.17 });
      console.log(`Bucket write #${i + 1}: bucketNo=${m.bucket.bucketNo}, count=${m.bucket.count}, rolledOver=${m.rolledOver}`);
    }
    const pat = await lab.getPatternsSummary(store, s.project);
    console.log('Computed stats (project_stats):', JSON.stringify(pat.computed));
    console.log('Subset view (dashboard_views topFindings count):', pat.subset.topFindings.length);
    console.log('Denormalized snapshot sample:', JSON.stringify(pat.denormalizedSnapshots[0]));

    banner('LAB 10: Atomic $inc + Conditional $gte Guard + Optimistic Concurrency Control (OCC)');
    const allocOk = await lab.allocateBudgetReserve(store, s.project, { amount: 100 });
    console.log('1) Atomic $inc allocation ($100):', allocOk.querySpec.mongosh, '-> remaining reserve:', allocOk.budget.availableReserve);
    try {
      await lab.allocateBudgetReserve(store, s.project, { amount: 99999 });
    } catch (e) {
      console.log('2) Over-allocation blocked atomically ->', e.message);
    }
    const occ1 = await lab.updateBudgetOCC(store, s.project, { expectedVersion: 1, monthlyBudget: 1500, alertThreshold: 0.8 });
    console.log('3) OCC Writer A (version 1 -> 2):', occ1.querySpec.mongosh, '-> new version:', occ1.budget.version);
    try {
      await lab.updateBudgetOCC(store, s.project, { expectedVersion: 1, monthlyBudget: 1600 });
    } catch (e) {
      console.log('4) OCC Writer B (stale version 1) rejected ->', e.message);
    }

    banner('LAB 11: Replica Set Topology, Primary vs Secondary Read Preference, CAP Theorem');
    const cl = await lab.clusterInfo(store, s.project, 'secondaryPreferred');
    console.log('Cluster:', JSON.stringify(cl.replSet));
    console.log('ReadPref Query:', cl.querySpec.mongosh);
    console.log('CAP Profile:', JSON.stringify(cl.capProfile, null, 2));
  } finally {
    await cleanup();
  }
});
