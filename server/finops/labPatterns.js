'use strict';
/* MongoDB Coursework Query & Pattern Operations (CSC316 Labs 1, 3, 4, 5, 10, 11).
   Every function executes real MongoDB queries and also returns `querySpec` (exact mongosh command + filter/update)
   so the web UI and viva presenter can inspect and explain the exact query running behind every feature. */
const clock = require('../clock');

const MAX_BUCKET_SIZE = 5; // Lab 5 Bucket Pattern: roll over to bucketNo + 1 when count reaches 5

// ─── LAB 1 & LAB 3: Resource Inventory CRUD, Nested/Array/$elemMatch/$exists/$type/Projection/Sort/Limit ───

async function searchResources(store, project, q = {}) {
  const filter = { project };
  if (q.type) filter.type = q.type;
  if (q.env) filter['tags.env'] = q.env;                          // Lab 3: nested dot notation
  if (q.region) filter['ownerProfile.region'] = q.region;          // Lab 3 & 4: nested 1:1 embedded profile
  if (q.minCpu !== undefined && q.minCpu !== '') filter.avgCpu7d = { ...(filter.avgCpu7d || {}), $gte: Number(q.minCpu) };
  if (q.maxCpu !== undefined && q.maxCpu !== '') filter.avgCpu7d = { ...(filter.avgCpu7d || {}), $lte: Number(q.maxCpu) };

  // Lab 3: Array operators — $in (OR), $all (AND), $size (exact length)
  const tags = typeof q.complianceTags === 'string' && q.complianceTags.trim()
    ? q.complianceTags.split(',').map((s) => s.trim()).filter(Boolean) : [];
  if (tags.length) {
    filter.complianceTags = q.tagMode === 'all' ? { $all: tags } : { $in: tags };
  } else if (q.tagSize !== undefined && q.tagSize !== '') {
    filter.complianceTags = { $size: Number(q.tagSize) };
  }

  // Lab 3: Array of objects — $elemMatch (same element) vs dot notation (any elements)
  if (q.checkRule) {
    const passed = q.checkPassed === 'false' ? false : true;
    if (q.elemMatchMode === 'dot') {
      // Deliberately shows the Lab 3 pitfall: dot notation can match rule & passed across DIFFERENT elements
      filter['checkHistory.rule'] = q.checkRule;
      filter['checkHistory.passed'] = passed;
    } else {
      filter.checkHistory = { $elemMatch: { rule: q.checkRule, passed } };
    }
  }

  // Lab 3: $exists and $type
  if (q.hasField) filter[q.hasField] = { $exists: q.existsVal !== 'false' };
  if (q.cpuType) filter.avgCpu7d = { $type: q.cpuType };           // e.g. 'number' or 'double'

  // Lab 3: Projection (only 1s, with _id: 0 as the sole allowed 0)
  const projection = {
    _id: 0, resourceId: 1, type: 1, size: 1, avgCpu7d: 1, peakCpu7d: 1, ageDays: 1, attachedTo: 1,
    'tags.env': 1, 'tags.project': 1, 'ownerProfile.team': 1, 'ownerProfile.region': 1,
    complianceTags: 1, checkHistory: 1,
  };

  // Lab 3: Multi-field Sort + Limit
  const sortMap = {
    cpu_desc: { avgCpu7d: -1, resourceId: 1 },
    cpu_asc: { avgCpu7d: 1, resourceId: 1 },
    type_cpu: { type: 1, avgCpu7d: -1 },
    id_asc: { resourceId: 1 },
  };
  const sort = sortMap[q.sort] || sortMap.type_cpu;
  const limit = Math.max(1, Math.min(50, Number(q.limit || 25)));

  const rows = await store.resources.find(filter, { projection }).sort(sort).limit(limit).toArray();
  const totalMatched = await store.resources.countDocuments(filter);

  const mongosh = `db.resources.find(${JSON.stringify(filter)}, ${JSON.stringify(projection)}).sort(${JSON.stringify(sort)}).limit(${limit})`;
  return { rows, totalMatched, querySpec: { lab: 'Nested, Array, $elemMatch & Projection Query', operation: 'find + projection + sort + limit', filter, projection, sort, limit, mongosh } };
}

async function createResource(store, project, body) {
  const resourceId = String(body.resourceId || '').trim();
  const type = String(body.type || 'vm');
  if (!resourceId) throw Object.assign(new Error('resourceId is required'), { status: 400 });
  const env = String(body.env || 'dev'), team = String(body.team || 'platform-team'), region = String(body.region || 'us-east-1');
  const doc = {
    resourceId, project, type,
    tags: { owner: team, env, project: String(body.projectTag || 'web') },
    ownerProfile: { team, email: `${team.replace(/-team$/, '')}@demo-co.internal`, region },
    complianceTags: Array.isArray(body.complianceTags) ? body.complianceTags : ['monitored'],
    checkHistory: [{ rule: 'FO-01', passed: true, scoreDelta: 0, checkedAt: clock.todayStr() }],
  };
  if (type === 'vm') { doc.size = body.size || 'medium'; doc.avgCpu7d = Number(body.avgCpu7d ?? 25); doc.peakCpu7d = Number(body.peakCpu7d ?? 50); doc.scheduleOff = !!body.scheduleOff; }
  if (type === 'disk') doc.attachedTo = body.attachedTo || null;
  if (type === 'snapshot') doc.ageDays = Number(body.ageDays ?? 10);
  try {
    const res = await store.resources.insertOne(doc);
    return { insertedId: res.insertedId, doc, querySpec: { lab: 'Document Create (CRUD)', operation: 'insertOne', mongosh: `db.resources.insertOne(${JSON.stringify(doc)})` } };
  } catch (e) {
    if (e.code === 11000) throw Object.assign(new Error(`Duplicate resourceId '${resourceId}' blocked by unique index uq_resource (E11000)`), { status: 409 });
    throw e;
  }
}

async function deleteResource(store, project, resourceId) {
  const filter = { project, resourceId };
  const res = await store.resources.deleteOne(filter);
  return { deletedCount: res.deletedCount, querySpec: { lab: 'Document Delete (CRUD)', operation: 'deleteOne', mongosh: `db.resources.deleteOne(${JSON.stringify(filter)})` } };
}

async function updateResourceFull(store, project, resourceId, body) {
  const $set = {};
  if (body.size) $set.size = String(body.size);
  if (body.avgCpu7d !== undefined && body.avgCpu7d !== '') $set.avgCpu7d = Number(body.avgCpu7d);
  if (body.peakCpu7d !== undefined && body.peakCpu7d !== '') $set.peakCpu7d = Number(body.peakCpu7d);
  if (body.scheduleOff !== undefined) $set.scheduleOff = !!body.scheduleOff;
  if (body.ageDays !== undefined && body.ageDays !== '') $set.ageDays = Number(body.ageDays);
  if (body.env) $set['tags.env'] = String(body.env).trim();
  if (body.projectTag) $set['tags.project'] = String(body.projectTag).trim();
  if (body.owner) $set['tags.owner'] = String(body.owner).trim();
  if (body.region) $set['ownerProfile.region'] = String(body.region).trim();
  if (body.team) $set['ownerProfile.team'] = String(body.team).trim();
  if (Array.isArray(body.complianceTags)) $set.complianceTags = body.complianceTags;
  if (!Object.keys($set).length) throw Object.assign(new Error('Provide at least one field to update'), { status: 400 });
  const filter = { project, resourceId };
  const res = await store.resources.updateOne(filter, { $set });
  if (res.matchedCount === 0) throw Object.assign(new Error(`Resource '${resourceId}' not found`), { status: 404 });
  const resource = await store.resources.findOne(filter, { projection: { _id: 0 } });
  return { matchedCount: res.matchedCount, modifiedCount: res.modifiedCount, resource,
    querySpec: { lab: 'Dot-Notation Partial Update ($set)', operation: 'updateOne ($set with dot notation)',
      mongosh: `db.resources.updateOne(${JSON.stringify(filter)}, { $set: ${JSON.stringify($set)} })` } };
}

// Lab 1: Safe Preview-Before-Delete (find() with same filter before deleteMany())
function cleanupFilter(project, body = {}) {
  const kind = body.kind || 'old_snapshots';
  if (kind === 'idle_vms') return { project, type: 'vm', avgCpu7d: { $lt: Number(body.threshold ?? 5) } };
  if (kind === 'unattached_disks') return { project, type: 'disk', attachedTo: null };
  return { project, type: 'snapshot', ageDays: { $gt: Number(body.threshold ?? 90) } };
}

async function previewCleanup(store, project, body) {
  const filter = cleanupFilter(project, body);
  const projection = { _id: 0, resourceId: 1, type: 1, ageDays: 1, avgCpu7d: 1, attachedTo: 1 };
  const matches = await store.resources.find(filter, { projection }).toArray();
  return { matches, count: matches.length, querySpec: { lab: 'Safe Bulk Cleanup (Preview-Before-Delete)', operation: 'find (preview before deleteMany)', filter, mongosh: `db.resources.find(${JSON.stringify(filter)}, ${JSON.stringify(projection)})` } };
}

async function executeCleanup(store, project, body) {
  const filter = cleanupFilter(project, body);
  const res = await store.resources.deleteMany(filter);
  const remaining = await store.resources.countDocuments({ project });
  return { deletedCount: res.deletedCount, remaining, querySpec: { lab: 'Safe Bulk Cleanup (Conditional Delete)', operation: 'deleteMany', filter, mongosh: `db.resources.deleteMany(${JSON.stringify(filter)})` } };
}

// ─── LAB 4: 1:1 Embedded Dot-Notation Update & M:N Junction Collection with Unique Compound Index ───

async function updateOwnerProfile(store, project, resourceId, body) {
  const $set = {};
  if (body.region) $set['ownerProfile.region'] = String(body.region).trim();
  if (body.team) $set['ownerProfile.team'] = String(body.team).trim();
  if (body.email) $set['ownerProfile.email'] = String(body.email).trim();
  if (!Object.keys($set).length) throw Object.assign(new Error('Provide region, team, or email to update'), { status: 400 });
  // Lab 4 Activity A3: dot notation preserves sibling fields inside ownerProfile!
  const filter = { project, resourceId };
  const res = await store.resources.updateOne(filter, { $set });
  const updated = await store.resources.findOne(filter, { projection: { _id: 0, resourceId: 1, ownerProfile: 1 } });
  return { matchedCount: res.matchedCount, modifiedCount: res.modifiedCount, resource: updated,
    querySpec: { lab: '1:1 Embedded Dot-Notation Update', operation: 'updateOne with dot notation', mongosh: `db.resources.updateOne(${JSON.stringify(filter)}, { $set: ${JSON.stringify($set)} })` } };
}

async function listPolicies(store) {
  const policies = await store.finops_policies.find({}, { projection: { _id: 0 } }).sort({ policyCode: 1 }).toArray();
  const assignments = await store.policy_assignments.find({}, { projection: { _id: 0 } }).sort({ quarter: -1, resourceId: 1 }).toArray();
  return { policies, assignments, totalAssignments: assignments.length,
    querySpec: { lab: 'M:N Junction & Unique Compound Index', operation: 'unique compound index (resourceId, policyCode, quarter)',
      mongosh: 'db.policy_assignments.createIndex({ resourceId: 1, policyCode: 1, quarter: 1 }, { unique: true })' } };
}

async function assignPolicy(store, body, actor) {
  const resourceId = String(body.resourceId || '').trim();
  const policyCode = String(body.policyCode || '').trim();
  const quarter = String(body.quarter || '2026-Q4').trim();
  const priority = ['High', 'Medium', 'Low'].includes(body.priority) ? body.priority : 'Medium';
  if (!resourceId || !policyCode) throw Object.assign(new Error('resourceId and policyCode are required'), { status: 400 });
  const doc = { resourceId, policyCode, quarter, priority, assignedBy: actor, assignedAt: clock.nowIso() };
  try {
    const res = await store.policy_assignments.insertOne(doc);
    return { insertedId: res.insertedId, assignment: doc,
      querySpec: { lab: 'M:N Junction Insert (Unique Key Enforced)', operation: 'insertOne into M:N junction', mongosh: `db.policy_assignments.insertOne(${JSON.stringify(doc)})` } };
  } catch (e) {
    if (e.code === 11000) {
      throw Object.assign(new Error(`E11000 duplicate key error on uq_res_policy_quarter: (${resourceId}, ${policyCode}, ${quarter}) already assigned!`), { status: 409, code: 11000 });
    }
    throw e;
  }
}

async function createPolicy(store, body) {
  const policyCode = String(body.policyCode || '').trim().toUpperCase();
  const title = String(body.title || '').trim();
  const stage = ['Inform', 'Optimize', 'Operate'].includes(body.stage) ? body.stage : 'Optimize';
  const targetSavingPct = Math.max(0, Math.min(100, Number(body.targetSavingPct ?? 20)));
  if (!policyCode || !title) throw Object.assign(new Error('policyCode and title are required'), { status: 400 });
  const doc = { policyCode, title, stage, targetSavingPct };
  try {
    const res = await store.finops_policies.insertOne(doc);
    return { insertedId: res.insertedId, policy: doc,
      querySpec: { lab: 'Policy Catalog Create (Unique Index)', operation: 'insertOne', mongosh: `db.finops_policies.insertOne(${JSON.stringify(doc)})` } };
  } catch (e) {
    if (e.code === 11000) throw Object.assign(new Error(`Duplicate policyCode '${policyCode}' blocked by unique index uq_policy_code (E11000)`), { status: 409, code: 11000 });
    throw e;
  }
}

async function updatePolicy(store, policyCode, body) {
  const $set = {};
  if (body.title) $set.title = String(body.title).trim();
  if (['Inform', 'Optimize', 'Operate'].includes(body.stage)) $set.stage = body.stage;
  if (body.targetSavingPct !== undefined && body.targetSavingPct !== '') $set.targetSavingPct = Math.max(0, Math.min(100, Number(body.targetSavingPct)));
  if (!Object.keys($set).length) throw Object.assign(new Error('Provide title, stage, or targetSavingPct'), { status: 400 });
  const filter = { policyCode };
  const res = await store.finops_policies.updateOne(filter, { $set });
  if (res.matchedCount === 0) throw Object.assign(new Error(`Policy '${policyCode}' not found`), { status: 404 });
  const policy = await store.finops_policies.findOne(filter, { projection: { _id: 0 } });
  return { matchedCount: res.matchedCount, modifiedCount: res.modifiedCount, policy,
    querySpec: { lab: 'Policy Catalog Update ($set)', operation: 'updateOne ($set)', mongosh: `db.finops_policies.updateOne(${JSON.stringify(filter)}, { $set: ${JSON.stringify($set)} })` } };
}

async function deletePolicy(store, policyCode) {
  const res = await store.finops_policies.deleteOne({ policyCode });
  const unlinked = await store.policy_assignments.deleteMany({ policyCode });
  return { deletedCount: res.deletedCount, unlinkedAssignments: unlinked.deletedCount,
    querySpec: { lab: 'Policy Delete & Referential Cleanup', operation: 'deleteOne + deleteMany',
      mongosh: `db.finops_policies.deleteOne({ policyCode: "${policyCode}" }); db.policy_assignments.deleteMany({ policyCode: "${policyCode}" })` } };
}

async function unassignPolicy(store, body) {
  const filter = { resourceId: String(body.resourceId || ''), policyCode: String(body.policyCode || ''), quarter: String(body.quarter || '') };
  const res = await store.policy_assignments.deleteOne(filter);
  return { deletedCount: res.deletedCount,
    querySpec: { lab: 'M:N Junction Unlink', operation: 'deleteOne', mongosh: `db.policy_assignments.deleteOne(${JSON.stringify(filter)})` } };
}

// ─── LAB 5: Bucket Pattern, Computed Pattern, Subset Pattern, Denormalization ───

async function recordMetricReading(store, body) {
  const resourceId = String(body.resourceId || 'web-prod-1').trim();
  const day = String(body.day || clock.todayStr());
  const reading = { time: String(body.time || clock.nowIso().slice(11, 16)), cpuPct: Number(body.cpuPct ?? 50), costRate: Number(body.costRate ?? 0.17) };
  const latest = await store.metric_buckets.findOne({ resourceId, day }, { sort: { bucketNo: -1 } });

  if (latest && latest.count < MAX_BUCKET_SIZE) {
    const filter = { resourceId, day, bucketNo: latest.bucketNo };
    const update = { $push: { readings: reading }, $inc: { count: 1 } };
    await store.metric_buckets.updateOne(filter, update);
    const bucket = await store.metric_buckets.findOne(filter, { projection: { _id: 0 } });
    return { rolledOver: false, bucket,
      querySpec: { lab: 'Bucket Schema Pattern ($push + $inc)', operation: 'updateOne ($push + $inc)', mongosh: `db.metric_buckets.updateOne(${JSON.stringify(filter)}, ${JSON.stringify(update)})` } };
  }
  const nextNo = latest ? latest.bucketNo + 1 : 1;
  const newBucket = { resourceId, day, bucketNo: nextNo, readings: [reading], count: 1 };
  await store.metric_buckets.insertOne(newBucket);
  return { rolledOver: !!latest, bucket: newBucket,
    querySpec: { lab: 'Bucket Schema Pattern (Capacity Rollover)', operation: 'insertOne (new bucket after reaching capacity 5)', mongosh: `db.metric_buckets.insertOne(${JSON.stringify(newBucket)})` } };
}

async function getPatternsSummary(store, project) {
  const stats = await store.project_stats.findOne({ project }, { projection: { _id: 0 } });
  const subsetView = await store.dashboard_views.findOne({ project }, { projection: { _id: 0 } });
  const buckets = await store.metric_buckets.find({}, { projection: { _id: 0 } }).sort({ resourceId: 1, day: -1, bucketNo: 1 }).toArray();
  const sampleDenorm = await store.events.find({ type: { $in: ['FINDING_RAISED', 'FINDING_REOPENED'] } },
    { projection: { _id: 0, recordId: 1, seq: 1, ts: 1, 'payload.rule': 1, 'payload.ruleTitleSnapshot': 1, 'payload.resourceTypeSnapshot': 1 } }).sort({ ts: -1 }).limit(3).toArray();
  return {
    maxBucketSize: MAX_BUCKET_SIZE,
    computed: stats,
    subset: subsetView,
    buckets,
    denormalizedSnapshots: sampleDenorm,
    queries: {
      computed: 'db.project_stats.updateOne({ project }, [{ $set: { totalScans: { $add: ["$totalScans", 1] }, scoreSum: { $add: ["$scoreSum", score] } } }, { $set: { avgScore: { $round: [{ $divide: ["$scoreSum", "$totalScans"] }, 1] } } }])',
      subset: 'db.dashboard_views.findOne({ project }, { _id: 0, latestScore: 1, topFindings: 1 })',
      bucket: 'db.metric_buckets.updateOne({ resourceId, day, bucketNo }, { $push: { readings: {...} }, $inc: { count: 1 } })',
      denormalization: 'Stored ruleTitleSnapshot & resourceTypeSnapshot inside events.payload at scan time so historical audit records stay accurate',
    },
  };
}

// ─── LAB 10: Atomic $inc with Conditional $gte Guard & Optimistic Concurrency Control (OCC) ───

async function allocateBudgetReserve(store, project, body) {
  const amount = Number(body.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw Object.assign(new Error('amount must be a positive number'), { status: 400 });
  // Lab 10 Tasks 2, 3, 5: check availableReserve >= amount and deduct in ONE atomic single-document update!
  const filter = { project, availableReserve: { $gte: amount } };
  const update = { $inc: { availableReserve: -amount, allocatedTotal: amount } };
  const res = await store.budgets.updateOne(filter, update);
  const budget = await store.budgets.findOne({ project }, { projection: { _id: 0 } });
  const querySpec = { lab: 'Atomic $inc + Conditional $gte Guard', operation: 'updateOne conditional atomic deduction',
    mongosh: `db.budgets.updateOne(${JSON.stringify(filter)}, ${JSON.stringify(update)})` };
  if (res.matchedCount === 0) {
    throw Object.assign(new Error(`Insufficient reserve: requested $${amount}, available $${budget ? budget.availableReserve : 0} (matchedCount: 0 — negative balance prevented atomically)`), { status: 409, budget, querySpec });
  }
  return { matchedCount: res.matchedCount, modifiedCount: res.modifiedCount, budget, querySpec };
}

async function topUpBudgetReserve(store, project, body) {
  const amount = Number(body.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw Object.assign(new Error('amount must be a positive number'), { status: 400 });
  const filter = { project };
  const update = { $inc: { availableReserve: amount } };
  const res = await store.budgets.updateOne(filter, update);
  const budget = await store.budgets.findOne({ project }, { projection: { _id: 0 } });
  return { matchedCount: res.matchedCount, modifiedCount: res.modifiedCount, budget,
    querySpec: { lab: 'Atomic Single-Document $inc', operation: 'updateOne ($inc)', mongosh: `db.budgets.updateOne(${JSON.stringify(filter)}, ${JSON.stringify(update)})` } };
}

async function updateBudgetOCC(store, project, body) {
  const expectedVersion = Number(body.expectedVersion);
  if (!Number.isInteger(expectedVersion) || expectedVersion < 1) throw Object.assign(new Error('expectedVersion (integer >= 1) is required for OCC'), { status: 400 });
  const $set = {};
  if (body.monthlyBudget !== undefined && body.monthlyBudget !== '') $set.monthlyBudget = Number(body.monthlyBudget);
  if (body.alertThreshold !== undefined && body.alertThreshold !== '') $set.alertThreshold = Number(body.alertThreshold);
  if (!Object.keys($set).length) throw Object.assign(new Error('Provide monthlyBudget or alertThreshold'), { status: 400 });

  // Optimistic Concurrency Control — filter checks expectedVersion and increments version atomically!
  const filter = { project, version: expectedVersion };
  const update = { $set, $inc: { version: 1 } };
  const res = await store.budgets.updateOne(filter, update);
  const current = await store.budgets.findOne({ project }, { projection: { _id: 0 } });
  const querySpec = { lab: 'Optimistic Concurrency Control (OCC)', operation: 'updateOne with version check',
    mongosh: `db.budgets.updateOne(${JSON.stringify(filter)}, ${JSON.stringify(update)})` };
  if (res.matchedCount === 0) {
    throw Object.assign(new Error(`OCC Conflict (409): expected version ${expectedVersion}, but document is at version ${current ? current.version : '?'}. Re-read and retry!`), { status: 409, current, querySpec });
  }
  return { matchedCount: res.matchedCount, modifiedCount: res.modifiedCount, budget: current, querySpec };
}

// ─── LAB 11: Replica Set Status, Read Preferences (primary vs secondary), CAP Theorem ───

async function clusterInfo(store, project, readPref = 'primary') {
  const pref = ['primary', 'secondary', 'secondaryPreferred'].includes(readPref) ? readPref : 'primary';
  let replSet = null;
  try {
    const adminDb = store.client.db('admin');
    const st = await adminDb.command({ replSetGetStatus: 1 });
    replSet = { set: st.set, members: (st.members || []).map((m) => ({ name: m.name, state: m.stateStr, health: m.health, hidden: !!m.hidden })) };
  } catch {
    replSet = { set: 'standalone-or-unavailable', members: [] };
  }
  const primaryRead = await store.budgets.find({ project }).readPref('primary').toArray();
  const prefRead = await store.budgets.find({ project }).readPref(pref).toArray();
  return {
    replSet,
    readPreferenceUsed: pref,
    primaryDoc: primaryRead[0] ? { project: primaryRead[0].project, monthlyBudget: primaryRead[0].monthlyBudget, version: primaryRead[0].version } : null,
    secondaryDoc: prefRead[0] ? { project: prefRead[0].project, monthlyBudget: prefRead[0].monthlyBudget, version: prefRead[0].version } : null,
    capProfile: {
      ledgerAndBudgets: 'CP (Consistency + Partition Tolerance) — writeConcern: "majority", readConcern: "majority", snapshot transactions',
      analyticsReads: 'AP-leaning option — readPreference: "secondaryPreferred" trades brief oplog replication lag (eventual consistency) for read scaling',
      majorityVotes: '2 of 3 voting members (4th member port 27020 is hidden, non-voting, delayed 120s)',
    },
    querySpec: { lab: 'Replica Set Read Preferences & CAP Theorem', operation: `find().readPref("${pref}")`,
      mongosh: `db.budgets.find({ project: "${project}" }).readPref("${pref}")` },
  };
}

module.exports = {
  MAX_BUCKET_SIZE, searchResources, createResource, updateResourceFull, deleteResource, previewCleanup, executeCleanup,
  updateOwnerProfile, listPolicies, createPolicy, updatePolicy, deletePolicy, assignPolicy, unassignPolicy,
  recordMetricReading, getPatternsSummary, allocateBudgetReserve, topUpBudgetReserve, updateBudgetOCC, clusterInfo,
};
