'use strict';
// Surgical recovery from the delayed replica and/or the latest backup.   node scripts/recover.js [--no-replica]
const { setup, banner, run, flag } = require('./_common'); const { getClient, Store } = require('../server/db');
const recovery = require('../server/integrity/recovery'), backup = require('../server/integrity/backup');
run(async () => { const { store, witness, settings, cleanup } = await setup(), sources = [], folder = recovery.latestBackup(settings.backupDir);
  if (folder && backup.checkBackup(folder)[0]) { sources.push(new recovery.BackupFileSource(folder)); console.log('  source: backup', folder); }
  if (!flag('--no-replica')) { try { const c = await getClient(settings.delayedUri, settings); sources.push(new recovery.DelayedReplicaSource(new Store(c, settings.dbName, false))); console.log('  source: delayed replica', settings.delayedUri); } catch (e) { console.log('  delayed replica not available:', e.message); } }
  if (!sources.length) throw new Error('No clean source available (no backup and no delayed replica).');
  const out = await recovery.recover(store, witness, sources); banner('Recovery report');
  for (const a of out.actions) console.log(`  ${a.problem.padEnd(9)} ${a.recordId || ''} #${a.seq ?? ''}  ->  ${a.result}  ${a.source || ''}`);
  console.log(`\n  restored ${out.restored}, failed ${out.failed}; verification afterwards: ${out.after.ok ? 'ALL OK' : 'STILL PROBLEMS'}`); await cleanup(); process.exit(0); });
