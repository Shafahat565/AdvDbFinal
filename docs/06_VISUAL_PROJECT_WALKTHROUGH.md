# 06. Complete Visual Project Walkthrough — Step-by-Step Screenshots, Working, Services & DB Concepts

This section walks through **ChainVault FinOps** from start to finish using **14 real screenshots captured from the live running application**. Every step explains **what the screen shows**, **how to use it**, **which backend service/API powers it**, **how it is useful in production FinOps**, and **which CSC316 Advanced Database Systems concepts it demonstrates**.

---

## Step 1: Secure Enterprise Login & Role-Based Access Control (RBAC)

![ChainVault FinOps Enterprise Login Screen](screenshots/01_login.png)

- **What is shown:** The workspace login portal with HMAC-signed session authentication (`cv_session` HttpOnly cookie) and CSRF token issuance.
- **How to use:** Sign in as `admin / admin123` (full access including Backup & Surgical Recovery), `analyst / analyst123` (CRUD, scans, sealing, lab operations), or `reviewer / reviewer123` (read-only audit + verify).
- **Backend Service & Query:** `POST /api/login` (`server/api.js`) executes `db.users.findOne({ username })` backed by unique index `uq_username` and verifies passwords using **PBKDF2-SHA256 (200,000 iterations)** + constant-time comparison.
- **DB Concepts Demonstrated:** **Lab 1** (exact-match `findOne`), **Lab 4** (unique index), and **Database/Application Security** (RBAC + CSRF protection).

---

## Step 2: Initial FinOps Scan — Detecting Planted Cloud Waste (Score = 19)

![Dashboard after Load Demo Data and Initial FinOps Scan (Score 19)](screenshots/02_dashboard_initial_score19.png)

- **What is shown:** After clicking **1 · Load demo data** and **2 · Run scan**, the Dashboard reveals the company's baseline cloud health: **FinOps Health Score = 19/100**, **14 open findings** (`5 High · 6 Medium · 3 Low`), **\$291/month potential savings**, **86.3% tag coverage** (below the 90% goal), and a prioritized **"Fix these first"** table.
- **How it is useful:** Gives FinOps engineers and leadership an instant executive snapshot of where cloud money is leaking before any remediation begins.
- **Backend Service & Query:** `POST /api/action/load` (`datagen.js`) seeds 22 resources + 90 days of `cost_items`. `POST /api/action/scan` (`scanner.js`) evaluates all 8 FinOps rules and writes `events`, `findings_current`, `project_stats`, and `dashboard_views` inside **one ACID multi-document snapshot transaction** (`w: "majority"`).
- **DB Concepts Demonstrated:** **Lab 1** (`insertMany`, `deleteMany`), **Lab 3** (`sort` + `limit`), **Lab 5** (Denormalized `ruleTitleSnapshot`, Computed `project_stats` atomic pipeline, Subset `dashboard_views`), and **Lab 10/11** (ACID Snapshot Transaction + Majority Write Concern).

---

## Step 3: Applying Quick Fixes, Dark Mode & Live Currency Conversion (Score = 69)

![Dashboard after Quick Fixes in Dark Mode with Live PKR Currency](screenshots/03_dashboard_improved_dark_pkr.png)

- **What is shown:** Clicking **3 · Apply quick fixes** (tags `vm-analytics-1`, sets an 80% budget alert, terminates idle VMs & unattached disks) and re-running **2 · Run scan** lifts the health score from **19 -> 69** (shown on the 2-bar trend chart!). The top bar also demonstrates **☾ Dark Mode** and the **Live FX Currency Switcher (`PKR`)** converting every dollar KPI live via `open.er-api.com`.
- **How it is useful:** Proves measurable ROI immediately after remediation and lets global teams view cloud spend in their local currency (`USD`, `PKR`, `EUR`, `GBP`, `AED`).
- **Backend Service & Query:** `datagen.applyFixes(1)` runs dot-notation `updateOne({ resourceId: 'vm-analytics-1' }, { $set: { 'tags.project': 'analytics' } })` + `deleteOne` on wasted assets; `scanner.runScan()` appends `FINDING_FIXED` events to the hash-chained ledger.
- **DB Concepts Demonstrated:** **Lab 1** (`updateOne`, `deleteOne`), **Lab 4** (dot-notation `$set` preserving sibling tags), **Lab 5** (Computed `avgScore` atomically updated to `(19 + 69)/2 = 44`), and **Layer 1 Append-Only Ledger**.

---

## Step 4: Cloud Offers & Live Free Public APIs Dashboard (`#/offers`)

![Cloud Offers Dashboard synced with Free Public APIs and Full CRUD](screenshots/04_cloud_offers_live_apis.png)

- **What is shown:** The **Cloud Offers & Live Pricing Intelligence** view. Clicking **⟳ Sync Live Free APIs** pulls live pricing/FX/release data from free zero-key public APIs (**Microsoft Azure Retail Prices**, **Open Exchange Rates FX**, **GitHub Releases**) and persists them into MongoDB's `cloud_offers` collection. Users can filter, search, star/bookmark, **Apply Offer** (tracking projected monthly savings), **+ Add Custom Offer**, **Edit**, or **Delete** — with the live **MongoDB Query Box** showing every query executed.
- **How it is useful:** Bridges internal waste detection with real-world market pricing (e.g., matching an oversized VM finding `FO-05` to a 72%-off Spot or 41%-off Reserved Instance offer).
- **Backend Service & Query:** `server/finops/liveFeeds.js` (`POST /api/offers/sync`, `GET/POST/PATCH/DELETE /api/offers`) uses `replaceOne({ offerId }, doc, { upsert: true })`, `insertOne`, `updateOne ($set)`, and `deleteOne`.
- **DB Concepts Demonstrated:** **External API-to-MongoDB Upsert Caching**, **Full Dynamic CRUD**, **JSON-Schema Validation**, and **Unique Index (`uq_offer_id`)**.

---

## Step 5: Cost Analytics & MongoDB Aggregation Pipelines (`#/costs`)

![Costs View powered by MongoDB $match, $group, and $lookup Aggregations](screenshots/05_costs_aggregations.png)

- **What is shown:** Multi-month stacked spend by cloud service (`compute`, `storage`, `network`) against the monthly budget line, the **"Who pays? Spend by `project` tag"** showback table, the 30-day daily cost chart highlighting the planted network spike (`FO-03`), and the prioritized waste savings table.
- **How it is useful:** Answers the #1 FinOps finance question: *"Which team owns this spend, and how much is untagged?"*
- **Backend Service & Query:** `server/finops/analytics.js` executes 4 aggregation pipelines (`$match -> $group -> $sort`, and `$match -> $group -> $lookup(resources) -> $unwind -> $group($res.tags.project) -> $sort`).
- **DB Concepts Demonstrated:** **MongoDB Aggregation Framework (`$match`, `$group`, `$sum`, `$lookup`, `$unwind`, `$sort`)** backed by compound indexes `ix_project_date_res` and `ix_month_service`.

---

## Step 6: Rule Findings Explorer & CSV Export (`#/findings`)

![Findings View with Stage/Status Chips and CSV Export](screenshots/06_findings_rules.png)

- **What is shown:** The `findings_current` materialized cache filtered by FinOps stage (`Inform`, `Optimize`, `Operate`) and status (`OPEN` vs `Open + fixed`), with one-click **⬇ Export CSV** and clickable rule links to each finding's cryptographic hash chain.
- **Backend Service & Query:** `GET /api/findings` runs `db.findings_current.find({ stage, status })` and `countDocuments({ stage, status: 'OPEN' })` using index `ix_status_sev`.
- **DB Concepts Demonstrated:** **Lab 1** (`find`, `countDocuments`), **Compound Indexing**, and **Materialized View / Cache Rebuilding** from an event-sourced ledger.

---

## Step 7: DB Query Studio — Nested, Array, `$elemMatch` vs Dot-Notation Pitfall & Inline CRUD

![DB Query Studio demonstrating Dot-Notation Pitfall vs $elemMatch and Inline CRUD](screenshots/07_labs_query_builder_elemMatch.png)

- **What is shown:** The **DB Query & Architecture Studio** with **7 one-click MongoDB Query Operator Presets**, dropdown filters, **+ Add Resource (`insertOne`)**, inline **Edit / Delete** on every row, **Safe Bulk Cleanup (`Preview find()` -> `Execute deleteMany()`)**, and the dark **MongoDB Query Box** (with **Copy `mongosh`**). Here, clicking **⚠ Dot-Notation Pitfall (FO-04)** proves how dot notation falsely matches `vm-dev-02` (because `FO-01` passed while `FO-04` failed!), whereas **`$elemMatch`** enforces both conditions on the **same** array element.
- **DB Concepts Demonstrated:** **Full CRUD & Safe Preview-Before-Delete**, **Nested Dot Notation, `$in`, `$all`, `$size`, `$elemMatch`, `$exists`, `$type`, Projection (`_id: 0`), Multi-Field `sort` & `limit`**, and **Dot-Notation Partial `$set` Updates**.

---

## Step 8: Data Modeling — Policies CRUD & M:N Unique Compound Index (`E11000`)

![Policies CRUD and M:N Policy Assignments blocking duplicate with E11000](screenshots/08_labs_modeling_e11000.png)

- **What is shown:** Full CRUD over the master `finops_policies` catalog (Create, Edit, Delete with referential cleanup) alongside the **M:N junction collection** (`policy_assignments`). Clicking **Assign Policy** for an existing `(web-prod-1, POL-TAG, 2026-Q4)` pair triggers MongoDB's **`E11000 duplicate key error`** on unique compound index `uq_res_policy_quarter`, displayed as a clear red HTTP `409 Conflict` banner!
- **DB Concepts Demonstrated:** **M:N Junction Collection**, **Relationship Metadata**, **1:1 Embedded vs 1:N Referenced Modeling**, and **Unique Compound Index Enforcement (`E11000`)**.

---

## Step 9: Schema Design Patterns — Computed, Subset & Bucket Rollover

![Computed project_stats, Subset dashboard_views, and Bucket metric_buckets](screenshots/09_labs_schema_patterns.png)

- **What is shown:** Live JSON inspection of `project_stats` (**Computed Pattern**: `totalScans: 2`, `scoreSum: 88`, `avgScore: 44` updated in one atomic aggregation-pipeline write), `dashboard_views` (**Subset Pattern**: top 5 open findings for single-read dashboard loads), and `metric_buckets` (**Bucket Pattern**: clicking **Append Telemetry Reading** executes `$push` + `$inc: { count: 1 }` and automatically rolls over to `bucketNo: 3` when capacity reaches 5!).
- **DB Concepts Demonstrated:** **Denormalization Snapshots**, **Bucket Pattern**, **Computed Atomic Pipeline Update**, and **Subset Pattern**.

---

## Step 10: Concurrency Control — Atomic `$inc + $gte` Guard & OCC (`409 Conflict`)

![Atomic Reserve Allocation and Optimistic Concurrency Control 409 Conflict](screenshots/10_labs_concurrency_occ_409.png)

- **What is shown:** Two live concurrency panels on `budgets`:
  1. **Atomic `$inc` + `$gte` Guard:** Allocates \$100 from the reserve (reducing \$350 -> \$250), offers **`+ Top Up $200`**, and blocks over-allocation atomically (`matchedCount: 0` -> HTTP 409) so reserve can never go negative.
  2. **Optimistic Concurrency Control (OCC):** Updating with `expectedVersion: 1` increments the document to `v2`; clicking **⚡ Test Stale Version (409)** immediately triggers the red **OCC Conflict (409)** banner with the exact `mongosh` filter `{ project: "demo-co", version: 1 }` shown below!
- **DB Concepts Demonstrated:** **Single-Document Atomicity**, **Consistency via Conditional `$gte` Filter**, and **Isolation via Lock-Free OCC (`version`)**.

---

## Step 11: Distributed Consistency — Replica Set Topology, Read Preferences & CAP Theorem

![Replica Set 4-Node Topology, readPref Switcher and CAP Profile](screenshots/11_labs_cluster_cap.png)

- **What is shown:** Live replica-set membership table (`27017 PRIMARY`, `27018/27019 SECONDARY` voting members with majority = 2 of 3, and `27020` hidden non-voting 120s delayed recovery node), interactive `readPref("primary")` vs `readPref("secondaryPreferred")` switcher, and the explicit **CP vs AP** CAP profile.
- **DB Concepts Demonstrated:** **Replica Set Architecture**, **Asynchronous Oplog Replication**, **Read Preferences**, **Failover Elections**, and **CAP Theorem (CP vs AP)**.

---

## Step 12: Insider Attack (`edit-smart`) Caught by Layer 2 External Witness!

![Integrity Page showing TAMPER DETECTED WITNESS_MISMATCH after Smart-Edit Attack](screenshots/12_integrity_tamper_detected.png)

- **What is shown:** An insider with direct database access modified a finding's `monthlySaving` to `\$0` AND **recomputed every SHA-256 hash in the chain** (`attacks.smartEdit`). Notice that **Layer 1 reports 0 chain issues** (it was fooled!), yet **Layer 2 catches `WITNESS_MISMATCH` immediately** because the recomputed Merkle root no longer matches the immutable anchor stored on the independent Witness server (`:9100`)!
- **DB Concepts Demonstrated:** **Two-Layer Cryptographic Tamper Evidence** (SHA-256 Hash Chains + Merkle Trees + External Witness Anchor).

---

## Step 13: One-Click Surgical Recovery & Verified Merkle Inclusion Proof

![Integrity Page restored to ALL OK with PROVEN Merkle Inclusion Proof](screenshots/13_integrity_recovered_proven.png)

- **What is shown:** Clicking **Restore verified copies** quarantines the tampered document, fetches the verified clean copy from the SHA-256-checked backup (or the 120s delayed replica `:27020`), rebuilds `findings_current`, and turns the verification banner back to green **`✔ All checks passed`**. Below, clicking **Prove** generates an `O(log N)` **Merkle Inclusion Proof** verified directly against the **Witness** root (`PROVEN`).
- **DB Concepts Demonstrated:** **Surgical Point-in-Time Recovery**, **Quarantine Forensics**, and **Merkle Inclusion Proofs**.

---

## Step 14: Per-Record Cryptographic Hash-Chain History (`#/history`)

![Finding Hash-Chain History showing seq 1 FINDING_RAISED linked to seq 2 FINDING_FIXED](screenshots/14_finding_hash_history.png)

- **What is shown:** The complete immutable audit trail for `demo-co/FO-04/vm-dev-02`: `seq 1 (FINDING_RAISED)` linked cryptographically (`prevHash -> entryHash`) to `seq 2 (FINDING_FIXED)` after quick fixes terminated the idle VM, with `OK` chain badges and the full denormalized JSON payload (`ruleTitleSnapshot: "Idle VM"`, `resourceTypeSnapshot: "vm"`).
- **DB Concepts Demonstrated:** **Append-Only Event Sourcing**, **SHA-256 Hash Chaining**, **Lab 5 Denormalization Snapshots**, and **Unique Compound Index (`uq_record_seq`)**.
