# ChainVault FinOps — Complete Database Viva Q&A, Queries & VS Code Terminal Guide

> **Database:** `chainvault_finops` (MongoDB 8.2 — 4-Node Replica Set `rs0`)
> **Ports:** `27117` (PRIMARY), `27118` (SECONDARY), `27119` (SECONDARY), `27120` (Hidden 120s Delayed Non-Voting SECONDARY)
> **Compass & `mongosh` URI:** `mongodb://localhost:27117,localhost:27118,localhost:27119/?replicaSet=rs0`
> **Web App URL:** `http://127.0.0.1:5000` (Demo logins: `admin/admin123`, `reviewer/reviewer123`, `analyst/analyst123`)

---

## Section 1: Step-by-Step VS Code Terminal Setup (Start Server, `mongosh` & Compass)

### Step 1 — Open Project & Split Terminals in VS Code
1. Open VS Code and open the folder:
   `C:\Users\shafa\Desktop\Uni\7th Sem\1AdvDatabase system\Projects\chainvault-finops`
2. Open the Integrated Terminal: press **`Ctrl + ~`** (or menu **Terminal → New Terminal**).
3. Click the **Split Terminal** icon (`Ctrl + Shift + 5`) so you have **two side-by-side terminals**:
   - **Terminal 1 (Left):** Runs the entire backend stack (`npm run dev`).
   - **Terminal 2 (Right):** Runs `mongosh` queries, `replset.js`, and verification commands live.

### Step 2 — Start Everything with One Command (Terminal 1)
```powershell
npm run dev
```
**What `npm run dev` starts automatically (`scripts/devAll.js`):**
1. Detects `mongod.exe` (`C:\Program Files\MongoDB\Server\8.2\bin\mongod.exe`) and launches the **4-node Replica Set `rs0`** on ports **`27117–27120`** (leaving Windows' default standalone MongoDB service on `27017` untouched).
2. Initializes all **17 collections**, JSON-Schema validators, indexes, and seeds demo data if empty.
3. Starts the **Express Web Server** via **`nodemon`** on `http://127.0.0.1:5000` (auto-reloads on any edit under `server/`).
4. Starts the **Change-Stream Tamper Monitor** (`runMonitor.js`) and **Auto-Sealer** (`runSealer.js`).

### Step 3 — Connect with `mongosh` in VS Code (Terminal 2)
```powershell
mongosh "mongodb://localhost:27117,localhost:27118,localhost:27119/?replicaSet=rs0"
```
Once inside the `rs0 [direct: primary] test>` prompt, switch to the project database and verify:
```javascript
use chainvault_finops
show collections
db.stats()
rs.status().members.map(m => ({ name: m.name, state: m.stateStr, health: m.health }))
```

### Step 4 — Connect MongoDB Compass (GUI)
1. Open **MongoDB Compass** → click **New Connection (`+`)**.
2. Paste: `mongodb://localhost:27117,localhost:27118,localhost:27119/?replicaSet=rs0`
3. Click **Connect** → expand **`chainvault_finops`** to inspect all 17 collections, documents, schema tabs, and indexes visually.

---

## Section 2: Collections, Attributes & Schemas (Viva Q1 – Q6)

### Q1: How many collections are in `chainvault_finops`, and what is each one's schema and role?
**Answer:** There are **17 collections** (15 with strict `$jsonSchema` validators + `quarantine` and `maintenance`), organized into four logical layers:

| # | Collection | Schema Pattern | Key Required Attributes & BSON Types | Key Indexes |
|---|---|---|---|---|
| 1 | `resources` | 1:1 Embedded + Multikey Array | `resourceId` (string), `project` (string), `type` (`vm\|disk\|snapshot\|bucket\|lb`), `tags` (object), `ownerProfile` (embedded 1:1), `complianceTags` (string[]), `checkHistory` (object[]), `avgCpu7d` (number) | `uq_resource` (unique), `ix_res_proj_type_cpu`, `ix_res_compliance_tags` (multikey) |
| 2 | `cost_items` | 1:N Referenced | `date` (string), `month` (string), `resourceId` (FK string), `service` (string), `project` (string), `costUSD` (number >= 0) | `ix_project_date_res`, `ix_month_service` |
| 3 | `budgets` | Atomic + OCC Versioned | `project` (string), `monthlyBudget` (number >= 0), `availableReserve` (number >= 0), `allocatedTotal` (number), `alertThreshold` (number), `version` (int >= 1) | `uq_project` (unique) |
| 4 | `finops_policies` | Catalog Entity | `policyCode` (string), `title` (string), `stage` (`Inform\|Optimize\|Operate`), `targetSavingPct` (number) | `uq_policy_code` (unique) |
| 5 | `policy_assignments` | M:N Junction Table | `resourceId` (string), `policyCode` (string), `quarter` (string), `priority` (`High\|Medium\|Low`), `assignedBy` (string), `assignedAt` (ISO string) | `uq_res_policy_quarter` (unique compound), `ix_assign_policy` |
| 6 | `metric_buckets` | Bucket Pattern (cap=5) | `resourceId` (string), `day` (string), `bucketNo` (int >= 1), `readings` (array of `{time, cpuPct, costRate}`), `count` (int >= 0) | `uq_metric_bucket` (unique compound) |
| 7 | `project_stats` | Computed Pattern | `project` (string), `totalScans` (int), `scoreSum` (number), `avgScore` (number) | `uq_stats_project` (unique) |
| 8 | `dashboard_views` | Subset Pattern | `project` (string), `latestScore` (number), `topFindings` (array), `updatedAt` (ISO string) | `uq_view_project` (unique) |
| 9 | `cloud_offers` | Live API + CRUD | `offerId` (string), `project` (string), `provider` (string), `skuName` (string), `monthlyUSD` (number >= 0), `discountPct` (number >= 0) | `uq_offer_id` (unique), `ix_offer_proj_prov_price` |
| 10 | `events` | Append-Only Hash Chain + Denormalized | `recordId` (string), `seq` (int >= 1), `type` (enum), `payload` (object), `actor` (string), `ts` (ISO regex), `bucket` (string), `prevHash` (64-hex), `entryHash` (64-hex), `v` (int) | `uq_record_seq` (unique), `ix_bucket_record_seq`, `ix_actor_ts`, `ix_type_ts` |
| 11 | `batches` | Merkle Tree Seal | `bucket` (string), `count` (int), `root` (64-hex), `leaves` (array), `prevBatchHash` (64-hex), `batchHash` (64-hex), `sealedAt` (ISO string) | `uq_bucket` (unique) |
| 12 | `receipts` | External Witness Receipt | `bucket` (string), `batchHash` (64-hex), `signature` (string), `receivedAt` (ISO string) | `uq_bucket` (unique) |
| 13 | `findings_current` | Materialized Cache | `recordId` (string), `project`, `rule`, `stage`, `severity` (`High\|Medium\|Low`), `sevRank` (1-3), `resource`, `status` (`OPEN\|FIXED`) | `uq_record` (unique), `ix_status_sev` |
| 14 | `alerts` | Change-Stream Audit Log | `ts` (ISO string), `severity` (`critical\|warning\|info`), `kind` (string), `detail` (object) | `ix_ts` (descending) |
| 15 | `users` | Auth & RBAC | `username` (string), `role` (`analyst\|reviewer\|admin`), `salt` (hex), `pwHash` (PBKDF2-SHA256) | `uq_username` (unique) |
| 16 | `quarantine` | Tamper Forensics | Stores isolated/corrupted `events` copies during incident recovery | `ix_record_seq` |
| 17 | `maintenance` | Operational Lock/State | Tracks planned recovery windows so monitor distinguishes authorized recovery from attacks | `_id` default |

---

### Q2: How is schema validation enforced in MongoDB since MongoDB is schema-less by default?
**Answer:** In `server/schema.js`, `initDb()` creates every collection with a **`$jsonSchema` validator** using `validationLevel: "strict"` and `validationAction: "error"`. Any invalid insert or update is rejected by MongoDB with **Error Code `121` (`Document failed validation`)**.

**Verify in `mongosh`:**
```javascript
// Inspect the JSON Schema validator on resources
db.getCollectionInfos({ name: "resources" })[0].options.validator

// Test validation failure (invalid type "supercomputer" is not in enum)
db.resources.insertOne({ resourceId: "bad-1", project: "demo-co", type: "supercomputer" })
// -> MongoServerError: Document failed validation (code 121)
```

---

### Q3: Show an exact sample document from `resources` and explain every nested structure.
**Answer:**
```json
{
  "resourceId": "web-prod-1",
  "project": "demo-co",
  "type": "vm",
  "size": "xlarge",
  "avgCpu7d": 14.2,
  "peakCpu7d": 38.5,
  "scheduleOff": false,
  "tags": { "owner": "platform-team", "env": "prod", "project": "web" },
  "ownerProfile": {
    "team": "platform-team",
    "email": "platform@demo-co.internal",
    "region": "us-east-1"
  },
  "complianceTags": ["soc2", "encrypted", "monitored"],
  "checkHistory": [
    { "rule": "FO-01", "passed": false, "scoreDelta": -8, "checkedAt": "2026-12-20" },
    { "rule": "FO-03", "passed": true, "scoreDelta": 0, "checkedAt": "2026-12-21" }
  ]
}
```
- **`ownerProfile` (1:1 Embedded):** Always read alongside the resource, small bounded size → embedded to avoid `$lookup` joins.
- **`complianceTags` (Array of strings):** Indexed with a **multikey index** (`ix_res_compliance_tags`) for fast `$in`/`$all`/`$size` queries.
- **`checkHistory` (Array of subdocuments):** Bounded check log queried with `$elemMatch` so multiple conditions match the *same* array element.

---

### Q4: Why did you use Referencing (1:N) for `cost_items` instead of embedding them inside `resources`?
**Answer:** Each resource generates 90+ daily cost rows (2,251+ total `cost_items`), which grow unbounded over months/years. Embedding unbounded arrays risks hitting MongoDB's **16 MB BSON document limit** and causes document relocation overhead. Referencing via `resourceId` keeps `resources` lightweight and lets `cost_items` scale cleanly with compound index `ix_project_date_res`.

---

### Q5: How is a Many-to-Many (M:N) relationship modeled in this database?
**Answer:** One cloud resource can be governed by many FinOps policies, and one policy applies to many resources. We model this with a **junction collection `policy_assignments`** linking `resources.resourceId` and `finops_policies.policyCode`, protected by a **unique compound index**:
```javascript
db.policy_assignments.createIndex(
  { resourceId: 1, policyCode: 1, quarter: 1 },
  { unique: true, name: "uq_res_policy_quarter" }
)
```
Trying to assign the same policy to the same resource in the same quarter twice triggers **MongoDB Error `E11000` (Duplicate Key Error)**, which the Express API maps to HTTP `409 Conflict`.

---

### Q6: Why do `events`, `batches`, `receipts`, and `findings_current` use `w: "majority"` and `readConcern: "majority"`?
**Answer:** In `server/db.js`, these four integrity-critical collections are opened with `{ writeConcern: { w: "majority" }, readConcern: { level: "majority" } }`. A write is only acknowledged after **2 of the 3 voting members** (`27117–27119`) persist it, guaranteeing zero rollback of audit records even if the Primary crashes immediately after acknowledgment.

---

## Section 3: Data Entry & CRUD Queries in `mongosh` (Viva Q7 – Q12)

### Q7: How do you insert a single document (`insertOne`) and multiple documents (`insertMany`)?
**Answer — Run in VS Code `mongosh`:**
```javascript
// 1. Insert one resource (Create)
db.resources.insertOne({
  resourceId: "viva-vm-01",
  project: "demo-co",
  type: "vm",
  size: "large",
  avgCpu7d: 18.5,
  peakCpu7d: 44.0,
  scheduleOff: true,
  tags: { owner: "finops-team", env: "staging", project: "billing" },
  ownerProfile: { team: "finops-team", email: "finops@demo-co.internal", region: "eu-west-1" },
  complianceTags: ["soc2", "monitored"],
  checkHistory: [{ rule: "FO-01", passed: true, scoreDelta: 0, checkedAt: "2026-12-22" }]
})

// 2. Insert multiple FinOps policies (Bulk Create)
db.finops_policies.insertMany([
  { policyCode: "POL-TAG-01", title: "Mandatory Cost-Center Tagging", stage: "Inform", targetSavingPct: 10 },
  { policyCode: "POL-IDLE-02", title: "Auto-Stop Idle Dev VMs", stage: "Optimize", targetSavingPct: 35 }
])
```

---

### Q8: How do you update only ONE nested field inside `ownerProfile` without overwriting sibling fields?
**Answer:** Use **dot notation** inside `$set`. If you pass `{ $set: { ownerProfile: { region: "ap-south-1" } } }`, MongoDB **erases** `team` and `email`! Dot notation updates only `region`:
```javascript
// CORRECT: Dot notation preserves team and email
db.resources.updateOne(
  { project: "demo-co", resourceId: "viva-vm-01" },
  { $set: { "ownerProfile.region": "ap-south-1", "tags.env": "prod" } }
)

// Verify sibling fields survived:
db.resources.findOne({ resourceId: "viva-vm-01" }, { _id: 0, resourceId: 1, ownerProfile: 1, tags: 1 })
```

---

### Q9: How do you modify arrays using `$push`, `$addToSet`, and `$pull`?
**Answer:**
```javascript
// $addToSet adds an element ONLY if not already present (no duplicates)
db.resources.updateOne(
  { resourceId: "viva-vm-01" },
  { $addToSet: { complianceTags: "iso27001" } }
)

// $push appends a new check result object to checkHistory
db.resources.updateOne(
  { resourceId: "viva-vm-01" },
  { $push: { checkHistory: { rule: "FO-05", passed: true, scoreDelta: 0, checkedAt: "2026-12-22" } } }
)

// $pull removes a specific tag from complianceTags
db.resources.updateOne(
  { resourceId: "viva-vm-01" },
  { $pull: { complianceTags: "iso27001" } }
)
```

---

### Q10: How does Safe Preview-Before-Delete work before running `deleteMany`?
**Answer:** Always run `find()` with the **exact same filter** first to verify which documents match, and only then execute `deleteMany()`:
```javascript
// Step 1: Preview snapshots older than 90 days
db.resources.find(
  { project: "demo-co", type: "snapshot", ageDays: { $gt: 90 } },
  { _id: 0, resourceId: 1, type: 1, ageDays: 1 }
)

// Step 2: Delete single test resource safely
db.resources.deleteOne({ project: "demo-co", resourceId: "viva-vm-01" })

// Step 3: Conditional bulk delete (only after previewing!)
// db.resources.deleteMany({ project: "demo-co", type: "snapshot", ageDays: { $gt: 90 } })
```

---

### Q11: How do you test Unique Index Duplicate Rejection (`E11000`) live?
**Answer:** Run the same `insertOne` on `policy_assignments` twice:
```javascript
db.policy_assignments.insertOne({
  resourceId: "web-prod-1", policyCode: "POL-01", quarter: "2026-Q4",
  priority: "High", assignedBy: "admin", assignedAt: new Date().toISOString()
})
// Run the exact same command a second time ->
// MongoServerError: E11000 duplicate key error collection: chainvault_finops.policy_assignments index: uq_res_policy_quarter
```

---

### Q12: How do you perform an `upsert` (update if exists, insert if missing)?
**Answer:** Pass `{ upsert: true }` as the third argument to `updateOne()`:
```javascript
db.cloud_offers.updateOne(
  { offerId: "azure-b2s-spot" },
  { $set: { project: "demo-co", provider: "Azure", skuName: "Standard_B2s Spot", monthlyUSD: 14.5, discountPct: 62 } },
  { upsert: true }
)
```

---

## Section 4: Advanced Queries, Array Operators & Aggregations (Viva Q13 – Q18)

### Q13: What is the difference between `$in`, `$all`, and `$size` on array fields?
**Answer:**
- **`$in` (OR):** Matches documents where `complianceTags` contains **at least one** of the listed values.
- **`$all` (AND):** Matches documents where `complianceTags` contains **every** listed value.
- **`$size` (Exact Length):** Matches documents where `complianceTags` has **exact** array length `N`.
```javascript
db.resources.find({ complianceTags: { $in: ["soc2", "hipaa"] } }, { _id: 0, resourceId: 1, complianceTags: 1 })
db.resources.find({ complianceTags: { $all: ["soc2", "monitored"] } }, { _id: 0, resourceId: 1, complianceTags: 1 })
db.resources.find({ complianceTags: { $size: 2 } }, { _id: 0, resourceId: 1, complianceTags: 1 })
```

---

### Q14: Why is `$elemMatch` required when querying arrays of objects (`checkHistory`)?
**Answer:** With plain dot notation (`"checkHistory.rule": "FO-01", "checkHistory.passed": false`), MongoDB matches if **element 0** has `rule: "FO-01"` and **element 1** has `passed: false` (false positive across different elements!). **`$elemMatch`** forces both predicates to hold on the **same single object**:
```javascript
// WRONG (can match across two different elements):
db.resources.find({ "checkHistory.rule": "FO-01", "checkHistory.passed": false })

// CORRECT ($elemMatch checks the SAME element):
db.resources.find(
  { checkHistory: { $elemMatch: { rule: "FO-01", passed: false } } },
  { _id: 0, resourceId: 1, checkHistory: 1 }
)
```

---

### Q15: How do `$exists`, `$type`, Projections, Multi-Field Sort, and Pagination work?
**Answer:**
```javascript
// $exists + $type + Inclusion Projection (_id: 0 is the only allowed exclusion in an inclusion projection)
db.resources.find(
  { project: "demo-co", avgCpu7d: { $exists: true, $type: "number", $lte: 20 } },
  { _id: 0, resourceId: 1, type: 1, avgCpu7d: 1, "ownerProfile.team": 1 }
).sort({ type: 1, avgCpu7d: -1 }).skip(0).limit(5)
```
> **Viva Rule:** In MongoDB projections, you **cannot mix** `1` (include) and `0` (exclude) in the same projection — the **sole exception** is `_id: 0`.

---

### Q16: Write an Aggregation Pipeline to calculate total and average monthly cloud spend per service.
**Answer:** Uses `$match` → `$group` → `$project` → `$sort`:
```javascript
db.cost_items.aggregate([
  { $match: { project: "demo-co" } },
  { $group: {
      _id: "$service",
      totalSpendUSD: { $sum: "$costUSD" },
      avgDailyUSD: { $avg: "$costUSD" },
      records: { $sum: 1 }
  }},
  { $project: {
      _id: 0,
      service: "$_id",
      totalSpendUSD: { $round: ["$totalSpendUSD", 2] },
      avgDailyUSD: { $round: ["$avgDailyUSD", 2] },
      records: 1
  }},
  { $sort: { totalSpendUSD: -1 } }
])
```

---

### Q17: Write a `$lookup` Aggregation Pipeline joining the M:N `policy_assignments` junction with `resources` and `finops_policies`.
**Answer:**
```javascript
db.policy_assignments.aggregate([
  { $lookup: { from: "resources", localField: "resourceId", foreignField: "resourceId", as: "resourceDoc" } },
  { $lookup: { from: "finops_policies", localField: "policyCode", foreignField: "policyCode", as: "policyDoc" } },
  { $unwind: "$resourceDoc" },
  { $unwind: "$policyDoc" },
  { $project: {
      _id: 0,
      quarter: 1,
      priority: 1,
      resourceId: 1,
      resourceType: "$resourceDoc.type",
      policyCode: 1,
      policyTitle: "$policyDoc.title",
      stage: "$policyDoc.stage"
  }},
  { $sort: { quarter: -1, resourceId: 1 } }
])
```

---

### Q18: How do you compute multiple summary views in a single query using `$facet`?
**Answer:** `$facet` runs parallel sub-pipelines on the same input stream:
```javascript
db.findings_current.aggregate([
  { $match: { status: "OPEN" } },
  { $facet: {
      bySeverity: [{ $group: { _id: "$severity", count: { $sum: 1 }, savings: { $sum: "$monthlySaving" } } }],
      byStage:    [{ $group: { _id: "$stage", count: { $sum: 1 } } }],
      top3Savings:[{ $sort: { monthlySaving: -1 } }, { $limit: 3 }, { $project: { _id: 0, resource: 1, rule: 1, monthlySaving: 1 } }]
  }}
])
```

---

## Section 5: Schema Design Patterns & Indexing / `explain()` (Viva Q19 – Q24)

### Q19: Explain the Bucket Pattern implemented in `metric_buckets`.
**Answer:** Instead of inserting 1 document per CPU/cost reading (which explodes document & index count), `recordMetricReading()` groups up to **`MAX_BUCKET_SIZE = 5`** readings inside one bucket document (`readings[]` + `count`). When `count === 5`, it rolls over to `bucketNo + 1`:
```javascript
// Append to existing bucket (< 5 readings)
db.metric_buckets.updateOne(
  { resourceId: "web-prod-1", day: "2026-12-22", bucketNo: 1 },
  { $push: { readings: { time: "09:40", cpuPct: 42.5, costRate: 0.17 } }, $inc: { count: 1 } }
)
```

---

### Q20: Explain the Computed Pattern (`project_stats`) and Subset Pattern (`dashboard_views`).
**Answer:**
- **Computed Pattern (`project_stats`):** Pre-computes `totalScans`, `scoreSum`, and `avgScore` on every scan using an aggregation-pipeline update so dashboard reads are `O(1)` instead of re-aggregating all historical scans:
  ```javascript
  db.project_stats.updateOne(
    { project: "demo-co" },
    [
      { $set: { totalScans: { $add: ["$totalScans", 1] }, scoreSum: { $add: ["$scoreSum", 82] } } },
      { $set: { avgScore: { $round: [{ $divide: ["$scoreSum", "$totalScans"] }, 1] } } }
    ]
  )
  ```
- **Subset Pattern (`dashboard_views`):** Stores only the hot subset (`latestScore` + top 5 open findings) in one small document so the homepage loads in a single `findOne()` without scanning the full `findings_current` collection.

---

### Q21: Where is Denormalization used, and why is it intentional?
**Answer:** Inside `events.payload`, we snapshot `ruleTitleSnapshot` and `resourceTypeSnapshot` at the exact time a finding is raised. Because `events` is an immutable compliance audit ledger, even if a rule title or resource size changes months later, the historical audit record remains historically accurate without needing joins.

---

### Q22: How do you prove an Index is being used (`IXSCAN` vs `COLLSCAN`) in `mongosh`?
**Answer:** Append `.explain("executionStats")` and inspect `winningPlan.stage`, `totalKeysExamined`, `totalDocsExamined`, and `nReturned`:
```javascript
// Uses compound index ix_res_proj_type_cpu -> IXSCAN!
db.resources.find({ project: "demo-co", type: "vm", avgCpu7d: { $lte: 20 } })
  .sort({ avgCpu7d: -1 })
  .explain("executionStats").executionStats

// Check all indexes on resources:
db.resources.getIndexes()
```
- **`IXSCAN`:** MongoDB walks the B-Tree index (`totalDocsExamined === nReturned`, sub-millisecond).
- **`COLLSCAN`:** MongoDB scans every document in the collection (slow on large datasets).

---

### Q23: What is the ESR Rule for Compound Indexes, and where is it used here?
**Answer:** **ESR = Equality → Sort → Range.** In `resources`, `ix_res_proj_type_cpu` is `{ project: 1, type: 1, avgCpu7d: -1 }`:
1. **E (Equality):** `project`, `type`
2. **S / R (Sort / Range):** `avgCpu7d: -1` (supports both range filter `$lte` and descending sort without an in-memory `SORT` stage).

---

### Q24: What is a Multikey Index?
**Answer:** When you index an array field (`db.resources.createIndex({ complianceTags: 1 })`), MongoDB automatically creates a **Multikey Index** — inserting one index key entry per element of the array so `{ complianceTags: { $in: ["soc2"] } }` runs as an `IXSCAN`.

---

## Section 6: Transactions, Atomicity & Concurrency Control (Viva Q25 – Q30)

### Q25: How does ChainVault prevent a negative budget balance under concurrent requests WITHOUT locks?
**Answer:** Using an **Atomic Single-Document Conditional Update (`$inc` + `$gte` guard)** in `allocateBudgetReserve()` (`server/finops/labPatterns.js`):
```javascript
// Single atomic operation: checks availableReserve >= 200 AND deducts in one indivisible step!
db.budgets.updateOne(
  { project: "demo-co", availableReserve: { $gte: 200 } },
  { $inc: { availableReserve: -200, allocatedTotal: 200 } }
)
```
- If two users simultaneously request `$200` when only `$250` remains, MongoDB's document-level write latch guarantees **only one succeeds (`matchedCount: 1`)** and the second gets **`matchedCount: 0`** (HTTP `409 Conflict` — never negative!).

---

### Q26: How does Optimistic Concurrency Control (OCC) work on `budgets`?
**Answer:** Every `budgets` document carries an integer `version` field. When User A and User B both read `version: 3`, the update includes `version: 3` in the filter and atomically increments `version` to `4`:
```javascript
// User A (reads version 3) succeeds -> matchedCount: 1, version becomes 4
db.budgets.updateOne(
  { project: "demo-co", version: 3 },
  { $set: { monthlyBudget: 1600 }, $inc: { version: 1 } }
)

// User B (still holds stale version 3) fails -> matchedCount: 0 -> HTTP 409 Conflict!
db.budgets.updateOne(
  { project: "demo-co", version: 3 },
  { $set: { monthlyBudget: 1800 }, $inc: { version: 1 } }
)
```
User B must re-read the document (now `version: 4`) and retry. No long-held pessimistic locks are needed!

---

### Q27: How do you run a Multi-Document ACID Transaction in `mongosh`?
**Answer:** Multi-document transactions require a **Replica Set** (`rs0` on `27117–27119`). Run this step-by-step in VS Code `mongosh` to atomically deduct budget reserve AND record an alert in one all-or-nothing transaction:
```javascript
const session = db.getMongo().startSession();
const sdb = session.getDatabase("chainvault_finops");

session.startTransaction({
  readConcern: { level: "snapshot" },
  writeConcern: { w: "majority" }
});

try {
  const r = sdb.budgets.updateOne(
    { project: "demo-co", availableReserve: { $gte: 100 } },
    { $inc: { availableReserve: -100, allocatedTotal: 100 } }
  );
  if (r.matchedCount === 0) throw new Error("Insufficient reserve — rolling back!");

  sdb.alerts.insertOne({
    ts: new Date().toISOString(),
    severity: "info",
    kind: "BUDGET_TX_COMMITTED",
    detail: { project: "demo-co", amount: 100 }
  });

  session.commitTransaction();
  print("Transaction COMMITTED atomically!");
} catch (err) {
  session.abortTransaction();
  print("Transaction ABORTED (rolled back): " + err.message);
} finally {
  session.endSession();
}
```

---

### Q28: How does the Node.js backend execute Multi-Document ACID Transactions?
**Answer:** In `server/db.js` (`Store.transaction(fn)`):
```javascript
async transaction(fn) {
  const session = this.client.startSession();
  let result;
  try {
    await session.withTransaction(async () => { result = await fn(session); },
      { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });
  } finally { await session.endSession(); }
  return result;
}
```
- `readConcern: "snapshot"` gives Repeatable-Read snapshot isolation across all collections in the transaction.
- `writeConcern: "majority"` guarantees committed transactions survive Primary failover.
- `withTransaction()` automatically retries transient network/election errors.

---

### Q29: What is the difference between Single-Document Atomicity and Multi-Document Transactions in MongoDB?
**Answer:**
- **Single-Document Atomicity:** Built-in, zero extra overhead, works even on standalone MongoDB (e.g., `$inc` + `$gte`, OCC `version`, Bucket `$push` + `$inc`). Prefer this whenever data fits cleanly in one document.
- **Multi-Document Transactions:** Required when multiple documents across one or more collections must succeed or roll back together (e.g., updating `budgets` + inserting into `events`/`alerts`, or recording a scan's `events` + `findings_current`). Requires a Replica Set (`rs0`) or Sharded Cluster.

---

### Q30: What happens if a transaction aborts halfway through?
**Answer:** MongoDB discards all uncommitted writes in the session's WiredTiger snapshot. Neither the budget deduction nor the alert document becomes visible to any other client (**Atomicity** and **Isolation** in ACID).

---

## Section 7: Replica Set, Failover, Read Preferences & CAP Theorem (Viva Q31 – Q36)

### Q31: Describe the 4-node Replica Set (`rs0`) architecture in ChainVault FinOps.
**Answer:**
| Port | Role | Priority | Votes | Hidden / Delay | Purpose |
|---|---|---|---|---|---|
| `27117` | **PRIMARY** | `2` | `1` | No | Handles all writes and default primary reads |
| `27118` | **SECONDARY** | `1` | `1` | No | Replicates oplog, votes in elections, serves secondary reads |
| `27119` | **SECONDARY** | `1` | `1` | No | Replicates oplog, votes in elections, provides failover quorum (2 of 3) |
| `27120` | **Hidden Delayed SECONDARY** | `0` | `0` | `hidden: true`, `secondaryDelaySecs: 120` | **"Time Machine"** for Point-in-Time Recovery after accidental/malicious deletes; non-voting so it never slows `w: majority` |

---

### Q32: How do you demonstrate Live Primary Failover in VS Code Terminal?
**Answer:**
```powershell
# Terminal 2 — check current Primary
node scripts/replset.js status

# Force current Primary to step down for 60 seconds (triggers Raft-like election)
node scripts/replset.js stepdown --seconds 60

# Verify a Secondary (27118 or 27119) was automatically elected PRIMARY!
node scripts/replset.js status
```
Or directly inside `mongosh`:
```javascript
rs.stepDown(60)
rs.status().members.map(m => ({ name: m.name, state: m.stateStr }))
```

---

### Q33: How do Read Preferences work (`primary` vs `secondaryPreferred`)?
**Answer:**
```javascript
// Strongly consistent read from Primary (default)
db.budgets.find({ project: "demo-co" }).readPref("primary")

// Offload analytics reads to a Secondary (accepts tiny oplog lag)
db.cost_items.find({ project: "demo-co" }).readPref("secondaryPreferred").limit(5)
```

---

### Q34: How does the CAP Theorem apply to ChainVault FinOps?
**Answer:** During a network partition (`P`), a distributed system chooses between Consistency (`C`) and Availability (`A`):
- **Ledger & Budgets = CP (Consistent + Partition-Tolerant):** Uses `writeConcern: "majority"` + `readConcern: "majority"`. If a minority partition loses quorum (< 2 of 3 voting nodes), writes block rather than risking split-brain or stale/divergent financial data.
- **Analytics & Dashboards = AP-leaning:** Using `readPref("secondaryPreferred")` allows reads to keep serving from Secondaries during high load or transient Primary elections, trading milliseconds of eventual consistency for read scalability.

---

### Q35: Why does a Replica Set need an ODD number of voting members (3 instead of 2)?
**Answer:** Majority quorum is `floor(N/2) + 1`. With 2 voters, majority is 2 — losing 1 node stops all elections and writes (0 fault tolerance). With **3 voting members** (`27117–27119`), majority is 2, so the cluster survives **1 full node failure** with automatic election. Node 4 (`27120`) has `votes: 0` specifically to keep the voting count odd (3).

---

### Q36: What is the Oplog (`local.oplog.rs`)?
**Answer:** The **Operations Log** is a capped collection in the `local` database on every replica set member that records every idempotent write operation. Secondaries continuously tail the Primary's oplog to stay synchronized, and **Change Streams (`watch()`)** are powered directly by the oplog!

---

## Section 8: Tamper Detection, Change Streams & Backend Server (Viva Q37 – Q42)

### Q37: How does the Change-Stream Tamper Monitor detect unauthorized `mongosh` edits in real time?
**Answer:** `server/integrity/monitor.js` opens a MongoDB Change Stream on `events`, `batches`, and `receipts`:
```javascript
// Equivalent mongosh watch command:
const cs = db.events.watch([{ $match: { operationType: { $in: ["update", "replace", "delete", "drop"] } } }]);
```
Because the ledger is **strictly append-only (`insert` only)**, any `update`, `replace`, `delete`, or `drop` (even by a rogue DBA in `mongosh` or Compass) immediately fires a `critical` alert in `alerts`!

---

### Q38: How do SHA-256 Hash Chains + Merkle Tree Batches prove tamper-evidence?
**Answer:**
1. **Layer 1 (Hash Chain in `events`):** Every event computes `entryHash = SHA256(canonical(recordId, seq, type, payload, actor, ts, prevHash))`. Modifying even 1 character breaks `entryHash` and `prevHash` of every subsequent event.
2. **Layer 2 (Merkle Tree in `batches`):** Every minute, `sealer.js` hashes all `entryHash` leaves in a time bucket into a Merkle `root` and chains `prevBatchHash → batchHash`.
3. **Layer 3 (External Witness in `receipts`):** The `batchHash` is signed by an external witness process so even wiping the entire `events` + `batches` collections cannot forge the witness receipt.

---

### Q39: How do you demo an unauthorized tamper attack and Point-in-Time Recovery in VS Code?
**Answer:**
```powershell
# 1. Run automated tamper attack (modifies an event directly in MongoDB)
node scripts/attack.js --kind modify

# 2. Verify — detects BAD_HASH / BROKEN_LINK + Monitor raises CRITICAL alert!
node scripts/verify.js

# 3. Recover clean copy from the 120s hidden delayed node (port 27120)!
node scripts/recover.js

# 4. Re-verify — 100% clean again!
node scripts/verify.js
```

---

### Q40: How is the Node.js + Express backend server structured?
**Answer:**
- `server/app.js` — Express HTTP server on port `5000`, serves static React/HTML UI from `server/public/`, mounts `/api/*` routes.
- `server/config.js` — Centralizes `mongoUri` (`27117–27119`), `delayedUri` (`27120`), `dbName` (`chainvault_finops`), `port` (`5000`).
- `server/db.js` — Connects `MongoClient`, wraps all 17 collections in `Store` with majority concerns and `Store.transaction()`.
- `server/api.js` — REST endpoints for Auth (`/api/login`), CRUD (`/api/lab/resources`, `/api/lab/policies`, `/api/offers`), Concurrency (`/api/lab/budget/allocate`, `/api/lab/budget/occ`), Cluster (`/api/lab/cluster`), Integrity (`/api/verify`, `/api/alerts`), and Live Free APIs (`/api/live/feeds`).
- `server/auth.js` — PBKDF2-SHA256 (200,000 iterations) password hashing + HMAC-signed session tokens + RBAC (`analyst`, `reviewer`, `admin`).

---

### Q41: How does the Live Free-API FinOps Dashboard integrate with MongoDB?
**Answer:** `server/finops/liveFeeds.js` fetches live cloud VM pricing from **Azure Retail Prices API**, real-time currency exchange rates (`USD/PKR/EUR/GBP/AED`) from **Open Exchange Rates API**, and **GitHub Releases API**, then lets users **Save Offer to MongoDB (`cloud_offers`)** with full dynamic Create / Read / Update / Delete directly in the UI.

---

### Q42: How do you run the full automated test suite to verify every DB concept?
**Answer:**
```powershell
npm test
```
Runs all **50 automated unit & integration tests** covering hash chains, Merkle sealing, tamper detection, recovery, schema validators, CRUD, `$elemMatch`, M:N `E11000`, Bucket/Computed/Subset patterns, atomic `$inc + $gte`, OCC `409`, and live offer CRUD.

---

## Section 9: 5-Minute Live Viva Demo Checklist (VS Code Terminal)

Execute these 8 commands in order during your viva presentation:

1. **Start Stack (Terminal 1):** `npm run dev` → Open `http://127.0.0.1:5000` (`admin` / `admin123`).
2. **Open Compass:** Connect to `mongodb://localhost:27117,localhost:27118,localhost:27119/?replicaSet=rs0` → show `chainvault_finops` (17 collections).
3. **Open `mongosh` (Terminal 2):** `mongosh "mongodb://localhost:27117,localhost:27118,localhost:27119/?replicaSet=rs0"` → `use chainvault_finops`.
4. **Show Schema & Query:** Run `db.resources.find({ checkHistory: { $elemMatch: { rule: "FO-01", passed: false } } }, { _id: 0, resourceId: 1, avgCpu7d: 1 }).explain("executionStats")`.
5. **Show Aggregation:** Run the `cost_items` `$group` spend pipeline (Q16) or M:N `$lookup` (Q17).
6. **Show Concurrency & ACID Transaction:** Run the atomic `$inc + $gte` guard (Q25), OCC `version` conflict (Q26), and `startTransaction()` block (Q27).
7. **Show Replica Set Failover:** Run `node scripts/replset.js stepdown --seconds 60` and `node scripts/replset.js status`.
8. **Show Tamper Detection & Recovery:** Run `node scripts/attack.js --kind modify` → `node scripts/verify.js` → `node scripts/recover.js`.
