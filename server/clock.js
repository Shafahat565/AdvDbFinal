'use strict';
// One place for "what time is it" so tests can control it. Timestamps are fixed-format UTC strings.
let override = null;
const now = () => (override ? override() : new Date());
const iso = (d) => d.toISOString();                       // 2026-11-12T02:17:58.412Z
const nowIso = () => iso(now());
const bucketOf = (ts) => ts.slice(0, 16);                  // minute bucket 'YYYY-MM-DDTHH:MM'
const parseBucket = (b) => new Date(b + ':00.000Z');
const todayStr = () => now().toISOString().slice(0, 10);
const daysAgo = (n) => new Date(now().getTime() - n * 86400000).toISOString().slice(0, 10);
const setClock = (fn) => { override = fn; };
module.exports = { now, iso, nowIso, bucketOf, parseBucket, todayStr, daysAgo, setClock };
