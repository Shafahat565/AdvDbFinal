'use strict';
const path = require('path'), os = require('os'), fs = require('fs');
const fake = require('./fakeMongo');
const clock = require('../server/clock');
const { Store } = require('../server/db');
const { initDb } = require('../server/schema');
const { makeServer } = require('../witness/witnessServer');
const { WitnessClient } = require('../server/integrity/witnessClient');

class FakeClock { constructor() { this.t = new Date('2026-11-11T12:00:00.000Z'); } now() { return new Date(this.t); } advance({ seconds = 0, minutes = 0 } = {}) { this.t = new Date(this.t.getTime() + seconds * 1000 + minutes * 60000); } }
async function newStore() {
  fake.reset(); const fc = new FakeClock(); clock.setClock(() => fc.now());
  const store = new Store(new fake.FakeClient('mongodb://primary'), 'cvf_test', true);
  await initDb(store); return { store, fc };
}
async function startWitness() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cvw-'));
  const { server } = makeServer({ dataDir: dir, secret: 's', writeToken: 'wt', readToken: 'rt' });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { witness: new WitnessClient(base, 'wt', 'rt'), base, close: () => new Promise((r) => { server.close(r); server.closeAllConnections && server.closeAllConnections(); }) };
}
module.exports = { fake, clock, newStore, startWitness, FakeClock };
