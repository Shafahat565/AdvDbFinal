# 01. ChainVault FinOps — Project Idea, Working, Features & Real-World Usefulness

> **Course:** CSC316 Advanced Database Systems (7th Semester)  
> **Stack:** **MERN** (**M**ongoDB 6.0+ Replica Set, **E**xpress.js, **R**eact 18 + esbuild, **N**ode.js 18+) + Standalone Zero-Dependency Cryptographic Witness  
> **Scope Note:** All MongoDB coursework from **Labs 1, 3, 4, 5, 10, and 11** is built directly into the application. Cloud-specific databases from Lab 8 (AWS DynamoDB) and Lab 9 (Google Firestore) are intentionally not added because this project runs on MongoDB.

---

## 1. The Core Problem & Project Idea

Modern companies spend thousands of dollars every month on cloud infrastructure (VMs, disks, snapshots, load balancers, object storage). Two serious problems happen in real organizations:

1. **Silent Cloud Waste (The FinOps Problem):**  
   Engineers spin up test VMs, forget to delete unattached disks, leave 120-day-old snapshots running, skip cost-allocation tags (`owner`, `env`, `project`), and run dev servers 24/7. Without automated FinOps checks, nobody knows where money is leaking.
2. **Untrusted Audit Logs (The Database Integrity Problem):**  
   Even when a company tracks cost findings in a database, **a compromised admin, rogue insider, or ransomware attacker with database write access can silently edit or delete audit records** (e.g., changing a \$200/month waste finding to \$0 or wiping the ledger). Standard database permissions alone do not prove whether historical data was altered.

### The Idea: ChainVault FinOps
**ChainVault FinOps** combines:
- A **practical Cloud Cost (FinOps) Best-Practice Checker** (8 automated rules, health score `0–100`, monthly savings estimate, budget forecasting, and cost showback), with
- A **Tamper-Evident, Self-Recovering MongoDB Database** engineered around Advanced Database Systems principles: JSON-Schema validation, purpose-built indexes, aggregation pipelines (`$group`, `$lookup`), multi-document ACID transactions, atomic `$inc` + `$gte` guards, Optimistic Concurrency Control (`version`), Lab 4/5 schema patterns (Embed vs Reference, M:N Junction, Denormalization, Bucket, Computed, Subset), a 4-node replica set with a hidden delayed recovery node, real-time change-stream monitoring, **Layer 1 SHA-256 hash chains**, **Layer 2 Merkle-tree batches anchored in an independent witness server**, and **surgical recovery**.

---

## 2. How Useful Is This Application? (Real-World Value)

| Beneficiary | How ChainVault FinOps Helps Them |
|---|---|
| **FinOps / Cloud Engineers** | Instantly identifies idle VMs, oversized VMs, unattached disks, old snapshots, untagged spend, and daily cost spikes with dollar savings estimates. |
| **Engineering Managers / Finance** | Tracks month-to-date spend vs. straight-line forecast vs. monthly budget, allocates budget reserves safely (never negative), and attributes spend by `project` tag (`$lookup` showback). |
| **Auditors / Security Reviewers** | Verifies that no past finding or scan was secretly edited, forged, or deleted — using cryptographic hash chains, Merkle inclusion proofs, and an external witness receipt. |
| **Database Administrators (DBAs)** | Gets real-time change-stream alerts if anything updates or deletes the append-only `events` ledger, and can surgically restore only damaged records from a clean backup or the 120-second delayed hidden replica. |
| **CSC316 Students / Viva Presenters** | Demonstrates every MongoDB course lab (Labs 1, 3, 4, 5, 10, 11) live in one working web app, with a built-in **MongoDB Query Box** that displays the exact `mongosh` query executed behind every action. |

---

## 3. How the System Works End-to-End

1. **Ingest Cloud Inventory & Cost Data (`Load demo data`):**  
   Populates `resources` (22 cloud assets with 1:1 embedded `ownerProfile`, `complianceTags`, and `checkHistory`), `cost_items` (90 days of daily cost rows with a planted \$25 network spike), `budgets` (with `availableReserve` and `version: 1`), `finops_policies`, `policy_assignments`, `metric_buckets`, and `project_stats`.
2. **Run a FinOps Scan (`Run scan`):**  
   Evaluates all **8 FinOps rules** against the current inventory, budget, and 30-day costs. Inside **one ACID multi-document transaction** (`snapshot` read concern, `majority` write concern), it:
   - Appends only **state changes** (`FINDING_RAISED`, `FINDING_FIXED`, `FINDING_REOPENED`) plus one `SCAN_DONE` event to the append-only, hash-chained `events` ledger (with Lab 5 denormalized `ruleTitleSnapshot` and `resourceTypeSnapshot`).
   - Updates the `findings_current` materialized cache.
   - Atomically recalculates `project_stats` (`totalScans`, `scoreSum`, `avgScore`) using a **single aggregation-pipeline update** (Lab 5 Computed Pattern).
   - Materializes the top 5 priority open findings into `dashboard_views` (Lab 5 Subset Pattern).
3. **Seal & Anchor (`Seal now` or background sealer):**  
   Groups all events in a finished UTC minute (`bucket`), builds a **SHA-256 Merkle tree**, chains the batch hash to the previous batch (`prevBatchHash`), stores it in `batches`, and sends the root to the **independent Witness Server** (`witness/witnessServer.js`), which signs and returns a tamper-proof receipt stored in `receipts`.
4. **Verify & Prove (`Verify now` / `Prove`):**  
   - **Layer 1** walks every `recordId` chain in `events`, checking sequence continuity (`1, 2, 3...`), `prevHash` links, and recomputed `entryHash`.
   - **Layer 2** recomputes the Merkle root for every sealed minute from the live `events` collection and compares it against both `batches` and the **Witness Server**. Even a "smart insider" who edits an event AND repairs all subsequent hashes in MongoDB is caught immediately by the witness!
   - **Inclusion Proofs** prove in `O(log N)` sibling hashes that a specific `(recordId, seq)` event existed in a witness-anchored minute.
5. **Detect & Surgically Recover (`Monitor` + `Restore verified copies`):**  
   - The **Change-Stream Monitor** (`scripts/runMonitor.js`) watches `events` and raises a `critical` alert on any `update`, `replace`, or `delete` (since the ledger is append-only).
   - **Surgical Recovery** (`server/integrity/recovery.js`) reads clean copies from a verified backup folder or the **hidden 120-second delayed replica (`port 27020`)**, moves corrupted documents to `quarantine`, restores only damaged records, and rebuilds `findings_current` by replaying the clean ledger.

---

## 4. The 8 FinOps Rules

| Rule ID | Title | FinOps Stage | Severity | Penalty | What It Checks |
|---|---|---|---|---|---|
| **FO-01** | Missing allocation tags | Inform | Medium | -5 | Every resource must have `tags.owner`, `tags.env`, and `tags.project`. |
| **FO-02** | No budget alert | Inform | High | -10 | The project budget must have an `alertThreshold` configured (e.g., `0.8` = 80%). |
| **FO-03** | Daily cost spike | Inform | High | -10 | Flags any recent day whose total cost exceeds `1.3x` the trailing 7-day average. |
| **FO-04** | Idle VM | Optimize | High | -10 | Flags VMs with `avgCpu7d < 5%` (potential saving = 100% of 30-day VM cost). |
| **FO-05** | Oversized VM | Optimize | Medium | -5 | Flags `large`/`xlarge` VMs with `peakCpu7d < 20%` and `avgCpu7d >= 5%` (saving = 50%). |
| **FO-06** | Unattached disk | Optimize | Medium | -5 | Flags disks where `attachedTo` is `null` (saving = 100%). |
| **FO-07** | Old snapshot | Optimize | Low | -2 | Flags snapshots with `ageDays > 90` (saving = 100%). |
| **FO-08** | Dev/test VM not scheduled off | Operate | Medium | -5 | Flags `dev`/`test` VMs with `scheduleOff: false` and `avgCpu7d >= 5%` (saving = 65%). |

**Health Score Formula:** `max(0, 100 - sum(penalties of OPEN findings))`  
- Initial demo data (all planted problems): **Score = 19** (14 open findings).  
- After Level 1 Quick Fixes (`fix1`): **Score = 69**.  
- After Level 2 All Fixes (`fix2`): **Score = 90** (only historical spike FO-03 remains).

---

## 5. Application Features (7 React Views + RBAC)

| View / Route | What Users Can Do |
|---|---|
| **1. Dashboard (`#/dashboard`)** | FinOps health gauge, MTD spend vs. forecast vs. budget, potential monthly savings, tag coverage %, open findings breakdown, score trend bar chart, top findings to fix first, integrity status banner, and one-click Demo Controls. |
| **2. Findings (`#/findings`)** | Filter `findings_current` by FinOps stage (`Inform`, `Optimize`, `Operate`) and status (`OPEN` vs `ALL`), inspect rule explanations, and click any finding to view its cryptographic hash-chain history. |
| **3. Costs (`#/costs`)** | Powered by MongoDB aggregation pipelines: stacked monthly spend by service, `$lookup` showback table by `project` tag (highlighting `UNTAGGED` waste), 30-day daily cost line chart with spike markers, and prioritized waste savings table. |
| **4. Resources & Labs (`#/labs`)** | **Interactive CSC316 MongoDB Workbench** with 5 sub-tabs and a live **MongoDB Query Box** showing the exact `mongosh` query executed: **(a) Labs 1 & 3** Query Builder (`tags.env`, `ownerProfile.region`, `$in`/`$all`/`$size`, `$elemMatch` vs dot-notation pitfall, `$exists`, `$type`, Sort, Limit) + Safe Preview-Before-Delete Cleanup; **(b) Lab 4** M:N Policy Assignment (`E11000` duplicate demo); **(c) Lab 5** Computed, Subset & Bucket Rollover inspector; **(d) Lab 10** Atomic `$inc` + `$gte` Reserve Allocation & OCC `version` Conflict tester; **(e) Lab 11** Replica Set Topology, `readPref` switcher & CAP profile. |
| **5. Integrity (`#/integrity`)** | Run Layer 1 + Layer 2 verification, inspect sealed Merkle batches and witness receipts, diagnose exact tampered records/buckets, generate/verify **Merkle Inclusion Proofs**, create backups, and trigger surgical recovery. |
| **6. Alerts (`#/alerts`)** | View real-time alerts raised by the Change-Stream Monitor whenever an unauthorized `update`, `replace`, or `delete` hits the ledger, and acknowledge alerts. |
| **7. Finding History (`#/history`)** | Inspect the full append-only hash chain (`seq`, `type`, `ts`, `actor`, `prevHash`, `entryHash`, `OK/BROKEN`) for any finding `recordId`. |

### Role-Based Access Control (RBAC)

| Demo Account | Password | Role | Allowed Actions |
|---|---|---|---|
| `analyst` | `analyst123` | **Analyst** | Load data, apply fixes, run scans, seal batches, verify, acknowledge alerts, run Lab 1/3/4/5/10 mutations (resources, policies, metrics, budgets). |
| `reviewer` | `reviewer123` | **Reviewer** | Read-only across all dashboards, queries, history, proofs, cluster status + run `verify` and `ack`. Blocked (`403 Forbidden`) from mutating data or running recovery. |
| `admin` | `admin123` | **Admin** | All Analyst permissions **plus** `backup` and `recover` (surgical restoration). |
