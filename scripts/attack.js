'use strict';
/* ATTACK SIMULATOR (demo only): behaves like someone with direct database access.
   edit         change a saving in an old finding, leave the hash alone       (Layer 1 and Layer 2 catch it)
   edit-smart   change it AND repair every hash after it                      (only Layer 2 / the witness catches it)
   delete-last  delete the last event of a chain                              (Layer 1 is fooled, Layer 2 catches it)
   insert-fake  insert a forged event into a sealed minute                    (EXTRA)
   wipe         delete the whole ledger (ransomware style)                    (everything MISSING)
   usage: node scripts/attack.js <mode>                                                                          */
const { setup, banner, run, args } = require('./_common'); const { smartEdit } = require('../server/integrity/attacks');
const { makeEvent } = require('../server/ledger'); const { GENESIS } = require('../server/hashing');
run(async () => { const mode = args[0]; if (!['edit', 'edit-smart', 'delete-last', 'insert-fake', 'wipe'].includes(mode)) return console.log('usage: node scripts/attack.js edit|edit-smart|delete-last|insert-fake|wipe');
  const { store, settings, cleanup } = await setup(), P = settings.project; banner(`ATTACK: ${mode}`);
  if (mode === 'edit') { await store.events.updateOne({ recordId: `${P}/FO-04/vm-dev-02`, seq: 1 }, { $set: { 'payload.monthlySaving': 9999 } }); console.log('  changed monthlySaving to 9999, hashes left untouched'); }
  else if (mode === 'edit-smart') { await smartEdit(store, `${P}/FO-04/vm-dev-02`, 1, (e) => { e.payload.monthlySaving = 9999; }); console.log('  changed monthlySaving to 9999 and repaired every hash and link after it'); }
  else if (mode === 'delete-last') console.log('  deleted the "no budget alert" finding:', (await store.events.deleteOne({ recordId: `${P}/FO-02/account-budget`, seq: 1 })).deletedCount, 'event');
  else if (mode === 'insert-fake') { const b = await store.batches.findOne({}, { sort: { bucket: 1 } }); await store.events.insertOne(makeEvent(`${P}/FO-99/fake-saving`, 1, 'FINDING_FIXED', { project: P, rule: 'FO-99', detail: 'forged' }, 'mallory', GENESIS, b.bucket + ':01.000Z')); console.log('  inserted forged event into sealed minute', b.bucket); }
  else console.log('  deleted', (await store.events.deleteMany({})).deletedCount, 'events');
  console.log('  Now run: node scripts/verify.js'); await cleanup(); });
