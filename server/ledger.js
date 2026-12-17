'use strict';
// The append-only, hash-chained event ledger (Layer 1 of the integrity design).
const clock = require('./clock');
const { GENESIS, eventHash } = require('./hashing');
const SEV_RANK = { High: 3, Medium: 2, Low: 1 };

function makeEvent(recordId, seq, type, payload, actor, prevHash, ts) {
  ts = ts || clock.nowIso();
  const ev = { recordId, seq, type, payload, actor, ts, bucket: clock.bucketOf(ts), prevHash, v: 1 };
  ev.entryHash = eventHash(ev);
  return ev;
}

/** Add the next event to a record's chain. Never updates anything.
 *  The unique index (recordId, seq) makes two writers that read the same "last event" collide:
 *  exactly one wins, the other gets a duplicate-key error (code 11000) and retries. */
async function appendEvent(store, recordId, type, payload, actor, { session, ts, retries = 3 } = {}) {
  for (let attempt = 0; ; attempt++) {
    const last = await store.events.findOne({ recordId }, { sort: { seq: -1 }, session });
    const ev = makeEvent(recordId, last ? last.seq + 1 : 1, type, payload, actor, last ? last.entryHash : GENESIS, ts);
    try { await store.events.insertOne(ev, { session }); return ev; }
    catch (e) { if (e.code === 11000 && !session && attempt < retries) continue; throw e; }
  }
}
const history = (store, recordId) => store.events.find({ recordId }).sort({ seq: 1 }).toArray();

/** Layer 1: walk every chain in order and re-check sequence, links and hashes. */
async function verifyChains(store, recordIds = null) {
  const query = recordIds ? { recordId: { $in: recordIds } } : {};
  const issues = []; let events = 0, chains = 0, cur = null, prev = GENESIS, expect = 1;
  for (const ev of await store.events.find(query).sort({ recordId: 1, seq: 1 }).toArray()) {
    events++;
    if (ev.recordId !== cur) { cur = ev.recordId; prev = GENESIS; expect = 1; chains++; }
    if (ev.seq !== expect) issues.push({ recordId: cur, seq: ev.seq, problem: 'GAP', detail: `expected seq ${expect}` });
    if (ev.prevHash !== prev) issues.push({ recordId: cur, seq: ev.seq, problem: 'BROKEN_LINK', detail: 'prevHash does not match previous entryHash' });
    if (eventHash(ev) !== ev.entryHash) issues.push({ recordId: cur, seq: ev.seq, problem: 'BAD_HASH', detail: 'content does not match entryHash' });
    prev = ev.entryHash; expect = ev.seq + 1;
  }
  return { chains, events, issues };
}

/** findings_current is only a cache. This rebuilds it by replaying the ledger. */
async function rebuildFindingsCurrent(store) {
  await store.findings.deleteMany({});
  const state = {};
  for (const ev of await store.events.find({ type: { $ne: 'SCAN_DONE' } }).sort({ recordId: 1, seq: 1 }).toArray()) {
    const p = ev.payload;
    if (ev.type === 'FINDING_RAISED' || ev.type === 'FINDING_REOPENED') {
      state[ev.recordId] = { recordId: ev.recordId, project: p.project, rule: p.rule, stage: p.stage, severity: p.severity, sevRank: SEV_RANK[p.severity],
        resource: p.resource, detail: p.detail || '', monthlySaving: p.monthlySaving || 0, status: 'OPEN',
        firstSeen: state[ev.recordId] ? state[ev.recordId].firstSeen : ev.ts, lastChange: ev.ts, lastSeq: ev.seq };
    } else if (ev.type === 'FINDING_FIXED' && state[ev.recordId]) Object.assign(state[ev.recordId], { status: 'FIXED', lastChange: ev.ts, lastSeq: ev.seq });
  }
  for (const d of Object.values(state)) await store.findings.insertOne(d);
  return Object.keys(state).length;
}
module.exports = { SEV_RANK, makeEvent, appendEvent, history, verifyChains, rebuildFindingsCurrent };
