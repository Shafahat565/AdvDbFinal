'use strict';
// Merkle inclusion proof for one event.   node scripts/prove.js demo-co/FO-04/vm-dev-02 1
const { setup, banner, run, args } = require('./_common'); const { proveEvent } = require('../server/integrity/verifier');
run(async () => { const { store, witness, settings, cleanup } = await setup(), rid = args[0] || `${settings.project}/FO-02/account-budget`, seq = Number(args[1] || 1);
  banner(`Proof for ${rid} #${seq}`); console.log(' ', JSON.stringify(await proveEvent(store, witness, rid, seq))); await cleanup(); });
