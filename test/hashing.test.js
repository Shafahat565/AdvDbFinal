'use strict';
const { test } = require('node:test'); const assert = require('node:assert');
const { canonicalJson, eventHash, merkleRoot, merkleProof, verifyProof, GENESIS } = require('../server/hashing');

test('canonical JSON is order-independent', () => {
  assert.equal(canonicalJson({ b: 1, a: [2, { y: 1, x: 2 }] }), canonicalJson({ a: [2, { x: 2, y: 1 }], b: 1 }));
});
test('event hash ignores _id and entryHash', () => {
  const e = { recordId: 'p/r/x', seq: 1, payload: { a: 1 } }, h = eventHash(e);
  assert.equal(eventHash({ ...e, _id: 'abc', entryHash: 'zzz' }), h); assert.notEqual(eventHash({ ...e, seq: 2 }), h);
});
test('merkle root changes when any leaf changes or order changes', () => {
  const leaves = [...Array(7).keys()].map((i) => i.toString(16).padStart(64, '0')), root = merkleRoot(leaves);
  for (let i = 0; i < 7; i++) { const t = [...leaves]; t[i] = 'f'.repeat(64); assert.notEqual(merkleRoot(t), root); }
  assert.notEqual(merkleRoot([...leaves].reverse()), root);
});
test('merkle inclusion proofs verify for every tree size 1..17', () => {
  for (let n = 1; n < 18; n++) {
    const leaves = [...Array(n).keys()].map((i) => i.toString(16).padStart(64, '0')), root = merkleRoot(leaves);
    for (let i = 0; i < n; i++) assert.ok(verifyProof(leaves[i], merkleProof(leaves, i), root));
    assert.ok(!verifyProof('e'.repeat(64), merkleProof(leaves, 0), root));
  }
});
test('empty tree and genesis', () => { assert.equal(merkleRoot([]).length, 64); assert.equal(GENESIS, '0'.repeat(64)); });
