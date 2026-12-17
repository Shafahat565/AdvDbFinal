'use strict';
// Write an offsite backup (JSON lines + checksums).   node scripts/backup.js
const { setup, banner, run } = require('./_common'); const { makeBackup } = require('../server/integrity/backup');
run(async () => { const { store, settings, cleanup } = await setup(), [folder, m] = await makeBackup(store, settings.backupDir); banner(`Backup written to ${folder}`);
  for (const [fn, meta] of Object.entries(m.files)) console.log(`  ${fn.padEnd(16)} ${String(meta.documents).padStart(6)} documents  sha256 ${meta.sha256.slice(0, 16)}…`); await cleanup(); });
