'use strict';
const { test, after } = require('node:test'); const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { newStore, startWitness, clock } = require('./helpers');
const { loadSettings } = require('../server/config'); const { createContext, dispatch } = require('../server/api'); const { parseCookies } = require('../server/auth');
const recovery = require('../server/integrity/recovery'), backup = require('../server/integrity/backup');
after(() => clock.setClock(null));
const P = 'demo-co';

async function setup(sources = async () => []) {
  const { store, fc } = await newStore(), w = await startWitness();
  const ctx = createContext({ store, witness: w.witness, settings: loadSettings({}), sourcesFactory: sources });
  return { ctx, store, fc, close: w.close };
}
class Client {   // tiny cookie-jar client around dispatch()
  constructor(ctx) { this.ctx = ctx; this.cookie = ''; this.csrf = ''; }
  async call(method, p, { query = {}, body = {}, csrf } = {}) {
    const out = await dispatch(this.ctx, { method, path: p, query, body, cookies: parseCookies(this.cookie), headers: { 'x-csrf-token': csrf ?? this.csrf } });
    if (out.cookie) this.cookie = out.cookie.split(';')[0]; return out;
  }
  async login(u) { const r = await this.call('POST', '/api/login', { body: { username: u, password: u + '123' } }); this.csrf = r.body.csrf; return r; }
  act(name) { return this.call('POST', '/api/action/' + name); }
}

test('login is required and a wrong password is refused', async () => {
  const { ctx, close } = await setup(); const c = new Client(ctx);
  assert.equal((await c.call('GET', '/api/dashboard')).status, 401);
  assert.equal((await c.call('POST', '/api/login', { body: { username: 'analyst', password: 'bad' } })).status, 401);
  assert.equal((await c.login('analyst')).status, 200); assert.equal((await c.call('GET', '/api/me')).body.user.role, 'analyst'); await close();
});
test('the whole story works through the API, including the tamper view', async () => {
  const { ctx, store, fc, close } = await setup(); const c = new Client(ctx); await c.login('admin');
  assert.equal((await c.call('GET', '/api/dashboard')).body.last, null);
  assert.match((await c.act('load')).body.message, /Demo data loaded/); assert.match((await c.act('scan')).body.message, /score 19/);
  for (const p of ['/api/dashboard', '/api/findings', '/api/costs', '/api/integrity', '/api/alerts']) assert.equal((await c.call('GET', p)).status, 200);
  assert.equal((await c.call('GET', '/api/history', { query: { record: `${P}/FO-04/vm-dev-02` } })).status, 200);
  assert.ok((await c.call('GET', '/api/findings')).body.rows.some((r) => r.resource === 'vm-dev-02'));
  assert.ok((await c.call('GET', '/api/costs')).body.alloc.some((a) => a.project === 'UNTAGGED'));
  fc.advance({ minutes: 2 }); assert.match((await c.act('seal')).body.message, /Sealed 1 minute/);
  assert.match((await c.act('verify')).body.message, /ALL OK/);
  await store.events.updateOne({ recordId: `${P}/FO-04/vm-dev-02`, seq: 1 }, { $set: { 'payload.monthlySaving': 1 } });
  const msg = (await c.act('verify')).body.message; assert.match(msg, /PROBLEMS FOUND/);
  const integ = (await c.call('GET', '/api/integrity')).body; assert.ok(!integ.verify.ok && integ.batches[0].problems.includes('MODIFIED'));
  assert.equal((await c.call('GET', '/api/prove', { query: { record: `${P}/FO-02/account-budget`, seq: 1 } })).status, 200);
  assert.equal((await c.call('GET', '/api/summary')).body.lastScan.score, 19); assert.equal((await c.call('GET', '/api/findings')).body.rows.length, 14); await close();
});
test('roles are enforced on the server, and CSRF is required', async () => {
  const { ctx, close } = await setup(); const r = new Client(ctx); await r.login('reviewer');
  assert.equal((await r.act('load')).status, 403); assert.equal((await r.act('recover')).status, 403);
  assert.equal((await r.call('POST', '/api/action/verify', { csrf: 'wrong' })).status, 400); assert.equal((await r.act('verify')).status, 200);
  const a = new Client(ctx); await a.login('analyst'); assert.equal((await a.act('backup')).status, 403); await close();
});
test('a forged session cookie is refused', async () => {
  const { ctx, close } = await setup(); const c = new Client(ctx); await c.login('reviewer');
  c.cookie = c.cookie.replace(/\.[^.]+$/, '.AAAA'); assert.equal((await c.call('GET', '/api/dashboard')).status, 401); await close();
});
test('the recovery button restores a wiped ledger from a backup', async () => {
  const holder = {}; const { ctx, store, fc, close } = await setup(async () => [new recovery.BackupFileSource(holder.f)]);
  const c = new Client(ctx); await c.login('admin'); await c.act('load'); await c.act('scan'); fc.advance({ minutes: 2 }); await c.act('seal');
  holder.f = (await backup.makeBackup(store, fs.mkdtempSync(path.join(os.tmpdir(), 'cvb-'))))[0]; await store.events.deleteMany({});
  assert.match((await c.act('recover')).body.message, /Verification after: OK/); await close();
});
