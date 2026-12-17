'use strict';
// Offsite backup: dump the ledger collections to JSON-lines files with a checksum manifest.
const fs = require('fs'), path = require('path');
const clock = require('../clock');
const { sha256Hex } = require('../hashing');

async function makeBackup(store, backupDir) {
  const stamp = clock.now().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  const folder = path.join(backupDir, `backup-${stamp}`); fs.mkdirSync(folder, { recursive: true });
  const manifest = { createdAt: clock.nowIso(), files: {} };
  for (const name of ['events', 'batches', 'receipts']) {
    const docs = await store[name].find({}).sort({ _id: 1 }).toArray();
    const text = docs.map((d) => { const { _id, ...rest } = d; return JSON.stringify(rest); }).join('\n') + (docs.length ? '\n' : '');
    fs.writeFileSync(path.join(folder, `${name}.jsonl`), text);
    manifest.files[`${name}.jsonl`] = { documents: docs.length, sha256: sha256Hex(Buffer.from(text)) };
  }
  fs.writeFileSync(path.join(folder, 'manifest.json'), JSON.stringify(manifest, null, 2));
  return [folder, manifest];
}
function checkBackup(folder) {
  const manifest = JSON.parse(fs.readFileSync(path.join(folder, 'manifest.json'), 'utf8')); const bad = [];
  for (const [fn, meta] of Object.entries(manifest.files)) if (sha256Hex(fs.readFileSync(path.join(folder, fn))) !== meta.sha256) bad.push(fn);
  return [!bad.length, bad];
}
module.exports = { makeBackup, checkBackup };
