'use strict';
// Watch the ledger with a MongoDB change stream and raise alerts. Needs a replica set.   node scripts/runMonitor.js
const { setup, banner, run } = require('./_common'); const { runMonitor } = require('../server/integrity/monitor');
run(async () => { const { store } = await setup(); banner('Monitor running: any update / delete / drop on events, batches or receipts raises an alert (Ctrl+C to stop)'); await runMonitor(store); });
