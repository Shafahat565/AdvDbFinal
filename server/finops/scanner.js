'use strict';
// Run the rules and write the results to the ledger inside ONE transaction.
const clock = require('../clock');
const { SEV_RANK, appendEvent } = require('../ledger');
const analytics = require('./analytics');
const rules = require('./rules');

async function loadContext(store, project) {
  return {
    resources: await store.resources.find({ project }, { projection: { _id: 0 } }).toArray(),
    budget: (await store.budgets.findOne({ project })) || {},
    daily: await analytics.dailyTotals(store, project),
    monthlyCost: await analytics.costByResource(store, project, clock.daysAgo(29)),
    today: clock.todayStr(),
  };
}

/** Compare today's rule failures with the stored state and append only the CHANGES.
 *  new -> FINDING_RAISED; came back -> FINDING_REOPENED; no longer failing -> FINDING_FIXED; always one SCAN_DONE.
 *  Everything happens in one transaction: the whole scan is stored, or none of it. */
async function runScan(store, project, actor) {
  const ctx = await loadContext(store, project);
  const failing = new Map(rules.evaluate(ctx).map((x) => [rules.recordId(project, x), x]));
  const score = rules.score([...failing.values()]);

  const resById = new Map(ctx.resources.map((r) => [r.resourceId, r]));
  return store.transaction(async (session) => {
    const known = new Map((await store.findings.find({ project }, { session }).toArray()).map((d) => [d.recordId, d]));
    const counts = { raised: 0, reopened: 0, fixed: 0 };
    for (const [rid, f] of failing) {
      const rule = rules.RULES[f.rule], cur = known.get(rid), resDoc = resById.get(f.resource);
      if (cur && cur.status === 'OPEN') continue;
      // Lab 5 Denormalization: snapshot rule title & resource type at scan time so historical audit events never drift.
      const payload = { project, rule: f.rule, ruleTitleSnapshot: rule.title, stage: rule.stage, severity: rule.severity,
        resource: f.resource, resourceTypeSnapshot: resDoc ? resDoc.type : 'account', detail: f.detail, monthlySaving: f.monthlySaving };
      const ev = await appendEvent(store, rid, cur ? 'FINDING_REOPENED' : 'FINDING_RAISED', payload, actor, { session });
      counts[cur ? 'reopened' : 'raised']++;
      await store.findings.replaceOne({ recordId: rid }, { ...payload, recordId: rid, status: 'OPEN', sevRank: SEV_RANK[rule.severity], lastChange: ev.ts, lastSeq: ev.seq, firstSeen: cur ? cur.firstSeen : ev.ts }, { upsert: true, session });
    }
    for (const [rid, cur] of known) {
      if (cur.status === 'OPEN' && !failing.has(rid)) {
        const payload = { project, rule: cur.rule, ruleTitleSnapshot: cur.ruleTitleSnapshot || rules.RULES[cur.rule].title,
          stage: cur.stage, severity: cur.severity, resource: cur.resource, detail: 'no longer failing', monthlySaving: cur.monthlySaving || 0 };
        const ev = await appendEvent(store, rid, 'FINDING_FIXED', payload, actor, { session });
        await store.findings.updateOne({ recordId: rid }, { $set: { status: 'FIXED', lastChange: ev.ts, lastSeq: ev.seq } }, { session });
        counts.fixed++;
      }
    }
    const all = [...failing.values()];
    const by = (key, vals) => Object.fromEntries(vals.map((v) => [v, all.filter((x) => rules.RULES[x.rule][key] === v).length]));
    const summary = { project, score, open: all.length, bySeverity: by('severity', ['High', 'Medium', 'Low']), byStage: by('stage', ['Inform', 'Optimize', 'Operate']),
      estimatedMonthlySaving: Math.round(all.reduce((s, x) => s + x.monthlySaving, 0) * 100) / 100, ...counts };
    const done = await appendEvent(store, `${project}/scan`, 'SCAN_DONE', summary, actor, { session });

    // Lab 5 Computed Pattern: single atomic aggregation-pipeline update recalculates avgScore from updated totalScans & scoreSum.
    if (!(await store.project_stats.countDocuments({ project }, { session }))) {
      await store.project_stats.insertOne({ project, totalScans: 0, scoreSum: 0, avgScore: 0, latestScore: 0, openFindingsCount: 0, totalEstimatedSaving: 0, lastUpdated: done.ts }, { session });
    }
    await store.project_stats.updateOne({ project }, [
      { $set: { totalScans: { $add: ['$totalScans', 1] }, scoreSum: { $add: ['$scoreSum', score] } } },
      { $set: { avgScore: { $round: [{ $divide: ['$scoreSum', '$totalScans'] }, 1] }, latestScore: score,
        openFindingsCount: all.length, totalEstimatedSaving: summary.estimatedMonthlySaving, lastUpdated: done.ts } },
    ], { session });

    // Lab 5 Subset Pattern: materialize top 5 highest-priority open findings for 1-read dashboard rendering.
    const topFindings = [...all]
      .map((x) => ({ recordId: rules.recordId(project, x), rule: x.rule, ruleTitle: rules.RULES[x.rule].title,
        severity: rules.RULES[x.rule].severity, sevRank: SEV_RANK[rules.RULES[x.rule].severity], resource: x.resource, monthlySaving: x.monthlySaving }))
      .sort((a, b) => b.sevRank - a.sevRank || b.monthlySaving - a.monthlySaving)
      .slice(0, 5);
    await store.dashboard_views.replaceOne({ project }, { project, latestScore: score, scanNo: done.seq, totalOpen: all.length,
      estimatedMonthlySaving: summary.estimatedMonthlySaving, topFindings, updatedAt: done.ts }, { upsert: true, session });

    return { ...summary, scanNo: done.seq, ts: done.ts };
  });
}
module.exports = { loadContext, runScan };
