'use strict';
// Hashing and Merkle trees: the cryptographic core (Node standard library only).
const crypto = require('crypto');
const GENESIS = '0'.repeat(64);

function canonicalJson(v) {   // same data -> same text: sorted keys, no spaces
  if (Array.isArray(v)) return '[' + v.map(canonicalJson).join(',') + ']';
  if (v !== null && typeof v === 'object') {
    return '{' + Object.keys(v).sort().filter((k) => v[k] !== undefined)
      .map((k) => JSON.stringify(k) + ':' + canonicalJson(v[k])).join(',') + '}';
  }
  return JSON.stringify(v);
}
const sha256Hex = (data) => crypto.createHash('sha256').update(data).digest('hex');

function eventHash(ev) {      // hash of every field except _id and entryHash
  const body = {};
  for (const k of Object.keys(ev)) if (k !== '_id' && k !== 'entryHash') body[k] = ev[k];
  return sha256Hex(canonicalJson(body));
}

// Merkle tree: 0x00 prefix for leaves, 0x01 for inner nodes; an odd node is promoted, not duplicated.
const leaf = (h) => crypto.createHash('sha256').update(Buffer.concat([Buffer.from([0]), Buffer.from(h, 'hex')])).digest();
const node = (l, r) => crypto.createHash('sha256').update(Buffer.concat([Buffer.from([1]), l, r])).digest();
function nextLevel(level) {
  const out = [];
  for (let i = 0; i < level.length; i += 2) out.push(i + 1 < level.length ? node(level[i], level[i + 1]) : level[i]);
  return out;
}
function merkleRoot(hashes) {
  if (!hashes.length) return sha256Hex(Buffer.alloc(0));
  let level = hashes.map(leaf);
  while (level.length > 1) level = nextLevel(level);
  return level[0].toString('hex');
}
function merkleProof(hashes, index) {   // [[side, siblingHex], ...] bottom to top
  let level = hashes.map(leaf); const proof = []; let i = index;
  while (level.length > 1) {
    const sib = i ^ 1;
    if (sib < level.length) proof.push([sib < i ? 'L' : 'R', level[sib].toString('hex')]);
    level = nextLevel(level); i = Math.floor(i / 2);
  }
  return proof;
}
function verifyProof(leafHash, proof, root) {
  let cur = leaf(leafHash);
  for (const [side, sib] of proof) { const s = Buffer.from(sib, 'hex'); cur = side === 'L' ? node(s, cur) : node(cur, s); }
  return cur.toString('hex') === root;
}
module.exports = { GENESIS, canonicalJson, sha256Hex, eventHash, merkleRoot, merkleProof, verifyProof };
