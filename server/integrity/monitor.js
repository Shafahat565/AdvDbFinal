'use strict';
// Change-stream watcher: any UPDATE / REPLACE / DELETE / DROP on the ledger collections raises an alert at once.
// Change streams need a replica set. The decision logic is in handleChange() so it can be unit-tested.
const clock = require('../clock');
const WATCHED = ['events', 'batches', 'receipts'];
const BAD_OPS = { update: 'EVENT_UPDATED', replace: 'EVENT_REPLACED', delete: 'EVENT_DELETED', drop: 'COLLECTION_DROPPED', rename: 'COLLECTION_RENAMED', dropDatabase: 'DATABASE_DROPPED' };

async function isMaintenance(store) { const m = await store.maintenance.findOne({ _id: 'recovery' }); return !!(m && m.active); }
async function setMaintenance(store, active, note = '') { await store.maintenance.updateOne({ _id: 'recovery' }, { $set: { active, note, ts: clock.nowIso() } }, { upsert: true }); }

/** Turn one change-stream event into an alert document (or null for harmless inserts). */
async function handleChange(store, change) {
  const op = change.operationType, coll = (change.ns || {}).coll || '';
  if (!(op in BAD_OPS) || (coll && !WATCHED.includes(coll) && op !== 'dropDatabase')) return null;
  const detail = { collection: coll, op, documentKey: String((change.documentKey || {})._id ?? '') };
  const fields = (change.updateDescription || {}).updatedFields;
  if (fields && Object.keys(fields).length) detail.fields = Object.keys(fields).sort();
  const fd = change.fullDocument || {};
  if (fd.recordId) { detail.recordId = fd.recordId; detail.seq = fd.seq; }
  const expected = await isMaintenance(store);
  const alert = { ts: clock.nowIso(), severity: expected ? 'info' : 'critical', kind: BAD_OPS[op], detail, expected, ack: false };
  await store.alerts.insertOne(alert);
  return alert;
}

/** Blocking loop for scripts/runMonitor.js. */
async function runMonitor(store, onAlert = console.log) {
  const stream = store.db.watch([{ $match: { operationType: { $in: Object.keys(BAD_OPS) } } }], { fullDocument: 'updateLookup' });
  for await (const change of stream) { const a = await handleChange(store, change); if (a && onAlert) onAlert(`[${a.severity.toUpperCase()}] ${a.kind} ${JSON.stringify(a.detail)}`); }
}
module.exports = { isMaintenance, setMaintenance, handleChange, runMonitor };
