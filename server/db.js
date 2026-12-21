'use strict';
// Connection and collection handles. One Store object is passed around the whole app.
// 'Critical' collections (ledger, batches, receipts, cache) use write concern majority + read concern majority,
// so a write is acknowledged only after most replica-set members have it.
const { loadSettings } = require('./config');

async function getClient(uri, settings = loadSettings()) {
  const { MongoClient } = require('mongodb');          // loaded lazily so tests do not need the driver
  const client = new MongoClient(uri || settings.mongoUri, { serverSelectionTimeoutMS: 5000, appName: 'chainvault-finops' });
  await client.connect();
  return client;
}

class Store {
  constructor(client, dbName, majority = true) {
    this.client = client; this.db = client.db(dbName); this.majority = majority;
    const opts = majority ? { writeConcern: { w: 'majority' }, readConcern: { level: 'majority' } }
                          : { writeConcern: { w: 1 }, readConcern: { level: 'local' } };
    this.events = this.db.collection('events', opts);
    this.batches = this.db.collection('batches', opts);
    this.receipts = this.db.collection('receipts', opts);
    this.findings = this.db.collection('findings_current', opts);
    for (const n of ['alerts', 'users', 'quarantine', 'resources', 'cost_items', 'budgets', 'maintenance',
      'finops_policies', 'policy_assignments', 'metric_buckets', 'project_stats', 'dashboard_views', 'cloud_offers']) this[n] = this.db.collection(n);
  }
  /** Run fn(session) as one all-or-nothing multi-document transaction (replica set required). */
  async transaction(fn) {
    const session = this.client.startSession();
    let result;
    try {
      await session.withTransaction(async () => { result = await fn(session); },
        { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });
    } finally { await session.endSession(); }
    return result;
  }
}
module.exports = { getClient, Store };
