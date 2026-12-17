'use strict';
/* OPTIONAL (advanced): create least-privilege roles and users. Run AFTER starting mongod with --auth and a keyFile.
   The application account may add events but can never update or delete them.
   node scripts/setupSecurity.js --admin-uri "mongodb://root:rootpw@localhost:27017/?replicaSet=rs0&authSource=admin"      */
const { MongoClient } = require('mongodb'); const { opt, run } = require('./_common');
run(async () => {
  const uri = opt('--admin-uri'); if (!uri) throw new Error('--admin-uri is required');
  const dbName = opt('--db', 'chainvault_finops'), c = await new MongoClient(uri).connect(), db = c.db(dbName);
  const priv = (collection, ...actions) => ({ resource: { db: dbName, collection }, actions });
  const ROLES = {
    cvAppWriter: [priv('events', 'find', 'insert'), priv('batches', 'find', 'insert'), priv('receipts', 'find', 'insert'), priv('alerts', 'find', 'insert', 'update'),
      priv('findings_current', 'find', 'insert', 'update', 'remove'), priv('resources', 'find', 'insert', 'update', 'remove'), priv('cost_items', 'find', 'insert', 'remove'),
      priv('budgets', 'find', 'insert', 'update', 'remove'), priv('users', 'find', 'insert'), priv('maintenance', 'find', 'insert', 'update')],
    cvAuditor: [priv('', 'find')],
    cvRestorer: [priv('events', 'find', 'insert', 'remove'), priv('quarantine', 'find', 'insert'), priv('maintenance', 'find', 'insert', 'update')] };
  for (const [role, privileges] of Object.entries(ROLES)) { try { await db.command({ createRole: role, privileges, roles: [] }); console.log('created role', role); } catch (e) { console.log('role', role, '->', e.message); } }
  for (const [user, pwd, role] of [['cv_app', 'app-pw-change-me', 'cvAppWriter'], ['cv_auditor', 'auditor-pw-change-me', 'cvAuditor'], ['cv_restorer', 'restorer-pw-change-me', 'cvRestorer']]) {
    try { await db.command({ createUser: user, pwd, roles: [role] }); console.log('created user', user, 'with role', role); } catch (e) { console.log('user', user, '->', e.message); } }
  console.log('\nPoint CV_MONGO_URI at the cv_app user for the web app and sealer; use cv_restorer only during recovery.'); await c.close(); });
