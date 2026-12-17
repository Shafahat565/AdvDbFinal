'use strict';
// Tiny HTTP client for the witness (uses the built-in fetch of Node 18+).
class WitnessUnavailable extends Error {}
class WitnessClient {
  constructor(baseUrl, writeToken = '', readToken = '', timeoutMs = 3000) { this.base = baseUrl.replace(/\/$/, ''); this.wt = writeToken; this.rt = readToken; this.timeout = timeoutMs; }
  async _call(method, p, body, token) {
    try {
      const r = await fetch(this.base + p, { method, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(this.timeout),
        headers: { 'Content-Type': 'application/json', 'X-Witness-Token': token || this.rt || this.wt } });
      let obj = null; try { obj = await r.json(); } catch { /* empty body */ }
      return [r.status, obj];
    } catch (e) { throw new WitnessUnavailable(e.cause ? String(e.cause.message || e.cause) : e.message); }
  }
  async health() { try { return (await this._call('GET', '/health'))[0] === 200; } catch { return false; } }
  async anchor(b) {
    const [code, obj] = await this._call('POST', '/anchor', { bucket: b.bucket, batchHash: b.batchHash, root: b.root, count: b.count, prevBatchHash: b.prevBatchHash }, this.wt);
    if (code !== 200 && code !== 201) throw new WitnessUnavailable(`anchor refused (${code}): ${JSON.stringify(obj)}`);
    return obj;
  }
  async get(bucket) { const [c, o] = await this._call('GET', '/anchor/' + encodeURIComponent(bucket)); return c === 200 ? o : null; }
  async list() { return (await this._call('GET', '/anchors'))[1] || []; }
  async checkReceipt(r) { const [, o] = await this._call('POST', '/check', r); return !!(o && o.valid); }
}
module.exports = { WitnessClient, WitnessUnavailable };
