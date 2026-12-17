'use strict';
// The 8 FinOps rules. Each check is a small function: context in, list of findings out.
const REQUIRED_TAGS = ['owner', 'env', 'project'];
const PENALTY = { High: 10, Medium: 5, Low: 2 };
const R = (id, title, stage, severity, why, fix) => ({ id, title, stage, severity, why, fix });
const RULES = Object.fromEntries([
  R('FO-01', 'Missing allocation tags', 'Inform', 'Medium', 'Without owner, env and project tags nobody can be held responsible for the cost.', 'Add the missing tags.'),
  R('FO-02', 'No budget alert', 'Inform', 'High', 'A budget with no alert threshold gives no warning before money is overspent.', 'Set an alert at 80 % of the budget.'),
  R('FO-03', 'Daily cost spike', 'Inform', 'High', 'A day that costs far more than the recent average usually means a mistake or an attack.', 'Find the resource behind the jump.'),
  R('FO-04', 'Idle VM', 'Optimize', 'High', 'A VM with almost no CPU use still bills every hour.', 'Stop or delete it after asking the owner.'),
  R('FO-05', 'Oversized VM', 'Optimize', 'Medium', 'A large VM whose peak CPU stays low is paid for but never needed.', 'Move to a smaller size.'),
  R('FO-06', 'Unattached disk', 'Optimize', 'Medium', 'A disk attached to nothing is a leftover from a deleted VM.', 'Snapshot if needed, then delete.'),
  R('FO-07', 'Old snapshot', 'Optimize', 'Low', 'Snapshots older than 90 days are rarely restored but keep costing storage.', 'Delete or move to archive.'),
  R('FO-08', 'Dev/test VM not scheduled off', 'Operate', 'Medium', 'Non-production machines that run all night and weekend waste about two thirds of their cost.', 'Add a stop/start schedule.'),
].map((r) => [r.id, r]));

const f = (rule, resource, detail, saving = 0) => ({ rule, resource, detail, monthlySaving: saving });
const money = (x) => Math.round(x * 100) / 100;
const recordId = (project, fi) => `${project}/${fi.rule}/${fi.resource}`;
const vms = (ctx) => ctx.resources.filter((r) => r.type === 'vm');
const cost = (ctx, id) => ctx.monthlyCost[id] || 0;

function minusDays(dateStr, n) { const d = new Date(dateStr + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); }

const checkTags = (ctx) => ctx.resources.flatMap((r) => { const missing = REQUIRED_TAGS.filter((t) => !(r.tags || {})[t]); return missing.length ? [f('FO-01', r.resourceId, 'missing tags: ' + missing.join(', '))] : []; });
const checkBudgetAlert = (ctx) => { const b = ctx.budget || {}; return !b.alertThreshold ? [f('FO-02', 'account-budget', `budget $${Math.round(b.monthlyBudget || 0).toLocaleString('en-US')} has no alert threshold`)] : []; };
function checkSpike(ctx, window = 7, factor = 1.3, recentDays = 30) {
  const out = [], v = ctx.daily;
  for (let i = window; i < v.length; i++) {
    const [date, total] = v[i];
    if (ctx.today && date < minusDays(ctx.today, recentDays)) continue;
    const avg = v.slice(i - window, i).reduce((s, x) => s + x[1], 0) / window;
    if (avg > 0 && total > factor * avg) out.push(f('FO-03', `day-${date}`, `$${total.toFixed(2)} vs 7-day average $${avg.toFixed(2)} (+${Math.round((total / avg - 1) * 100)} %)`));
  }
  return out;
}
const checkIdle = (ctx) => vms(ctx).filter((r) => (r.avgCpu7d ?? 100) < 5).map((r) => f('FO-04', r.resourceId, `average CPU ${Math.round(r.avgCpu7d)} % over 7 days`, money(cost(ctx, r.resourceId))));
const checkOversized = (ctx) => vms(ctx).filter((r) => ['large', 'xlarge'].includes(r.size) && (r.peakCpu7d ?? 100) < 20 && (r.avgCpu7d ?? 0) >= 5)
  .map((r) => f('FO-05', r.resourceId, `size ${r.size} but peak CPU only ${Math.round(r.peakCpu7d)} %`, money(cost(ctx, r.resourceId) * 0.5)));
const checkUnattached = (ctx) => ctx.resources.filter((r) => r.type === 'disk' && !r.attachedTo).map((r) => f('FO-06', r.resourceId, 'disk is not attached to any VM', money(cost(ctx, r.resourceId))));
const checkOldSnapshots = (ctx) => ctx.resources.filter((r) => r.type === 'snapshot' && (r.ageDays || 0) > 90).map((r) => f('FO-07', r.resourceId, `snapshot is ${r.ageDays} days old`, money(cost(ctx, r.resourceId))));
const checkSchedule = (ctx) => vms(ctx).filter((r) => ['dev', 'test'].includes((r.tags || {}).env) && !r.scheduleOff && (r.avgCpu7d ?? 0) >= 5)
  .map((r) => f('FO-08', r.resourceId, `env=${r.tags.env} runs 24/7 without a stop schedule`, money(cost(ctx, r.resourceId) * 0.65)));

const CHECKS = [checkTags, checkBudgetAlert, checkSpike, checkIdle, checkOversized, checkUnattached, checkOldSnapshots, checkSchedule];
const evaluate = (ctx) => CHECKS.flatMap((fn) => fn(ctx));
const score = (findings) => Math.max(0, 100 - findings.reduce((s, x) => s + PENALTY[RULES[x.rule].severity], 0));
module.exports = { REQUIRED_TAGS, PENALTY, RULES, recordId, evaluate, score };
