'use strict';
/* A tiny in-memory stand-in for the part of the MongoDB Node driver this project uses.
   It exists ONLY so the unit tests run without a MongoDB server. It is not MongoDB: no change streams,
   no real transactions (a transaction here = snapshot, run, roll back on error), a subset of operators. */
const crypto = require('crypto');
const MISSING = Symbol('missing');
const SERVERS = new Map();
class MongoServerError extends Error { constructor(msg, code) { super(msg); this.name = 'MongoServerError'; this.code = code; } }
const oid = () => crypto.randomBytes(12).toString('hex');
const clone = (x) => structuredClone(x);
const getp = (d, p) => {
  const parts = p.split('.');
  function walk(cur, idx) {
    if (idx === parts.length) return cur;
    if (cur === null || cur === undefined || typeof cur !== 'object') return MISSING;
    const k = parts[idx];
    if (Array.isArray(cur)) {
      if (/^\d+$/.test(k)) return Number(k) < cur.length ? walk(cur[Number(k)], idx + 1) : MISSING;
      const vals = [];
      for (const el of cur) { const r = walk(el, idx); if (r !== MISSING) vals.push(r); }
      return vals.length ? vals : MISSING;
    }
    return k in cur ? walk(cur[k], idx + 1) : MISSING;
  }
  return walk(d, 0);
};
const setp = (d, p, v) => { const ks = p.split('.'); let c = d; for (const k of ks.slice(0, -1)) { if (typeof c[k] !== 'object' || c[k] === null) c[k] = {}; c = c[k]; } c[ks[ks.length - 1]] = v; };
const isOps = (v) => v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length && Object.keys(v).every((k) => k.startsWith('$'));
const eq = (val, v) => { if (val === MISSING) return v === null || v === undefined; if (Array.isArray(val) && !Array.isArray(v)) return val.some((x) => eq(x, v)); return JSON.stringify(val) === JSON.stringify(v); };
const cmp = (val, arg, op) => {
  if (val === MISSING || val === null || arg === null) return false;
  if (Array.isArray(val)) return val.some((x) => cmp(x, arg, op));
  return { $gt: val > arg, $gte: val >= arg, $lt: val < arg, $lte: val <= arg }[op];
};
function match(doc, f = {}) {
  for (const [k, v] of Object.entries(f)) {
    if (k === '$and') { if (!v.every((x) => match(doc, x))) return false; }
    else if (k === '$or') { if (!v.some((x) => match(doc, x))) return false; }
    else {
      const val = getp(doc, k);
      if (isOps(v)) {
        for (const [op, arg] of Object.entries(v)) {
          let ok;
          if (op === '$eq') ok = eq(val, arg); else if (op === '$ne') ok = !eq(val, arg);
          else if (['$gt', '$gte', '$lt', '$lte'].includes(op)) ok = cmp(val, arg, op);
          else if (op === '$in') ok = arg.some((x) => eq(val, x)); else if (op === '$nin') ok = !arg.some((x) => eq(val, x));
          else if (op === '$all') ok = Array.isArray(val) && arg.every((x) => val.some((y) => eq(y, x)));
          else if (op === '$size') ok = Array.isArray(val) && val.length === arg;
          else if (op === '$elemMatch') ok = Array.isArray(val) && val.some((el) => (el && typeof el === 'object' ? match(el, arg) : match({ _v: el }, { _v: arg })));
          else if (op === '$exists') ok = (val !== MISSING) === !!arg;
          else if (op === '$type') ok = val !== MISSING && typeOk(val, arg);
          else throw new Error('fake: operator ' + op);
          if (!ok) return false;
        }
      } else if (!eq(val, v)) return false;
    }
  }
  return true;
}
const skey = (v) => (v === MISSING || v === null || v === undefined ? [0, 0] : typeof v === 'number' ? [1, v] : typeof v === 'string' ? [2, v] : [3, String(v)]);
function sortDocs(docs, spec) {
  const pairs = Array.isArray(spec) ? spec : Object.entries(spec);
  return [...docs].sort((a, b) => { for (const [f, d] of pairs) { const x = skey(getp(a, f)), y = skey(getp(b, f)); const c = x[0] - y[0] || (x[1] < y[1] ? -1 : x[1] > y[1] ? 1 : 0); if (c) return c * d; } return 0; });
}
function projectDoc(doc, proj) {
  if (!proj) return doc;
  const inc = Object.keys(proj).filter((k) => proj[k] && k !== '_id');
  if (inc.length) { const o = {}; for (const k of inc) { const v = getp(doc, k); if (v !== MISSING) setp(o, k, clone(v)); } if (proj._id !== 0 && '_id' in doc) o._id = doc._id; return o; }
  const o = {}; for (const k of Object.keys(doc)) if (proj[k] !== 0) o[k] = doc[k]; return o;
}
function typeOk(v, t) {
  if (Array.isArray(t)) return t.some((x) => typeOk(v, x));
  switch (t) { case 'string': return typeof v === 'string'; case 'int': case 'long': return Number.isInteger(v); case 'double': case 'number': return typeof v === 'number';
    case 'object': return v !== null && typeof v === 'object' && !Array.isArray(v); case 'array': return Array.isArray(v); case 'bool': return typeof v === 'boolean'; case 'null': return v === null; default: return true; }
}
function schemaOk(v, sc) {
  if (sc.bsonType && !typeOk(v, sc.bsonType)) return false;
  if (sc.enum && !sc.enum.includes(v)) return false;
  if (typeof v === 'string') { if (sc.minLength && v.length < sc.minLength) return false; if (sc.pattern && !new RegExp(sc.pattern).test(v)) return false; }
  if (typeof v === 'number') { if (sc.minimum !== undefined && v < sc.minimum) return false; if (sc.maximum !== undefined && v > sc.maximum) return false; }
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    for (const r of sc.required || []) if (!(r in v)) return false;
    for (const [k, sub] of Object.entries(sc.properties || {})) if (k in v && !schemaOk(v[k], sub)) return false;
  }
  return true;
}
const expr = (d, e) => { if (typeof e === 'string' && e.startsWith('$')) { const v = getp(d, e.slice(1)); return v === MISSING ? null : v; } return e; };

class Cursor {
  constructor(col, filter, opts = {}) { this.col = col; this.filter = filter || {}; this.opts = opts; this._sort = opts.sort || null; this._limit = opts.limit || 0; }
  sort(s) { this._sort = s; return this; } limit(n) { this._limit = n; return this; } hint() { return this; } project(p) { this.opts.projection = p; return this; } readPref() { return this; }
  async explain() { return { executionStats: { note: 'fake' } }; }
  async toArray() {
    let docs = this.col.docs.filter((d) => match(d, this.filter));
    if (this._sort) docs = sortDocs(docs, this._sort);
    if (this._limit) docs = docs.slice(0, this._limit);
    return docs.map((d) => clone(projectDoc(d, this.opts.projection)));
  }
  async *[Symbol.asyncIterator]() { for (const d of await this.toArray()) yield d; }
}

class Collection {
  constructor(db, name) { this.db = db; this.name = name; this.docs = []; this.indexes = { _id_: [{ _id: 1 }, true] }; this.validator = null; }
  _validate(d) { if (this.validator && this.validator.$jsonSchema && !schemaOk(d, this.validator.$jsonSchema)) throw new MongoServerError('Document failed validation', 121); }
  _unique(d, skip) {
    for (const [name, [keys, uniq]] of Object.entries(this.indexes)) {
      if (!uniq) continue; const kt = (x) => JSON.stringify(Object.keys(keys).map((f) => { const v = getp(x, f); return v === MISSING ? null : v; }));
      for (const o of this.docs) if (o !== skip && kt(o) === kt(d)) throw new MongoServerError(`E11000 duplicate key error index: ${name}`, 11000);
    }
  }
  async insertOne(doc) { if (!('_id' in doc)) doc._id = oid(); const d = clone(doc); this._validate(d); this._unique(d); this.docs.push(d); return { insertedId: d._id, acknowledged: true }; }
  async insertMany(docs) { const ids = []; for (const x of docs) ids.push((await this.insertOne(x)).insertedId); return { insertedIds: ids }; }
  _evalExpr(d, e) {
    if (typeof e === 'string' && e.startsWith('$')) { const v = getp(d, e.slice(1)); return v === MISSING ? 0 : v; }
    if (e && typeof e === 'object' && !Array.isArray(e)) {
      if ('$add' in e) return e.$add.reduce((s, x) => s + Number(this._evalExpr(d, x) || 0), 0);
      if ('$divide' in e) { const [a, b] = e.$divide.map((x) => Number(this._evalExpr(d, x) || 0)); return b ? a / b : 0; }
      if ('$round' in e) { const [a, p = 0] = e.$round.map((x) => Number(this._evalExpr(d, x) || 0)); const m = 10 ** p; return Math.round(a * m) / m; }
      if ('$ifNull' in e) { const v = this._evalExpr(d, e.$ifNull[0]); return v === null || v === undefined ? this._evalExpr(d, e.$ifNull[1]) : v; }
    }
    return clone(e);
  }
  _apply(d, upd, inserting) {
    if (Array.isArray(upd)) {
      for (const stage of upd) {
        if (stage.$set) for (const [k, v] of Object.entries(stage.$set)) setp(d, k, this._evalExpr(d, v));
        else throw new Error('fake: pipeline update stage ' + Object.keys(stage)[0]);
      }
      return;
    }
    for (const [op, spec] of Object.entries(upd)) {
      if (op === '$set') for (const [k, v] of Object.entries(spec)) setp(d, k, clone(v));
      else if (op === '$setOnInsert') { if (inserting) for (const [k, v] of Object.entries(spec)) setp(d, k, clone(v)); }
      else if (op === '$unset') for (const k of Object.keys(spec)) delete d[k];
      else if (op === '$inc') for (const [k, v] of Object.entries(spec)) { const c = getp(d, k); setp(d, k, (c === MISSING ? 0 : c) + v); }
      else if (op === '$push') for (const [k, v] of Object.entries(spec)) {
        const cur = getp(d, k); const arr = Array.isArray(cur) ? cur : [];
        if (v && typeof v === 'object' && '$each' in v) arr.push(...clone(v.$each)); else arr.push(clone(v));
        setp(d, k, arr);
      }
      else throw new Error('fake: update operator ' + op);
    }
  }
  async _update(filter, upd, upsert, many) {
    let targets = this.docs.filter((d) => match(d, filter)); if (!many) targets = targets.slice(0, 1);
    let modified = 0;
    for (const d of targets) { const n = clone(d); this._apply(n, upd); this._validate(n); this._unique(n, d); if (JSON.stringify(n) !== JSON.stringify(d)) modified++; for (const k of Object.keys(d)) delete d[k]; Object.assign(d, n); }
    if (!targets.length && upsert) {
      const n = {}; for (const [k, v] of Object.entries(filter)) if (!k.startsWith('$') && !isOps(v)) n[k] = v;
      this._apply(n, upd, true); if (!('_id' in n)) n._id = oid(); this._validate(n); this._unique(n); this.docs.push(n);
      return { matchedCount: 0, modifiedCount: 0, upsertedId: n._id };
    }
    return { matchedCount: targets.length, modifiedCount: modified, upsertedId: null };
  }
  updateOne(f, u, o = {}) { return this._update(f, u, o.upsert, false); } updateMany(f, u, o = {}) { return this._update(f, u, o.upsert, true); }
  async replaceOne(filter, repl, o = {}) {
    const d = this.docs.find((x) => match(x, filter));
    if (d) { const n = clone(repl); n._id = d._id; this._validate(n); this._unique(n, d); for (const k of Object.keys(d)) delete d[k]; Object.assign(d, n); return { matchedCount: 1, modifiedCount: 1 }; }
    if (o.upsert) { await this.insertOne({ ...repl }); return { matchedCount: 0, modifiedCount: 0, upsertedId: 1 }; }
    return { matchedCount: 0, modifiedCount: 0 };
  }
  async deleteOne(filter) { const i = this.docs.findIndex((d) => match(d, filter)); if (i < 0) return { deletedCount: 0 }; this.docs.splice(i, 1); return { deletedCount: 1 }; }
  async deleteMany(filter) { const keep = this.docs.filter((d) => !match(d, filter)); const n = this.docs.length - keep.length; this.docs = keep; return { deletedCount: n }; }
  find(filter, opts) { return new Cursor(this, filter, opts); }
  async findOne(filter, opts = {}) { const r = await new Cursor(this, filter, { ...opts, limit: 1 }).toArray(); return r[0] || null; }
  async countDocuments(filter) { return this.docs.filter((d) => match(d, filter || {})).length; }
  async estimatedDocumentCount() { return this.docs.length; }
  async distinct(key, filter) { const out = []; for (const d of this.docs) if (match(d, filter || {})) { const v = getp(d, key); if (v !== MISSING && !out.some((x) => eq(x, v))) out.push(v); } return out; }
  async createIndex(keys, o = {}) { const name = o.name || Object.entries(keys).map(([f, d]) => `${f}_${d}`).join('_'); this.indexes[name] = [keys, !!o.unique]; return name; }
  aggregate(pipeline) { return { toArray: async () => this._agg(pipeline) }; }
  _agg(pipeline) {
    let docs = this.docs.map(clone);
    for (const stage of pipeline) {
      const [op, spec] = Object.entries(stage)[0];
      if (op === '$match') docs = docs.filter((d) => match(d, spec));
      else if (op === '$sort') docs = sortDocs(docs, spec); else if (op === '$limit') docs = docs.slice(0, spec);
      else if (op === '$unwind') { const path = (typeof spec === 'string' ? spec : spec.path).slice(1); const out = []; for (const d of docs) { const v = getp(d, path); if (Array.isArray(v)) for (const x of v) { const n = clone(d); setp(n, path, x); out.push(n); } } docs = out; }
      else if (op === '$lookup') { const other = this.db.collection(spec.from); for (const d of docs) { const lv = getp(d, spec.localField); d[spec.as] = other.docs.filter((x) => eq(getp(x, spec.foreignField), lv === MISSING ? null : lv)).map(clone); } }
      else if (op === '$group') docs = this._group(docs, spec);
      else throw new Error('fake: stage ' + op);
    }
    return docs;
  }
  _group(docs, spec) {
    const groups = new Map();
    for (const d of docs) {
      const key = typeof spec._id === 'object' && spec._id !== null ? Object.fromEntries(Object.entries(spec._id).map(([k, e]) => [k, expr(d, e)])) : expr(d, spec._id);
      const hk = JSON.stringify(key); if (!groups.has(hk)) groups.set(hk, { _id: key, s: {}, n: {} }); const g = groups.get(hk);
      for (const [f, acc] of Object.entries(spec)) {
        if (f === '_id') continue; const [op, e] = Object.entries(acc)[0]; const v = expr(d, e);
        if (op === '$sum') g.s[f] = (g.s[f] || 0) + (typeof v === 'number' ? v : 0);
        else if (op === '$avg') { if (typeof v === 'number') { g.s[f] = (g.s[f] || 0) + v; g.n[f] = (g.n[f] || 0) + 1; } }
        else if (op === '$max') g.s[f] = f in g.s ? Math.max(g.s[f], v) : v; else if (op === '$min') g.s[f] = f in g.s ? Math.min(g.s[f], v) : v;
        else if (op === '$push') (g.s[f] = g.s[f] || []).push(v); else throw new Error('fake: accumulator ' + op);
      }
    }
    return [...groups.values()].map((g) => { const o = { _id: g._id }; for (const [f, v] of Object.entries(g.s)) o[f] = g.n[f] ? v / g.n[f] : v; return o; });
  }
}
class Db {
  constructor(server, name) { this.server = server; this.name = name; this.colls = new Map(); }
  collection(n) { if (!this.colls.has(n)) this.colls.set(n, new Collection(this, n)); return this.colls.get(n); }
  async createCollection(n, o = {}) { if (this.colls.has(n)) throw new MongoServerError('collection already exists', 48); const c = this.collection(n); c.validator = o.validator || null; return c; }
  listCollections() { return { toArray: async () => [...this.colls.keys()].map((name) => ({ name })) }; }
  async command(c) {
    if (c.collMod) this.collection(c.collMod).validator = c.validator;
    if (c.hello) return { ok: 1, isWritablePrimary: true, setName: 'fake-rs0', hosts: ['localhost:27017', 'localhost:27018', 'localhost:27019'] };
    if (c.replSetGetStatus) return { ok: 1, set: 'fake-rs0', members: [
      { _id: 0, name: 'localhost:27017', stateStr: 'PRIMARY', health: 1 },
      { _id: 1, name: 'localhost:27018', stateStr: 'SECONDARY', health: 1 },
      { _id: 2, name: 'localhost:27019', stateStr: 'SECONDARY', health: 1 },
      { _id: 3, name: 'localhost:27020', stateStr: 'SECONDARY', health: 1, hidden: true, secondaryDelaySecs: 120 },
    ] };
    return { ok: 1 };
  }
}
class Session {
  constructor(client) { this.client = client; }
  async withTransaction(cb) {
    const snap = this.client.server.snapshot();
    try { return await cb(this); } catch (e) { this.client.server.restore(snap); throw e; }
  }
  async endSession() {}
}
class Server {
  constructor() { this.dbs = new Map(); }
  snapshot() { const s = []; for (const db of this.dbs.values()) for (const c of db.colls.values()) s.push([c, clone(c.docs)]); return s; }
  restore(s) { for (const [c, docs] of s) c.docs = docs; }
}
class FakeClient {
  constructor(uri = 'mongodb://fake') { if (!SERVERS.has(uri)) SERVERS.set(uri, new Server()); this.server = SERVERS.get(uri); }
  db(name) { if (!this.server.dbs.has(name)) this.server.dbs.set(name, new Db(this.server, name)); return this.server.dbs.get(name); }
  startSession() { return new Session(this); }
  async dropDatabase() {} async close() {}
}
const reset = () => SERVERS.clear();
function cloneServer(src, dst) {   // a "delayed replica": a copy of the data at one moment
  const s = SERVERS.get(src), d = new Server(); SERVERS.set(dst, d);
  for (const [dn, db] of s.dbs) { const nd = new Db(d, dn); d.dbs.set(dn, nd); for (const [cn, c] of db.colls) { const nc = nd.collection(cn); nc.docs = clone(c.docs); nc.indexes = { ...c.indexes }; nc.validator = c.validator; } }
}
module.exports = { FakeClient, MongoServerError, reset, cloneServer };
