'use strict';
// Layer 2, writer side: every minute, fingerprint all events of the minute and anchor the fingerprint in the witness.
const clock = require('../clock');
const { GENESIS, canonicalJson, merkleRoot, sha256Hex } = require('../hashing');
const { WitnessUnavailable } = require('./witnessClient');

const batchHash = (b) => sha256Hex(canonicalJson({ bucket: b.bucket, count: b.count, root: b.root, prevBatchHash: b.prevBatchHash }));

function buildBatch(events, bucket, prevBatchHash) {
  const sorted = [...events].sort((a, b) => (a.recordId < b.recordId ? -1 : a.recordId > b.recordId ? 1 : a.seq - b.seq));
  const leaves = sorted.map((e) => ({ recordId: e.recordId, seq: e.seq, hash: e.entryHash }));
  const b = { bucket, count: leaves.length, root: merkleRoot(leaves.map((l) => l.hash)), leaves, prevBatchHash, sealedAt: clock.nowIso() };
  b.batchHash = batchHash(b);
  return b;
}
const closed = (bucket, grace) => clock.now().getTime() >= clock.parseBucket(bucket).getTime() + 60000 + grace * 1000;

/** Seal every finished, not-yet-sealed minute; then (re)try to anchor batches that have no receipt. */
async function sealDue(store, witness, grace = 5, force = false) {
  const sealed = new Set(await store.batches.distinct('bucket'));
  const todo = (await store.events.distinct('bucket')).filter((b) => !sealed.has(b) && (force || closed(b, grace))).sort();
  const results = new Map();
  for (const bucket of todo) {
    const last = await store.batches.findOne({}, { sort: { bucket: -1 } });
    const batch = buildBatch(await store.events.find({ bucket }).toArray(), bucket, last ? last.batchHash : GENESIS);
    await store.batches.insertOne(batch);
    results.set(bucket, { bucket, count: batch.count, root: batch.root, anchored: false });
  }
  for (const batch of await store.batches.find({}).sort({ bucket: 1 }).toArray()) {
    if (await store.receipts.countDocuments({ bucket: batch.bucket })) continue;
    const r = results.get(batch.bucket) || { bucket: batch.bucket, count: batch.count, root: batch.root }; results.set(batch.bucket, r);
    try {
      const rec = await witness.anchor(batch);
      await store.receipts.insertOne({ bucket: batch.bucket, batchHash: batch.batchHash, signature: rec.signature, receivedAt: rec.receivedAt });
      r.anchored = true;
    } catch (e) { if (e instanceof WitnessUnavailable) r.error = e.message; else throw e; }
  }
  return [...results.values()].sort((a, b) => (a.bucket < b.bucket ? -1 : 1));
}
module.exports = { batchHash, buildBatch, sealDue };
