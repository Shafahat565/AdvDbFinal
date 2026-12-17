'use strict';
// Create collections, validators, indexes and demo users.   node scripts/initDb.js
const { setup, banner, run } = require('./_common'); const { initDb } = require('../server/schema');
run(async () => { const { store, settings, cleanup } = await setup(); banner(`Initialising database '${settings.dbName}'`);
  for (const l of await initDb(store)) console.log(' ', l); console.log('\nDone. Demo logins: analyst/analyst123, reviewer/reviewer123, admin/admin123'); await cleanup(); });
