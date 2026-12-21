'use strict';
// Collections, JSON-Schema validators, indexes and demo users.   Run once: node scripts/initDb.js
const crypto = require('crypto');
const HEX64 = '^[0-9a-f]{64}$';
const ISO_TS = '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z$';
const INT = ['int', 'long'];
const schema = (required, properties) => ({ $jsonSchema: { bsonType: 'object', required, properties } });

const VALIDATORS = {
  events: schema(['recordId', 'seq', 'type', 'payload', 'actor', 'ts', 'bucket', 'prevHash', 'entryHash', 'v'], {
    recordId: { bsonType: 'string', minLength: 3 }, seq: { bsonType: INT, minimum: 1 },
    type: { enum: ['FINDING_RAISED', 'FINDING_FIXED', 'FINDING_REOPENED', 'SCAN_DONE'] },
    payload: { bsonType: 'object' }, actor: { bsonType: 'string' },
    ts: { bsonType: 'string', pattern: ISO_TS }, bucket: { bsonType: 'string', minLength: 16 },
    prevHash: { bsonType: 'string', pattern: HEX64 }, entryHash: { bsonType: 'string', pattern: HEX64 }, v: { bsonType: INT } }),
  batches: schema(['bucket', 'count', 'root', 'leaves', 'prevBatchHash', 'batchHash', 'sealedAt'], {
    bucket: { bsonType: 'string' }, count: { bsonType: INT, minimum: 0 }, root: { bsonType: 'string', pattern: HEX64 },
    leaves: { bsonType: 'array' }, prevBatchHash: { bsonType: 'string', pattern: HEX64 }, batchHash: { bsonType: 'string', pattern: HEX64 } }),
  receipts: schema(['bucket', 'batchHash', 'signature', 'receivedAt'], { bucket: { bsonType: 'string' }, batchHash: { bsonType: 'string', pattern: HEX64 } }),
  findings_current: schema(['recordId', 'project', 'rule', 'stage', 'severity', 'resource', 'status'], {
    severity: { enum: ['High', 'Medium', 'Low'] }, status: { enum: ['OPEN', 'FIXED'] }, stage: { enum: ['Inform', 'Optimize', 'Operate'] } }),
  resources: schema(['resourceId', 'project', 'type'], { type: { enum: ['vm', 'disk', 'snapshot', 'bucket', 'lb'] }, tags: { bsonType: 'object' } }),
  cost_items: schema(['date', 'month', 'resourceId', 'service', 'project', 'costUSD'], { costUSD: { bsonType: 'number', minimum: 0 }, date: { bsonType: 'string', minLength: 10 } }),
  budgets: schema(['project', 'monthlyBudget'], { monthlyBudget: { bsonType: 'number', minimum: 0 },
    availableReserve: { bsonType: 'number', minimum: 0 }, version: { bsonType: INT, minimum: 1 } }),
  finops_policies: schema(['policyCode', 'title', 'stage'], { policyCode: { bsonType: 'string', minLength: 3 },
    title: { bsonType: 'string', minLength: 3 }, stage: { enum: ['Inform', 'Optimize', 'Operate'] } }),
  policy_assignments: schema(['resourceId', 'policyCode', 'quarter', 'assignedBy', 'assignedAt'], {
    resourceId: { bsonType: 'string', minLength: 2 }, policyCode: { bsonType: 'string', minLength: 3 },
    quarter: { bsonType: 'string', minLength: 6 }, priority: { enum: ['High', 'Medium', 'Low'] } }),
  metric_buckets: schema(['resourceId', 'day', 'bucketNo', 'readings', 'count'], {
    resourceId: { bsonType: 'string' }, day: { bsonType: 'string', minLength: 10 },
    bucketNo: { bsonType: INT, minimum: 1 }, readings: { bsonType: 'array' }, count: { bsonType: INT, minimum: 0 } }),
  project_stats: schema(['project', 'totalScans', 'scoreSum', 'avgScore'], {
    project: { bsonType: 'string' }, totalScans: { bsonType: INT, minimum: 0 },
    scoreSum: { bsonType: 'number', minimum: 0 }, avgScore: { bsonType: 'number', minimum: 0 } }),
  dashboard_views: schema(['project', 'topFindings', 'updatedAt'], {
    project: { bsonType: 'string' }, topFindings: { bsonType: 'array' } }),
  cloud_offers: schema(['offerId', 'project', 'provider', 'skuName', 'monthlyUSD'], {
    offerId: { bsonType: 'string', minLength: 2 }, provider: { bsonType: 'string' },
    monthlyUSD: { bsonType: 'number', minimum: 0 }, discountPct: { bsonType: 'number', minimum: 0 } }),
  alerts: schema(['ts', 'severity', 'kind'], { severity: { enum: ['critical', 'warning', 'info'] } }),
  users: schema(['username', 'role', 'salt', 'pwHash'], { role: { enum: ['analyst', 'reviewer', 'admin'] } }),
};

const A = 1, D = -1;
const INDEXES = {
  events: [[{ recordId: A, seq: A }, true, 'uq_record_seq'], [{ bucket: A, recordId: A, seq: A }, false, 'ix_bucket_record_seq'],
           [{ actor: A, ts: D }, false, 'ix_actor_ts'], [{ type: A, ts: D }, false, 'ix_type_ts']],
  batches: [[{ bucket: A }, true, 'uq_bucket']], receipts: [[{ bucket: A }, true, 'uq_bucket']],
  findings_current: [[{ recordId: A }, true, 'uq_record'], [{ status: A, sevRank: D }, false, 'ix_status_sev']],
  resources: [[{ resourceId: A }, true, 'uq_resource'], [{ project: A, type: A, avgCpu7d: D }, false, 'ix_res_proj_type_cpu'],
              [{ complianceTags: A }, false, 'ix_res_compliance_tags']],
  cost_items: [[{ project: A, date: A, resourceId: A }, false, 'ix_project_date_res'], [{ month: A, service: A }, false, 'ix_month_service']],
  budgets: [[{ project: A }, true, 'uq_project']],
  finops_policies: [[{ policyCode: A }, true, 'uq_policy_code']],
  policy_assignments: [[{ resourceId: A, policyCode: A, quarter: A }, true, 'uq_res_policy_quarter'], [{ policyCode: A }, false, 'ix_assign_policy']],
  metric_buckets: [[{ resourceId: A, day: A, bucketNo: A }, true, 'uq_metric_bucket']],
  project_stats: [[{ project: A }, true, 'uq_stats_project']],
  dashboard_views: [[{ project: A }, true, 'uq_view_project']],
  cloud_offers: [[{ offerId: A }, true, 'uq_offer_id'], [{ project: A, provider: A, monthlyUSD: A }, false, 'ix_offer_proj_prov_price']],
  alerts: [[{ ts: D }, false, 'ix_ts']], users: [[{ username: A }, true, 'uq_username']],
  quarantine: [[{ recordId: A, seq: A }, false, 'ix_record_seq']],
};
const DEMO_USERS = [['analyst', 'analyst123', 'analyst'], ['reviewer', 'reviewer123', 'reviewer'], ['admin', 'admin123', 'admin']];

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  return [salt, crypto.pbkdf2Sync(password, Buffer.from(salt, 'hex'), 200000, 32, 'sha256').toString('hex')];
}
const checkPassword = (pw, salt, h) => { const a = Buffer.from(hashPassword(pw, salt)[1]), b = Buffer.from(h); return a.length === b.length && crypto.timingSafeEqual(a, b); };

async function initDb(store, seedUsers = true) {
  const log = [];
  const existing = new Set((await store.db.listCollections().toArray()).map((c) => c.name));
  for (const name of [...Object.keys(VALIDATORS), 'quarantine', 'maintenance']) {
    const validator = VALIDATORS[name];
    if (!existing.has(name)) { await store.db.createCollection(name, validator ? { validator } : {}); log.push(`created collection ${name}`); }
    else if (validator) { await store.db.command({ collMod: name, validator, validationLevel: 'strict', validationAction: 'error' }); log.push(`updated validator on ${name}`); }
  }
  for (const [name, idx] of Object.entries(INDEXES)) for (const [keys, unique, iname] of idx) {
    await store.db.collection(name).createIndex(keys, { unique, name: iname }); log.push(`index ${name}.${iname}${unique ? ' (unique)' : ''}`);
  }
  if (seedUsers) for (const [u, pw, role] of DEMO_USERS) {
    if (!(await store.users.countDocuments({ username: u }))) {
      const [salt, h] = hashPassword(pw); await store.users.insertOne({ username: u, role, salt, pwHash: h }); log.push(`seeded demo user ${u} (${role})`);
    }
  }
  return log;
}
module.exports = { VALIDATORS, INDEXES, hashPassword, checkPassword, initDb };
