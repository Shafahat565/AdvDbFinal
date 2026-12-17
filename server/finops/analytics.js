'use strict';
// Read-side analytics: MongoDB aggregation pipelines over cost_items.
const clock = require('../clock');
const { REQUIRED_TAGS } = require('./rules');
const r2 = (x) => Math.round(x * 100) / 100;

/** Total cost per day. $match -> $group -> $sort (uses index project+date). */
async function dailyTotals(store, project) {
  const rows = await store.cost_items.aggregate([{ $match: { project } }, { $group: { _id: '$date', total: { $sum: '$costUSD' } } }, { $sort: { _id: 1 } }]).toArray();
  return rows.map((r) => [r._id, r2(r.total)]);
}
/** Cost per resource since a date (prices every finding). */
async function costByResource(store, project, since) {
  const rows = await store.cost_items.aggregate([{ $match: { project, date: { $gte: since } } }, { $group: { _id: '$resourceId', cost: { $sum: '$costUSD' } } }]).toArray();
  return Object.fromEntries(rows.map((r) => [r._id, r2(r.cost)]));
}
/** Cost per month and service (uses index month+service). */
async function monthlyByService(store, project) {
  const rows = await store.cost_items.aggregate([{ $match: { project } }, { $group: { _id: { month: '$month', service: '$service' }, total: { $sum: '$costUSD' } } }]).toArray();
  const out = {};
  for (const r of rows) (out[r._id.month] = out[r._id.month] || {})[r._id.service] = r2(r.total);
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : 1)));
}
/** Showback: spend per 'project' tag. $lookup joins cost rows with the resource inventory. */
async function costByProjectTag(store, project, since) {
  const rows = await store.cost_items.aggregate([
    { $match: { project, date: { $gte: since } } },
    { $group: { _id: '$resourceId', cost: { $sum: '$costUSD' } } },
    { $lookup: { from: 'resources', localField: '_id', foreignField: 'resourceId', as: 'res' } },
    { $unwind: '$res' },
    { $group: { _id: '$res.tags.project', cost: { $sum: '$cost' }, resources: { $sum: 1 } } },
    { $sort: { cost: -1 } }]).toArray();
  return rows.map((r) => ({ project: r._id || 'UNTAGGED', cost: r2(r.cost), resources: r.resources })).sort((a, b) => b.cost - a.cost);
}
/** Month-to-date spend, straight-line forecast for the whole month, variance against budget. */
async function budgetStatus(store, project) {
  const today = clock.now(), month = today.toISOString().slice(0, 7);
  const rows = await store.cost_items.aggregate([{ $match: { project, month } }, { $group: { _id: null, total: { $sum: '$costUSD' } } }]).toArray();
  const spent = r2(rows.length ? rows[0].total : 0);
  const daysInMonth = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 0)).getUTCDate();
  const forecast = r2((spent / today.getUTCDate()) * daysInMonth);
  const b = (await store.budgets.findOne({ project })) || {};
  const budget = b.monthlyBudget || 0;
  return { month, spent, forecast, budget, alertThreshold: b.alertThreshold ?? null, variancePct: budget ? Math.round(((forecast - budget) / budget) * 1000) / 10 : 0 };
}
/** Share of spend that sits on resources carrying all required tags. */
async function tagCoverage(store, project, since) {
  const costs = await costByResource(store, project, since);
  const total = Object.values(costs).reduce((a, b) => a + b, 0) || 1;
  let tagged = 0;
  for (const r of await store.resources.find({ project }).toArray()) if (REQUIRED_TAGS.every((t) => (r.tags || {})[t])) tagged += costs[r.resourceId] || 0;
  return Math.round((tagged / total) * 1000) / 10;
}
module.exports = { dailyTotals, costByResource, monthlyByService, costByProjectTag, budgetStatus, tagCoverage };
