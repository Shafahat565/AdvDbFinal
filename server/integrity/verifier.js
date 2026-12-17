'use strict';
// Check the database against the witness and say exactly what is MODIFIED, MISSING or EXTRA.
const clock = require('../clock');
const { eventHash, merkleRoot, merkleProof, verifyProof } = require('../hashing');
const { verifyChains } = require('../ledger');
const { batchHash } = require('./sealer');

async function verifyBatches(store, witness, { lastN = null, bucket = null } = {}) {
  const problems = []; let ok = 0, checked = 0, witnessReachable = true, anchors = {};
  let batches = await store.batches.find(bucket ? { bucket } : {}).sort({ bucket: 1 }).toArray();
  if (lastN && !bucket) batches = batches.slice(-lastN);
  if (witness) { try { anchors = Object.fromEntries((await witness.list()).map((a) => [a.bucket, a])); } catch { witnessReachable = false; } }
  const dbBuckets = new Set((await store.batches.find({}, { projection: { bucket: 1 } }).toArray()).map((b) => b.bucket));
  if (witness && witnessReachable && !bucket) for (const bk of Object.keys(anchors).sort()) {
    if (!dbBuckets.has(bk) && (!batches.length || bk >= batches[0].bucket || !lastN)) problems.push({ bucket: bk, kind: 'BATCH_MISSING', detail: 'witness has an anchor but the database has no batch' });
  }
  let prev = null;
  for (const b of batches) {
    checked++; const before = problems.length;
    if (merkleRoot(b.leaves.map((l) => l.hash)) !== b.root || batchHash(b) !== b.batchHash || b.count !== b.leaves.length) problems.push({ bucket: b.bucket, kind: 'BATCH_TAMPERED', detail: 'batch document is not self-consistent' });
    if (prev && b.prevBatchHash !== prev.batchHash) problems.push({ bucket: b.bucket, kind: 'BATCH_CHAIN_BROKEN', detail: 'prevBatchHash does not match the previous batch' });
    prev = b;
    if (witness && witnessReachable) {
      const a = anchors[b.bucket];
      if (!a) problems.push({ bucket: b.bucket, kind: 'WITNESS_MISSING', detail: 'bucket was never anchored (or anchor lost)' });
      else if (a.batchHash !== b.batchHash || a.root !== b.root) problems.push({ bucket: b.bucket, kind: 'WITNESS_MISMATCH', expected: a.root, found: b.root, detail: 'database batch differs from what the witness holds' });
    }
    const inBucket = new Map((await store.events.find({ bucket: b.bucket }).toArray()).map((e) => [`${e.recordId}#${e.seq}`, e]));
    const leafKeys = new Set();
    for (const l of b.leaves) {
      const key = `${l.recordId}#${l.seq}`; leafKeys.add(key); const ev = inBucket.get(key);
      if (!ev) problems.push({ bucket: b.bucket, kind: 'MISSING', recordId: l.recordId, seq: l.seq, expected: l.hash, detail: 'event is listed in the sealed batch but not in the database' });
      else { const actual = eventHash(ev); if (actual !== l.hash || ev.entryHash !== l.hash) problems.push({ bucket: b.bucket, kind: 'MODIFIED', recordId: l.recordId, seq: l.seq, expected: l.hash, found: actual, docId: String(ev._id), detail: 'event content differs from the sealed fingerprint' }); }
    }
    for (const [key, ev] of inBucket) if (!leafKeys.has(key)) problems.push({ bucket: b.bucket, kind: 'EXTRA', recordId: ev.recordId, seq: ev.seq, found: ev.entryHash, docId: String(ev._id), detail: 'event is in the database but was not in the sealed batch' });
    if (problems.length === before) ok++;
  }
  const unsealed = (await store.events.distinct('bucket')).filter((b) => !dbBuckets.has(b)).sort();
  return { checked, ok, problems, witnessReachable: witnessReachable || !witness, unsealedBuckets: unsealed };
}

/** Layer 1 (chains) + Layer 2 (batches vs witness) in one report. */
async function verifyAll(store, witness, opts = {}) {
  const startedAt = clock.nowIso();
  const layer1 = await verifyChains(store), layer2 = await verifyBatches(store, witness, opts);
  return { ok: !layer1.issues.length && !layer2.problems.length && layer2.witnessReachable, startedAt, finishedAt: clock.nowIso(), layer1, layer2 };
}

/** Inclusion proof: one event is part of a witnessed batch, without revealing the others. */
async function proveEvent(store, witness, recordId, seq) {
  const ev = await store.events.findOne({ recordId, seq });
  if (!ev) return { ok: false, error: 'event not found' };
  const b = await store.batches.findOne({ bucket: ev.bucket });
  if (!b) return { ok: false, error: 'bucket not sealed yet' };
  const hashes = b.leaves.map((l) => l.hash), idx = b.leaves.findIndex((l) => l.recordId === recordId && l.seq === seq);
  if (idx < 0) return { ok: false, error: 'event is not a leaf of the sealed batch' };
  const proof = merkleProof(hashes, idx);
  let anchor = null; if (witness) { try { anchor = await witness.get(b.bucket); } catch { /* witness down: fall back */ } }
  const root = anchor ? anchor.root : b.root;
  return { ok: verifyProof(eventHash(ev), proof, root), bucket: b.bucket, leafHash: eventHash(ev), proofSteps: proof.length, root, rootFrom: anchor ? 'witness' : 'database' };
}
module.exports = { verifyBatches, verifyAll, proveEvent };
