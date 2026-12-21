'use strict';
// Synthetic but realistic demo data: 90 days of cloud cost for a small company, with planted problems.
const clock = require('../clock');
const { FALLBACK_OFFERS } = require('./liveFeeds');
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// [id, size, env, team, avgCpu, peakCpu, $/day]
const VMS = [['web-prod-1', 'large', 'prod', 'web', 55, 85, 4.0], ['web-prod-2', 'large', 'prod', 'web', 48, 80, 4.0], ['api-prod-1', 'xlarge', 'prod', 'api', 62, 90, 6.5],
  ['db-prod-1', 'xlarge', 'prod', 'db', 70, 92, 7.5], ['worker-prod-1', 'medium', 'prod', 'jobs', 40, 75, 2.2], ['vm-stage-1', 'large', 'stage', 'web', 30, 70, 4.0],
  ['vm-dev-01', 'medium', 'dev', 'web', 25, 60, 2.0], ['vm-dev-02', 'medium', 'dev', 'web', 2, 6, 2.0], ['vm-dev-03', 'small', 'dev', 'api', 18, 45, 1.0], ['vm-test-1', 'xlarge', 'test', 'api', 7, 14, 6.0]];
const PLATFORM = { owner: 'platform-team', env: 'prod', project: 'platform' };

function buildInventory(project) {
  const res = [], rate = {};
  const today = clock.todayStr();
  const profileOf = (tags, id) => {
    const team = tags.owner || 'unassigned-team';
    const region = tags.env === 'prod' ? 'us-east-1' : tags.env === 'stage' ? 'eu-west-1' : 'ap-south-1';
    return { team, email: `${team.replace(/-team$/, '')}@demo-co.internal`, region };
  };
  const compTagsOf = (type, tags, avg) => {
    if (type === 'vm' && tags.env === 'prod') return ['encrypted', 'backup', 'monitored'];
    if (type === 'vm' && tags.env === 'stage') return ['encrypted', 'monitored'];
    if (type === 'vm' && Object.keys(tags).length === 0) return ['unverified'];
    if (type === 'vm') return avg < 10 ? ['monitored'] : ['encrypted', 'monitored'];
    if (type === 'disk' || type === 'bucket') return ['encrypted', 'backup'];
    return ['monitored'];
  };
  const historyOf = (type, tags, extra) => {
    const out = [];
    const hasAllTags = ['owner', 'env', 'project'].every((t) => tags[t]);
    out.push({ rule: 'FO-01', passed: hasAllTags, scoreDelta: hasAllTags ? 0 : -5, checkedAt: today });
    if (type === 'vm') {
      const notIdle = (extra.avgCpu7d ?? 100) >= 5;
      out.push({ rule: 'FO-04', passed: notIdle, scoreDelta: notIdle ? 0 : -10, checkedAt: today });
    }
    if (type === 'disk') out.push({ rule: 'FO-06', passed: !!extra.attachedTo, scoreDelta: extra.attachedTo ? 0 : -5, checkedAt: today });
    if (type === 'snapshot') out.push({ rule: 'FO-07', passed: (extra.ageDays || 0) <= 90, scoreDelta: (extra.ageDays || 0) <= 90 ? 0 : -2, checkedAt: today });
    return out;
  };
  const add = (resourceId, type, tags, extra, service, daily) => {
    res.push({
      resourceId, project, type, tags, ...extra,
      ownerProfile: profileOf(tags, resourceId),
      complianceTags: compTagsOf(type, tags, extra.avgCpu7d),
      checkHistory: historyOf(type, tags, extra),
    });
    rate[resourceId] = [service, daily];
  };
  for (const [id, size, env, team, avg, peak, daily] of VMS) add(id, 'vm', { owner: `${team}-team`, env, project: team }, { size, avgCpu7d: avg, peakCpu7d: peak, scheduleOff: id === 'vm-test-1' }, 'compute', daily);
  add('vm-analytics-1', 'vm', { owner: 'bi-team', env: 'prod' }, { size: 'large', avgCpu7d: 35, peakCpu7d: 70, scheduleOff: false }, 'compute', 4.0);   // planted: no project tag
  add('vm-tmp-9', 'vm', {}, { size: 'small', avgCpu7d: 3, peakCpu7d: 5, scheduleOff: false }, 'compute', 1.0);                                       // planted: no tags, idle
  for (const [id, vm, d] of [['disk-web-1', 'web-prod-1', 0.8], ['disk-web-2', 'web-prod-2', 0.8], ['disk-api-1', 'api-prod-1', 1.0], ['disk-db-1', 'db-prod-1', 1.5], ['disk-test-1', 'vm-test-1', 0.4]]) add(id, 'disk', PLATFORM, { attachedTo: vm }, 'storage', d);
  for (const [id, d] of [['disk-old-7', 0.7], ['disk-old-8', 0.5]]) add(id, 'disk', PLATFORM, { attachedTo: null }, 'storage', d);                   // planted: unattached
  for (const [id, age, d] of [['snap-db-2026-05', 160, 0.2], ['snap-db-2026-06', 130, 0.2], ['snap-web-2026-07', 100, 0.15], ['snap-db-2026-11', 5, 0.1]]) add(id, 'snapshot', PLATFORM, { ageDays: age }, 'storage', d);
  add('bucket-logs', 'bucket', PLATFORM, {}, 'storage', 1.2);
  add('lb-prod', 'lb', PLATFORM, {}, 'network', 0.8);
  return { resources: res, rate };
}

/** Replace this project's demo data. Returns counts. */
async function generate(store, project, { days = 90, seed = 42, budget = 1400 } = {}) {
  for (const c of [store.resources, store.cost_items, store.budgets, store.project_stats, store.dashboard_views]) await c.deleteMany({ project });
  await store.finops_policies.deleteMany({});
  await store.policy_assignments.deleteMany({});
  await store.metric_buckets.deleteMany({});
  const rnd = rng(seed), { resources, rate } = buildInventory(project);
  await store.resources.insertMany(resources);
  const rows = [], spikeDay = clock.daysAgo(2);
  for (let i = days - 1; i >= 0; i--) {
    const date = clock.daysAgo(i);
    for (const [rid, [service, daily]] of Object.entries(rate)) rows.push({ date, month: date.slice(0, 7), resourceId: rid, service, project, costUSD: Math.round(daily * (1 + (rnd() * 0.08 - 0.04)) * 10000) / 10000 });
    if (date === spikeDay) rows.push({ date, month: date.slice(0, 7), resourceId: 'lb-prod', service: 'network', project, costUSD: 25 });   // planted anomaly
  }
  for (let k = 0; k < rows.length; k += 1000) await store.cost_items.insertMany(rows.slice(k, k + 1000));
  const reserve = Math.round(budget * 0.25);
  await store.budgets.insertOne({ project, monthlyBudget: budget, alertThreshold: null, availableReserve: reserve, allocatedTotal: 0, version: 1 });

  // Lab 4 (M:N): master FinOps policies + junction assignments with unique (resourceId, policyCode, quarter)
  const nowIso = clock.nowIso(), today = clock.todayStr();
  await store.finops_policies.insertMany([
    { policyCode: 'POL-TAG', title: 'Mandatory Cost Allocation Tags', stage: 'Inform', targetSavingPct: 0 },
    { policyCode: 'POL-RIGHTSIZE', title: 'Right-Size Underutilized Compute', stage: 'Optimize', targetSavingPct: 50 },
    { policyCode: 'POL-SCHED', title: 'Night & Weekend Non-Prod Shutdown', stage: 'Operate', targetSavingPct: 65 },
    { policyCode: 'POL-SNAP', title: '90-Day Snapshot Retention Cleanup', stage: 'Optimize', targetSavingPct: 100 },
  ]);
  await store.policy_assignments.insertMany([
    { resourceId: 'web-prod-1', policyCode: 'POL-TAG', quarter: '2026-Q4', priority: 'High', assignedBy: 'admin', assignedAt: nowIso },
    { resourceId: 'vm-analytics-1', policyCode: 'POL-TAG', quarter: '2026-Q4', priority: 'High', assignedBy: 'analyst', assignedAt: nowIso },
    { resourceId: 'vm-test-1', policyCode: 'POL-RIGHTSIZE', quarter: '2026-Q4', priority: 'Medium', assignedBy: 'analyst', assignedAt: nowIso },
    { resourceId: 'vm-dev-01', policyCode: 'POL-SCHED', quarter: '2026-Q4', priority: 'Medium', assignedBy: 'admin', assignedAt: nowIso },
  ]);

  // Lab 5 (Bucket Pattern): fixed-capacity telemetry buckets (max 5 readings per bucket -> bucket 1 full, bucket 2 active)
  await store.metric_buckets.insertMany([
    { resourceId: 'web-prod-1', day: today, bucketNo: 1, count: 5, readings: [
      { time: '08:00', cpuPct: 48, costRate: 0.16 }, { time: '09:00', cpuPct: 54, costRate: 0.17 },
      { time: '10:00', cpuPct: 61, costRate: 0.18 }, { time: '11:00', cpuPct: 58, costRate: 0.17 },
      { time: '12:00', cpuPct: 63, costRate: 0.18 },
    ] },
    { resourceId: 'web-prod-1', day: today, bucketNo: 2, count: 2, readings: [
      { time: '13:00', cpuPct: 52, costRate: 0.16 }, { time: '14:00', cpuPct: 55, costRate: 0.17 },
    ] },
  ]);

  // Lab 5 (Computed Pattern): initialize precomputed project stats document
  await store.project_stats.insertOne({ project, totalScans: 0, scoreSum: 0, avgScore: 0, latestScore: 0, openFindingsCount: 0, totalEstimatedSaving: 0, lastUpdated: nowIso });

  // Cloud Offers & Rates baseline (can be refreshed live from free APIs via POST /api/offers/sync)
  await store.cloud_offers.deleteMany({ project });
  await store.cloud_offers.insertMany(FALLBACK_OFFERS.map((o) => ({ ...o, project, bookmarked: o.category === 'Spot', status: 'Available', fetchedAt: nowIso })));

  return { resources: resources.length, cost_items: rows.length, budget };
}

/** Simulate engineers fixing problems. level 1 = quick wins, level 2 = everything except the spike. */
async function applyFixes(store, project, level = 1) {
  const done = [];
  if (level >= 1) {
    await store.resources.updateOne({ resourceId: 'vm-analytics-1' }, { $set: { 'tags.project': 'analytics' } }); done.push('tagged vm-analytics-1');
    await store.budgets.updateOne({ project }, { $set: { alertThreshold: 0.8 } }); done.push('set budget alert at 80 %');
    for (const id of ['vm-dev-02', 'vm-tmp-9', 'disk-old-7', 'disk-old-8']) { await store.resources.deleteOne({ resourceId: id }); done.push(`terminated ${id}`); }
  }
  if (level >= 2) {
    await store.resources.updateOne({ resourceId: 'vm-test-1' }, { $set: { size: 'large', peakCpu7d: 45, avgCpu7d: 25 } }); done.push('resized vm-test-1');
    for (const id of ['snap-db-2026-05', 'snap-db-2026-06', 'snap-web-2026-07']) { await store.resources.deleteOne({ resourceId: id }); done.push(`deleted ${id}`); }
    await store.resources.updateMany({ 'tags.env': 'dev', type: 'vm' }, { $set: { scheduleOff: true } }); done.push('scheduled dev VMs off at night');
  }
  return done;
}
module.exports = { generate, applyFixes };
