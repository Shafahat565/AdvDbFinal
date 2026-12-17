'use strict';
// Express server: serves the React build and forwards /api/* to the framework-independent dispatcher.
const path = require('path'), fs = require('fs');
const express = require('express');
const { loadSettings } = require('./config');
const { getClient, Store } = require('./db');
const { WitnessClient } = require('./integrity/witnessClient');
const { createContext, dispatch } = require('./api');
const { parseCookies } = require('./auth');
const recovery = require('./integrity/recovery'), backup = require('./integrity/backup');

async function sourcesFactory(settings) {
  const out = [], folder = recovery.latestBackup(settings.backupDir);
  if (folder && backup.checkBackup(folder)[0]) out.push(new recovery.BackupFileSource(folder));
  try { const c = await getClient(settings.delayedUri, settings); out.push(new recovery.DelayedReplicaSource(new Store(c, settings.dbName, false))); } catch { /* delayed member not reachable */ }
  return out;
}

function createApp(ctx) {
  const app = express(), pub = path.join(__dirname, 'public');
  app.use(express.json());
  app.all('/api/*', async (req, res) => {
    const out = await dispatch(ctx, { method: req.method, path: req.path, query: req.query, body: req.body || {}, cookies: parseCookies(req.headers.cookie), headers: req.headers });
    if (out.cookie) res.setHeader('Set-Cookie', out.cookie);
    res.status(out.status).json(out.body);
  });
  app.use(express.static(pub));
  app.get('*', (req, res) => (fs.existsSync(path.join(pub, 'app.js')) ? res.sendFile(path.join(pub, 'index.html')) : res.status(503).send('Front end not built yet: run "npm run build".')));
  return app;
}

async function main() {
  const settings = loadSettings(), client = await getClient(settings.mongoUri, settings);
  const store = new Store(client, settings.dbName, settings.useMajority);
  const witness = new WitnessClient(settings.witnessUrl, settings.witnessWriteToken, settings.witnessReadToken);
  const ctx = createContext({ store, witness, settings, sourcesFactory: () => sourcesFactory(settings) });
  createApp(ctx).listen(settings.port, () => console.log(`ChainVault FinOps running on http://127.0.0.1:${settings.port}`));
}
module.exports = { createApp };
if (require.main === module) main().catch((e) => { console.error(e.message); process.exit(1); });
