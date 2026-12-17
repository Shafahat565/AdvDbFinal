'use strict';
// Surgical recovery: restore ONLY the damaged records, and only from copies that match the witnessed hash.
const fs = require('fs'), path = require('path');
const clock = require('../clock');
const { eventHash } = require('../hashing');
const { setMaintenance } = require('./monitor');
const { verifyAll } = require('./verifier');

class BackupFileSource {
  constructor(folder) {
    this.name = 'backup-file'; this.index = new Map();
    const file = path.join(folder, 'events.jsonl');
    if (fs.existsSync(file)) for (const line of fs.readFileSync(file, 'utf8').split('\n')) if (line.trim()) { const e = JSON.parse(line); this.index.set(`${e.recordId}#${e.seq}`, e); }
  }
  async fetch(recordId, seq) { return this.index.get(`${recordId}#${seq}`) || null; }
}
/** Reads from the hidden, time-delayed replica-set member (connect directly to it). */
class DelayedReplicaSource {
  constructor(store) { this.name = 'delayed-replica'; this.events = store.events; }
  async fetch(recordId, seq) { return this.events.findOne({ recordId, seq }); }
}
function latestBackup(dir) {
  if (!fs.existsSync(dir)) return null;
  const d = fs.readdirSync(dir).filter((x) => x.startsWith('backup-')).sort();
  return d.length ? path.join(dir, d[d.length - 1]) : null;
}
async function cleanCopy(sources, recordId, seq, expected) {
  for (const s of sources) { const c = await s.fetch(recordId, seq); if (c && eventHash(c) === c.entryHash && c.entryHash === expected) return [s.name, c]; }
  return [null, null];
}

/** Verify -> for every problem find a verified clean copy -> restore -> verify again. */
async function recover(store, witness, sources, actor = 'restorer') {
  const before = await verifyAll(store, witness), actions = [];
  await setMaintenance(store, true, 'recovery in progress');
  try {
    for (const p of before.layer2.problems) {
      if (!['MISSING', 'MODIFIED', 'EXTRA'].includes(p.kind)) { actions.push({ problem: p.kind, bucket: p.bucket, result: 'NEEDS_MANUAL_ACTION' }); continue; }
      const item = { problem: p.kind, recordId: p.recordId, seq: p.seq };
      if (p.kind !== 'MISSING') {
        const bad = await store.events.findOne({ recordId: p.recordId, seq: p.seq });
        if (bad) { const { _id, ...doc } = bad; await store.quarantine.insertOne({ recordId: p.recordId, seq: p.seq, reason: p.kind, movedAt: clock.nowIso(), actor, doc }); await store.events.deleteOne({ _id }); item.quarantined = true; }
      }
      if (p.kind === 'EXTRA') { item.result = 'REMOVED'; actions.push(item); continue; }
      const [src, good] = await cleanCopy(sources, p.recordId, p.seq, p.expected);
      if (!good) item.result = 'NO_CLEAN_COPY';
      else { const { _id, ...doc } = good; await store.events.insertOne(doc); item.result = 'RESTORED'; item.source = src; }
      actions.push(item);
    }
  } finally { await setMaintenance(store, false, 'recovery finished'); }
  const after = await verifyAll(store, witness);
  return { before, actions, after, restored: actions.filter((a) => a.result === 'RESTORED').length, failed: actions.filter((a) => ['NO_CLEAN_COPY', 'NEEDS_MANUAL_ACTION'].includes(a.result)).length };
}
module.exports = { BackupFileSource, DelayedReplicaSource, latestBackup, recover };
