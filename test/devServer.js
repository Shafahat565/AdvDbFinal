'use strict';
// Serves the built React app + the same API dispatcher over plain node:http, backed by the in-memory stand-in.
// Used for screenshots and quick demos without MongoDB.  node test/devServer.js  ->  http://127.0.0.1:5055
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const fake = require('./fakeMongo');
const { Store } = require('../server/db'); const { initDb } = require('../server/schema'); const { loadSettings } = require('../server/config');
const { createContext, dispatch } = require('../server/api'); const { parseCookies } = require('../server/auth');
const { makeServer } = require('../witness/witnessServer'); const { WitnessClient } = require('../server/integrity/witnessClient');
const recovery = require('../server/integrity/recovery');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

async function start({ port = 5055, backupHolder = {} } = {}) {
  fake.reset();
  const settings = loadSettings({}), store = new Store(new fake.FakeClient('mongodb://dev'), 'dev', false); await initDb(store);
  const w = makeServer({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'cvdev-')), secret: 's', writeToken: settings.witnessWriteToken, readToken: settings.witnessReadToken });
  await new Promise((r) => w.server.listen(0, '127.0.0.1', r));
  const witness = new WitnessClient(`http://127.0.0.1:${w.server.address().port}`, settings.witnessWriteToken, settings.witnessReadToken);
  const ctx = createContext({ store, witness, settings, sourcesFactory: async () => (backupHolder.folder ? [new recovery.BackupFileSource(backupHolder.folder)] : []) });
  const pub = path.join(__dirname, '..', 'server', 'public');
  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname.startsWith('/api/')) {
      let body = ''; for await (const c of req) body += c;
      const out = await dispatch(ctx, { method: req.method, path: u.pathname, query: Object.fromEntries(u.searchParams), body: body ? JSON.parse(body) : {}, cookies: parseCookies(req.headers.cookie), headers: req.headers });
      const h = { 'Content-Type': 'application/json' }; if (out.cookie) h['Set-Cookie'] = out.cookie;
      res.writeHead(out.status, h); return res.end(JSON.stringify(out.body));
    }
    const file = path.join(pub, u.pathname === '/' ? 'index.html' : u.pathname);
    if (fs.existsSync(file) && fs.statSync(file).isFile()) { res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'text/plain' }); return res.end(fs.readFileSync(file)); }
    res.writeHead(404); res.end();
  });
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  return { ctx, store, witness, backupHolder, close: () => { server.close(); w.server.close(); } };
}
module.exports = { start };
if (require.main === module) start().then(() => console.log('dev server on http://127.0.0.1:5055  (admin / admin123)'));
