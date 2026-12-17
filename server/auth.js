'use strict';
// Signed session cookie (HMAC-SHA256). No extra packages: payload.signature, both base64url.
const crypto = require('crypto');
const b64 = (s) => Buffer.from(s).toString('base64url');
const sig = (secret, p) => crypto.createHmac('sha256', secret).update(p).digest('base64url');
function sign(secret, data, ttlSeconds = 8 * 3600) {
  const p = b64(JSON.stringify({ ...data, exp: Math.floor(Date.now() / 1000) + ttlSeconds }));
  return `${p}.${sig(secret, p)}`;
}
function verify(secret, token) {
  if (!token || !token.includes('.')) return null;
  const [p, s] = token.split('.'); const good = Buffer.from(sig(secret, p)), got = Buffer.from(s);
  if (good.length !== got.length || !crypto.timingSafeEqual(good, got)) return null;
  const data = JSON.parse(Buffer.from(p, 'base64url').toString());
  return data.exp > Math.floor(Date.now() / 1000) ? data : null;
}
const parseCookies = (h = '') => Object.fromEntries(h.split(';').map((c) => c.trim().split('=')).filter((x) => x[0]).map(([k, ...v]) => [k, v.join('=')]));
module.exports = { sign, verify, parseCookies };
