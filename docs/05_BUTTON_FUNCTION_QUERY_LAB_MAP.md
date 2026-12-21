# 05. Master Button -> API -> Function -> MongoDB Query -> CSC316 Lab Mapping

> **How to use this guide during your Viva:**  
> Whenever the instructor points to **any screen, button, filter, chart, or table** and asks:  
> *"What MongoDB query runs behind this? What CRUD / aggregation / concurrency concept is used? Which lab did we learn this in?"*  
> Look up that exact UI control below to get the **API route**, **code file & function**, **exact `mongosh` query**, **index used**, **deep explanation**, and **CSC316 Lab mapping**.

---

## 1. Quick Master Matrix: UI Screen / Button -> CSC316 ADB Lab

| UI Page & Control | HTTP Route | JS Function | Exact MongoDB Operation(s) | CSC316 Lab(s) |
|---|---|---|---|---|
| **Login** (`Sign in`) | `POST /api/login` | `dispatch()` in `server/api.js` | `db.users.findOne({ username })` | Lab 1 (Read exact match), Lab 4 (`uq_username`) |
| **Dashboard** (page load) | `GET /api/dashboard` | `routes['GET /api/dashboard']` | `events.findOne`/`find().sort().limit(8)`, `findings_current.find().sort().limit(6)`, `project_stats.findOne`, `dashboard_views.findOne`, `analytics.budgetStatus` + `tagCoverage` | Lab 1, Lab 3 (`sort` + `limit`), Lab 5 (Computed + Subset), Aggregation |
| **Dashboard -> `1 · Load demo data`** | `POST /api/action/load` | `datagen.generate()` | `deleteMany({ project })`, `insertMany()` (resources, cost_items, policies, assignments, metric_buckets), `insertOne()` (budgets, project_stats) | Lab 1 (`insertOne`, `insertMany`, `deleteMany`), Lab 4 & 5 seeding |
| **Dashboard -> `2 · Run scan`** | `POST /api/action/scan` | `scanner.runScan()` | **Multi-doc ACID Transaction**: `events.insertOne`, `findings_current.replaceOne`/`updateOne`, `project_stats.updateOne([...pipeline...])`, `dashboard_views.replaceOne` | Lab 5 (Denormalization, Computed pipeline, Subset), Lab 10 (ACID Snapshot Transaction), Lab 11 (`w: majority`) |
| **Dashboard -> `3 · Apply quick fixes`** | `POST /api/action/fix1` | `datagen.applyFixes(..., 1)` | `resources.updateOne({ resourceId }, { $set: { 'tags.project': 'analytics' } })`, `budgets.updateOne`, `resources.deleteOne` | Lab 1 (`updateOne`, `deleteOne`), Lab 4 (dot-notation `$set`) |
| **Dashboard -> `Apply all fixes`** | `POST /api/action/fix2` | `datagen.applyFixes(..., 2)` | `resources.updateOne`, `resources.deleteOne`, `resources.updateMany({ 'tags.env': 'dev', type: 'vm' }, { $set: { scheduleOff: true } })` | Lab 1 (`updateMany`, `deleteOne`), Lab 3 (nested filter `'tags.env'`) |
| **Findings** (stage/status chips) | `GET /api/findings` | `routes['GET /api/findings']` | `findings_current.find({ stage, status })`, `findings_current.countDocuments({ stage, status: 'OPEN' })` | Lab 1 (`find`, `countDocuments`), Index `ix_status_sev` |
| **Costs** (all 4 charts/tables) | `GET /api/costs` | `analytics.js` | `$match` -> `$group` -> `$sort` (daily & monthly), **`$lookup` + `$unwind`** (cost by `project` tag), `findings_current.find({ status: 'OPEN', monthlySaving: { $gt: 0 } }).sort({ monthlySaving: -1 })` | Lab 1 (`$gt`), Lab 3 (`sort`), Aggregation (`$group`, `$lookup`) |
| **Resources & Labs -> Query Builder (`Run Query` / 1-Click Presets)** | `GET /api/resources` | `labPatterns.searchResources()` | `resources.find(filter, projection).sort(sort).limit(limit)` + `countDocuments(filter)` using dot notation, `$in`, `$all`, `$size`, **`$elemMatch`**, `$exists`, `$type` | **Lab 3 (ALL operators)** + Lab 4 (`ownerProfile.region`) |
| **Resources & Labs -> `+ Add Resource` / Inline `Edit` / `Delete`** | `POST / PATCH / DELETE /api/resources` | `createResource()`, `updateResourceFull()`, `deleteResource()` | `resources.insertOne`, `resources.updateOne({ resourceId }, { $set: { 'tags.env': ..., 'ownerProfile.region': ..., avgCpu7d: ... } })`, `resources.deleteOne` | **Lab 1 (Full CRUD)** + **Lab 4 (dot-notation `$set`)** |
| **Resources & Labs -> Lab 4 (`Policies CRUD` + `Assign` / `Unassign`)** | `POST / PATCH / DELETE /api/policies` + `assign` / `unassign` | `createPolicy()`, `updatePolicy()`, `deletePolicy()`, `assignPolicy()`, `unassignPolicy()` | `finops_policies` CRUD + cascade `policy_assignments.deleteMany({ policyCode })`, M:N `insertOne` (`E11000` -> `409`), `deleteOne` | **Lab 1 & Lab 4 (Full M:N CRUD + Unique Compound Index)** |
| **Cloud Offers -> `⟳ Sync Live Free APIs` / `+ Add` / `Apply` / `Edit` / `Delete`** | `POST /api/offers/sync`, `GET/POST/PATCH/DELETE /api/offers` | `liveFeeds.syncLiveOffers()`, `listOffers()`, `createOffer()`, `updateOffer()`, `deleteOffer()` | Fetches Azure Retail Prices + Open Exchange Rates FX + GitHub Releases -> `cloud_offers.replaceOne({ offerId }, doc, { upsert: true })`, `insertOne`, `updateOne ($set)`, `deleteOne` | **Live Free APIs + Full MongoDB CRUD + Unique `uq_offer_id`** |
| **Resources & Labs -> Lab 10 (`Allocate` / `+ Top Up $200` / `OCC Update`)** | `POST /api/budgets/allocate`, `topup`, `PATCH /api/budgets` | `allocateBudgetReserve()`, `topUpBudgetReserve()`, `updateBudgetOCC()` | Conditional `$gte` + `$inc`, atomic `+$inc` top-up, and OCC `{ version: expectedVersion }` + `$inc: { version: 1 }` (`409` on stale write) | **Lab 10 (Atomic `$inc`, `$gte` Guard & OCC)** |
| **Resources & Labs -> `1 · Preview (find)`** | `POST /api/resources/cleanup/preview` | `labPatterns.previewCleanup()` | `resources.find({ project, type: 'snapshot', ageDays: { $gt: 90 } }, projection)` | **Lab 1 (Preview-before-delete)** + `$gt` / `$lt` |
| **Resources & Labs -> `2 · Execute (deleteMany)`** | `POST /api/resources/cleanup/execute` | `labPatterns.executeCleanup()` | `resources.deleteMany({ project, type: 'snapshot', ageDays: { $gt: 90 } })` + `countDocuments({ project })` | **Lab 1 (`deleteMany` + verify count)** |
| **Resources & Labs -> Lab 4 (`Assign Policy`)** | `POST /api/policies/assign` | `labPatterns.assignPolicy()` | `policy_assignments.insertOne({ resourceId, policyCode, quarter, ... })` (unique index `uq_res_policy_quarter` throws `E11000` -> `409`) | **Lab 4 (M:N Junction + Unique Compound Index)** |
| **API `PATCH /api/resources/:id/profile`** | `PATCH /api/resources/:id/profile` | `labPatterns.updateOwnerProfile()` | `resources.updateOne({ project, resourceId }, { $set: { 'ownerProfile.region': ... } })` | **Lab 4 (1:1 Embedded Dot-Notation Update)** |
| **Resources & Labs -> Lab 5 (`Append Telemetry Reading`)** | `POST /api/metrics` | `labPatterns.recordMetricReading()` | `metric_buckets.updateOne({ resourceId, day, bucketNo }, { $push: { readings: {...} }, $inc: { count: 1 } })` or `insertOne` rollover to `bucketNo + 1` | **Lab 5 (Bucket Pattern + `$push` + `$inc`)** |
| **Resources & Labs -> Lab 10 (`Allocate Reserve`)** | `POST /api/budgets/allocate` | `labPatterns.allocateBudgetReserve()` | `budgets.updateOne({ project, availableReserve: { $gte: amount } }, { $inc: { availableReserve: -amount, allocatedTotal: amount } })` | **Lab 10 (Atomic `$inc` + Conditional `$gte` Guard)** |
| **Resources & Labs -> Lab 10 (`Update with OCC`)** | `PATCH /api/budgets` | `labPatterns.updateBudgetOCC()` | `budgets.updateOne({ project, version: expectedVersion }, { $set: {...}, $inc: { version: 1 } })` (`matchedCount: 0` -> `409 Conflict`) | **Lab 10 (Optimistic Concurrency Control — OCC)** |
| **Resources & Labs -> Lab 11 (`readPref` dropdown)** | `GET /api/cluster` | `labPatterns.clusterInfo()` | `admin.command({ replSetGetStatus: 1 })`, `budgets.find({ project }).readPref('primary' \| 'secondaryPreferred')` | **Lab 11 (Replica Set, ReadPref, Eventual Consistency, CAP)** |
| **Integrity -> `Seal now` / `Verify now` / `Prove`** | `POST /api/action/seal`, `verify`, `GET /api/prove` | `sealer.js`, `verifier.js` | `events.find({ bucket }).sort({ recordId: 1, seq: 1 })`, `batches.insertOne`, `receipts.insertOne` | Lab 3 (`sort`), Lab 4 (`uq_bucket`), Lab 11 (`w: majority`) |
| **Integrity -> `Restore verified copies`** | `POST /api/action/recover` | `recovery.recover()` | `quarantine.insertOne`, `events.deleteOne` + `insertOne`, `rebuildFindingsCurrent()` | Lab 11 (Delayed Hidden Replica `:27020` Recovery) |
| **Alerts -> `Acknowledge alerts`** | `POST /api/action/ack` | `doAction('ack')` | `alerts.updateMany({ ack: false }, { $set: { ack: true } })` | Lab 1 (`updateMany` + `$set`), Change Streams |
| **Finding History -> `Show`** | `GET /api/history?record=...` | `ledger.history()` | `events.find({ recordId }).sort({ seq: 1 })` | Lab 3 (`sort`), Index `uq_record_seq` |

---

## 2. Deep-Dive Breakdown by CSC316 Lab (Queries + Exact Why)

### LAB 1: CRUD Basics, Filters, Update, Delete & Preview-Before-Delete

**Where in code:** `server/finops/labPatterns.js` (`createResource`, `deleteResource`, `previewCleanup`, `executeCleanup`), `server/finops/datagen.js` (`generate`, `applyFixes`), `server/api.js` (`ack`).

**Exact MongoDB Queries Executed:**
```js
// Create single resource (unique index uq_resource blocks duplicates with E11000 -> HTTP 409)
db.resources.insertOne({
  resourceId: "vm-viva-1", project: "demo-co", type: "vm",
  tags: { owner: "qa-team", env: "dev", project: "web" },
  ownerProfile: { team: "qa-team", email: "qa@demo-co.internal", region: "us-east-1" },
  complianceTags: ["encrypted", "monitored"],
  avgCpu7d: 12, peakCpu7d: 30, scheduleOff: false
})

// Safe Preview-Before-Delete (Lab 1 Task 10 rule: ALWAYS run find() with the exact same filter first!)
db.resources.find(
  { project: "demo-co", type: "snapshot", ageDays: { $gt: 90 } },
  { _id: 0, resourceId: 1, type: 1, ageDays: 1, avgCpu7d: 1, attachedTo: 1 }
)
// -> Returns 3 old snapshots: snap-db-2026-05 (160d), snap-db-2026-06 (130d), snap-web-2026-07 (100d)

// Execute bulk delete with identical filter, then verify remaining count
db.resources.deleteMany({ project: "demo-co", type: "snapshot", ageDays: { $gt: 90 } })
// -> { acknowledged: true, deletedCount: 3 }
db.resources.countDocuments({ project: "demo-co" })
```
**Why it matters in Viva:**  
- `deleteMany({})` wipes an entire collection and cannot be undone, so the UI enforces a two-button flow (**1 · Preview (`find`)** -> **2 · Execute (`deleteMany`)**).
- Field types matter: `ageDays: { $gt: 90 }` matches BSON numbers, never `"90"` (string).

---

### LAB 3: Nested Fields, Arrays (`$in`, `$all`, `$size`), `$elemMatch`, Projection, Sort, Limit, `$exists`, `$type`

**Where in code:** `server/finops/labPatterns.js` -> `searchResources(store, project, q)` triggered by **`GET /api/resources`** and the **Resources & Labs -> Query Builder** UI.

**Exact MongoDB Queries Executed:**
```js
// 1. Nested dot notation + Array $all (AND) + Projection (_id:0) + Multi-field Sort + Limit
db.resources.find(
  { project: "demo-co", "tags.env": "prod", complianceTags: { $all: ["encrypted", "backup"] } },
  { _id: 0, resourceId: 1, type: 1, avgCpu7d: 1, "tags.env": 1, "ownerProfile.region": 1, complianceTags: 1 }
).sort({ avgCpu7d: -1, resourceId: 1 }).limit(3)
// Uses compound index ix_res_proj_type_cpu / multikey index ix_res_compliance_tags

// 2. Array $in (OR) vs $all (AND) vs $size (exact array length)
db.resources.find({ project: "demo-co", complianceTags: { $in: ["encrypted", "unverified"] } }) // OR (more results)
db.resources.find({ project: "demo-co", complianceTags: { $all: ["encrypted", "backup"] } })    // AND (subset of $in)
db.resources.find({ project: "demo-co", complianceTags: { $size: 3 } })                         // EXACTLY 3 tags

// 3. Array of Objects: $elemMatch vs Dot-Notation Pitfall (Lab 3 Tasks 7-8 & Q3!)
// vm-dev-02 has checkHistory: [ { rule: "FO-01", passed: true }, { rule: "FO-04", passed: false } ]
// CORRECT ($elemMatch): forces BOTH rule="FO-04" AND passed=true on the SAME array element -> 10 matches (excludes vm-dev-02)
db.resources.find({ project: "demo-co", checkHistory: { $elemMatch: { rule: "FO-04", passed: true } } })
// PITFALL (dot notation): checks each condition across ANY element -> 11 matches (FALSELY includes vm-dev-02!)
db.resources.find({ project: "demo-co", "checkHistory.rule": "FO-04", "checkHistory.passed": true })

// 4. $exists and $type (Lab 3 Tasks 14-15)
db.resources.find({ project: "demo-co", ageDays: { $exists: true } })      // only snapshots (4 docs)
db.resources.find({ project: "demo-co", avgCpu7d: { $type: "number" } })   // only VMs with numeric CPU (12 docs)
```
**Key Viva Points:**
- **Projection rule:** Never mix `1` and `0` in one projection — the **only** exception is `_id: 0`.
- **Sort + Limit:** MongoDB always sorts first, then slices the top `N` (used in Dashboard top-6 findings, last-8 scans, and Resource Explorer).

---

### LAB 4: Data Modeling (Embed vs Reference vs M:N Junction) & Unique Compound Index (`E11000`)

**Where in code:** `server/schema.js`, `server/finops/datagen.js`, `server/finops/labPatterns.js` (`updateOwnerProfile`, `listPolicies`, `assignPolicy`).

**1. Embed vs Reference vs Junction Decisions:**
- **1:1 Embed (`resources.ownerProfile`):** Small, bounded (`{ team, email, region }`), always read with the resource.
  ```js
  // CORRECT (dot notation): updates ONLY region; team & email remain intact!
  db.resources.updateOne({ project: "demo-co", resourceId: "web-prod-1" }, { $set: { "ownerProfile.region": "eu-central-1" } })
  // WRONG (would wipe team & email): { $set: { ownerProfile: { region: "eu-central-1" } } }
  ```
- **1:N Reference (`cost_items`, `events`):** Unbounded growth (thousands of daily cost rows & audit events). Embedding inside `resources` would hit MongoDB's **16 MB BSON document limit** and rewrite giant documents on every insert.
- **M:N Junction (`policy_assignments` bridging `resources` ↔ `finops_policies`):** One resource has many policies and one policy applies to many resources, plus we store link metadata (`quarter`, `priority`, `assignedBy`, `assignedAt`).

**2. Unique Compound Index (`E11000`):**
```js
// Created in server/schema.js
db.policy_assignments.createIndex(
  { resourceId: 1, policyCode: 1, quarter: 1 },
  { unique: true, name: "uq_res_policy_quarter" }
)
// Clicking "Assign Policy" twice in UI -> MongoServerError: E11000 duplicate key error -> HTTP 409 Conflict!
// Assigning the same (resourceId, policyCode) in a NEW quarter ("2027-Q1") succeeds.
```
*(Same pattern also protects the append-only ledger: `events` has unique compound index `uq_record_seq` on `{ recordId: 1, seq: 1 }`!)*

---

### LAB 5: Access-Pattern Schema Patterns (Denormalization, Bucket, Computed, Subset)

**Where in code:** `server/finops/scanner.js` and `server/finops/labPatterns.js` (`recordMetricReading`, `getPatternsSummary`).

```js
// 1. DENORMALIZATION (Historical Snapshot in events.payload)
// Stored at scan time in scanner.js so historical audit records stay accurate even if rule titles change later:
{ recordId: "demo-co/FO-07/snap-db-2026-06", payload: { rule: "FO-07", ruleTitleSnapshot: "Old snapshot", resourceTypeSnapshot: "snapshot", ... } }

// 2. BUCKET PATTERN (metric_buckets, MAX_BUCKET_SIZE = 5)
// Appends reading & increments count in ONE atomic update ($push + $inc):
db.metric_buckets.updateOne(
  { resourceId: "web-prod-1", day: "2026-12-19", bucketNo: 2 },
  { $push: { readings: { time: "15:00", cpuPct: 58, costRate: 0.17 } }, $inc: { count: 1 } }
)
// Once count === 5, next call rolls over to bucketNo: 3 via insertOne({ resourceId, day, bucketNo: 3, readings: [reading], count: 1 })

// 3. COMPUTED PATTERN (project_stats — Single Atomic Aggregation-Pipeline Update!)
// Runs inside scanner.js on every scan so avgScore NEVER goes stale between two separate writes:
db.project_stats.updateOne({ project: "demo-co" }, [
  { $set: { totalScans: { $add: ["$totalScans", 1] }, scoreSum: { $add: ["$scoreSum", score] } } },
  { $set: { avgScore: { $round: [{ $divide: ["$scoreSum", "$totalScans"] }, 1] }, latestScore: score, openFindingsCount: all.length } }
])

// 4. SUBSET PATTERN (dashboard_views — Fast 1-Read Top-5 View)
// Stores only the top 5 priority open findings while full history stays in findings_current & events:
db.dashboard_views.findOne({ project: "demo-co" }, { _id: 0, latestScore: 1, topFindings: 1 })
```

---

### LAB 10: Transactions, ACID vs BASE, Atomic `$inc`, Conditional `$gte` Guard & OCC (`version`)

**Where in code:** `server/db.js` (`transaction`), `server/finops/scanner.js` (`runScan`), `server/finops/labPatterns.js` (`allocateBudgetReserve`, `updateBudgetOCC`).

```js
// 1. Multi-Document ACID Transaction (scanner.js -> runScan)
// Wraps events + findings_current + project_stats + dashboard_views in ONE atomic snapshot transaction:
session.withTransaction(async () => { ... }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } })

// 2. Atomic $inc + Conditional $gte Guard (Lab 10 Tasks 2, 3, 5 — POST /api/budgets/allocate)
// Checks availableReserve >= amount AND deducts in ONE atomic single-document write (negative reserve is impossible!):
db.budgets.updateOne(
  { project: "demo-co", availableReserve: { $gte: 100 } },
  { $inc: { availableReserve: -100, allocatedTotal: 100 } }
)
// If availableReserve < 100 -> matchedCount: 0, modifiedCount: 0 -> HTTP 409 Conflict!

// 3. Optimistic Concurrency Control (OCC) with version field (Lab 10 Task 4 — PATCH /api/budgets)
// No locks held during read; conflict detected at write time by matching expectedVersion:
db.budgets.updateOne(
  { project: "demo-co", version: 1 },
  { $set: { monthlyBudget: 1500, alertThreshold: 0.8 }, $inc: { version: 1 } }
)
// Writer A succeeds (matchedCount: 1, version -> 2).
// Writer B still holding version: 1 gets matchedCount: 0 -> HTTP 409 OCC Conflict (must re-read v2 and retry).
```
**Consistency vs. Isolation (Lab 10 Task 5):**
- **Consistency** keeps data valid according to rules (enforced by `{ availableReserve: { $gte: amount } }` and `$jsonSchema` validators).
- **Isolation** stops concurrent writers from clobbering each other (enforced by OCC `version` check, single-document atomicity, and snapshot-isolated transactions).

---

### LAB 11: Replica Set, Oplog Replication, Read Preferences, Failover (`rs.stepDown`) & CAP Theorem

**Where in code:** `scripts/replset.js`, `server/db.js`, `server/finops/labPatterns.js` (`clusterInfo`).

```js
// 1. Inspect 4-node replica set topology (3 voting + 1 hidden 120s delayed non-voting)
db.adminCommand({ replSetGetStatus: 1 })

// 2. Compare Primary (Strong Consistency) vs Secondary (Eventual Consistency / Read Scaling)
db.budgets.find({ project: "demo-co" }).readPref("primary")
db.budgets.find({ project: "demo-co" }).readPref("secondaryPreferred")

// 3. Simulate Primary Failure & Automatic Election (majority = 2 of 3 voting nodes)
// CLI wrapper: node scripts/replset.js stepdown --seconds 60
db.adminCommand({ replSetStepDown: 60 })
```
**Why a Secondary can return stale data:** Primary writes to its **oplog** first; Secondaries pull and replay the oplog **asynchronously**. Reading a Secondary in that brief lag window shows eventual consistency.  
**CAP Theorem in ChainVault FinOps:** During a network partition, critical writes (`events`, `batches`, `receipts`, `budgets`) choose **CP** (`w: "majority"`, `readConcern: "majority"`) — rejecting writes without a majority rather than risking corrupted audit logs or negative budgets. Optional secondary reads (`readPref("secondaryPreferred")`) illustrate **AP-leaning** eventual consistency.

---

## 3. Aggregation Pipelines Used on the Costs Page (`server/finops/analytics.js`)

| Costs Page Widget | Function | Exact MongoDB Pipeline | Index Used |
|---|---|---|---|
| **Daily cost, last 30 days** | `dailyTotals()` | `[{ $match: { project } }, { $group: { _id: '$date', total: { $sum: '$costUSD' } } }, { $sort: { _id: 1 } }]` | `ix_project_date_res` |
| **Monthly cost by service** | `monthlyByService()` | `[{ $match: { project } }, { $group: { _id: { month: '$month', service: '$service' }, total: { $sum: '$costUSD' } } }]` | `ix_month_service` |
| **Who pays? Spend by `project` tag** | `costByProjectTag()` | `[{ $match: { project, date: { $gte: since } } }, { $group: { _id: '$resourceId', cost: { $sum: '$costUSD' } } }, { $lookup: { from: 'resources', localField: '_id', foreignField: 'resourceId', as: 'res' } }, { $unwind: '$res' }, { $group: { _id: '$res.tags.project', cost: { $sum: '$cost' }, resources: { $sum: 1 } } }, { $sort: { cost: -1 } }]` | `ix_project_date_res` + `uq_resource` |
| **Spend this month & forecast** | `budgetStatus()` | `[{ $match: { project, month } }, { $group: { _id: null, total: { $sum: '$costUSD' } } }]` | `ix_month_service` |
