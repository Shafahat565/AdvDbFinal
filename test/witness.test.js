'use strict';
const { test, after } = require('node:test'); const assert = require('node:assert');
const { startWitness, clock } = require('./helpers');
after(() => clock.setClock(null));
const raw = async (method, url, token, body) => { const r = await fetch(url, { method, body: body && JSON.stringify(body), headers: { 'X-Witness-Token': token || '' } }); return [r.status, await r.json()]; };

test('tokens, idempotent anchoring, 409 on conflict, 404, receipt signatures', async () => {
  const { witness, base, close } = await startWitness();
  const a = { bucket: '2026-11-11T12:00', batchHash: 'a'.repeat(64), root: 'b'.repeat(64), count: 3, prevBatchHash: '0'.repeat(64) };
  assert.equal((await raw('POST', base + '/anchor', 'rt', a))[0], 401);
  assert.equal((await raw('POST', base + '/anchor', 'wt', a))[0], 201);
  assert.equal((await raw('POST', base + '/anchor', 'wt', a))[0], 200);
  assert.equal((await raw('POST', base + '/anchor', 'wt', { ...a, batchHash: 'c'.repeat(64) }))[0], 409);
  assert.equal((await raw('GET', base + '/anchors', 'nope'))[0], 401);
  const [code, row] = await raw('GET', base + '/anchor/' + encodeURIComponent(a.bucket), 'rt'); assert.ok(code === 200 && row.batchHash === 'a'.repeat(64));
  assert.ok(await witness.checkReceipt(row)); assert.ok(!(await witness.checkReceipt({ ...row, root: 'd'.repeat(64) })));
  assert.equal((await raw('GET', base + '/anchor/1999-01-01T00%3A00', 'rt'))[0], 404); await close();
});
