'use strict';
/* The Witness: a tiny, separate service that remembers the Merkle root of every sealed minute.
   Node standard library only. Its OWN storage (an append-only JSON-lines file) and its OWN tokens.
   Run it on a different machine/user than the database so whoever can edit MongoDB cannot also edit the witness.
   It never overwrites: a second, different anchor for the same bucket is refused with HTTP 409.

       node witness/witnessServer.js --port 9100 --data witness_data                              */
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');

class WitnessStore {
  constructor(dataDir, secret) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.file = path.join(dataDir, 'anchors.jsonl'); this.secret = secret; this.anchors = new Map();
    if (fs.existsSync(this.file)) for (const line of fs.readFileSync(this.file, 'utf8').split('\n')) if (line.trim()) { const a = JSON.parse(line); this.anchors.set(a.bucket, a); }
  }
  sign(b, h, r, t) { return crypto.createHmac('sha256', this.secret).update(`${b}|${h}|${r}|${t}`).digest('hex'); }
  anchor(d) {
    const cur = this.anchors.get(d.bucket);
    if (cur) return cur.batchHash === d.batchHash ? [200, cur] : [409, { error: 'bucket already anchored with a different batchHash' }];
    const receivedAt = new Date().toISOString();
    const a = { bucket: d.bucket, batchHash: d.batchHash, root: d.root, count: d.count || 0, prevBatchHash: d.prevBatchHash || '', receivedAt,
      signature: this.sign(d.bucket, d.batchHash, d.root, receivedAt) };
    fs.appendFileSync(this.file, JSON.stringify(a) + '\n'); this.anchors.set(a.bucket, a);
    return [201, a];
  }
  list() { return [...this.anchors.values()].sort((a, b) => (a.bucket < b.bucket ? -1 : 1)); }
  check(d) { const x = Buffer.from(this.sign(d.bucket, d.batchHash, d.root, d.receivedAt)), y = Buffer.from(String(d.signature || '')); return x.length === y.length && crypto.timingSafeEqual(x, y); }
}

function makeServer({ dataDir = 'witness_data', secret = process.env.WITNESS_SECRET || 'witness-signing-secret-change-me',
  writeToken = process.env.CV_WITNESS_WRITE_TOKEN || 'sealer-token-change-me', readToken = process.env.CV_WITNESS_READ_TOKEN || 'reader-token-change-me' } = {}) {
  const store = new WitnessStore(dataDir, secret);
  const send = (res, code, obj) => { const b = JSON.stringify(obj); res.writeHead(code, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(b) }); res.end(b); };
  const server = http.createServer((req, res) => {
    const tok = req.headers['x-witness-token'] || '', canWrite = tok === writeToken, canRead = canWrite || tok === readToken;
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      let data = {}; try { data = body ? JSON.parse(body) : {}; } catch { return send(res, 400, { error: 'bad json' }); }
      const url = req.url.split('?')[0];
      if (req.method === 'GET' && url === '/health') return send(res, 200, { ok: true, anchors: store.anchors.size });
      if (!canRead) return send(res, 401, { error: 'bad token' });
      if (req.method === 'GET' && url === '/anchors') return send(res, 200, store.list());
      if (req.method === 'GET' && url.startsWith('/anchor/')) { const a = store.anchors.get(decodeURIComponent(url.slice(8))); return a ? send(res, 200, a) : send(res, 404, { error: 'not found' }); }
      if (req.method === 'POST' && url === '/anchor') {
        if (!canWrite) return send(res, 401, { error: 'write token required' });
        if (!data.bucket || !data.batchHash || !data.root) return send(res, 400, { error: 'missing fields' });
        const [code, obj] = store.anchor(data); return send(res, code, obj);
      }
      if (req.method === 'POST' && url === '/check') return send(res, 200, { valid: store.check(data) });
      send(res, 404, { error: 'unknown path' });
    });
  });
  return { server, store };
}
module.exports = { makeServer, WitnessStore };

if (require.main === module) {
  const args = process.argv.slice(2), arg = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
  const port = Number(arg('--port', 9100)), host = arg('--host', '127.0.0.1'), dir = arg('--data', 'witness_data');
  const { server } = makeServer({ dataDir: dir });
  server.listen(port, host, () => console.log(`witness listening on http://${host}:${port}  (data: ${dir})  Ctrl+C to stop`));
}
