'use strict';
// Shared start-up code for all scripts: settings, store, witness client.  --fake = in-memory stand-in (no MongoDB needed).
const path = require('path'), os = require('os'), fs = require('fs');
const { loadSettings } = require('../server/config'); const { getClient, Store } = require('../server/db');
const { WitnessClient } = require('../server/integrity/witnessClient');
const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : d; };

async function setup({ fake = false } = {}) {
  const settings = loadSettings();
  if (fake) {
    const fm = require('../test/fakeMongo'); const { makeServer } = require('../witness/witnessServer');
    const store = new Store(new fm.FakeClient('mongodb://fake-primary'), settings.dbName, false);
    const { server } = makeServer({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'cvw-')), secret: 'demo', writeToken: settings.witnessWriteToken, readToken: settings.witnessReadToken });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const witness = new WitnessClient(`http://127.0.0.1:${server.address().port}`, settings.witnessWriteToken, settings.witnessReadToken);
    return { store, witness, settings, cleanup: async () => { server.close(); server.closeAllConnections && server.closeAllConnections(); } };
  }
  const client = await getClient(settings.mongoUri, settings), store = new Store(client, settings.dbName, settings.useMajority);
  return { store, witness: new WitnessClient(settings.witnessUrl, settings.witnessWriteToken, settings.witnessReadToken), settings, cleanup: () => client.close() };
}
const banner = (t) => console.log('\n' + '='.repeat(78) + `\n  ${t}\n` + '='.repeat(78));
const run = (fn) => fn().catch((e) => { console.error('ERROR:', e.message); process.exit(1); });
module.exports = { setup, banner, run, flag, opt, args };
