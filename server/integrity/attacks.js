'use strict';
// Attack helper used by the demo, the attack script and the tests. Acts like someone with direct database access.
const { eventHash } = require('../hashing');
/** Change one event AND repair every hash and link after it, so the chain looks perfectly consistent.
 *  Layer 1 (the hash chain) cannot see this. Only the witness can. */
async function smartEdit(store, recordId, seq, mutate) {
  let prev = null;
  for (const ev of await store.events.find({ recordId, seq: { $gte: seq } }).sort({ seq: 1 }).toArray()) {
    if (ev.seq === seq) mutate(ev); else ev.prevHash = prev;
    ev.entryHash = eventHash(ev);
    await store.events.replaceOne({ _id: ev._id }, ev);
    prev = ev.entryHash;
  }
}
module.exports = { smartEdit };
