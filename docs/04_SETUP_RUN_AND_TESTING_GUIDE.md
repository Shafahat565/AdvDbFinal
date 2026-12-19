# 04. Step-by-Step Setup, Running, Viva Demo & Testing Guide

You can run **ChainVault FinOps** in two modes:
- **Mode A (Instant Mode — No MongoDB required):** Uses the built-in in-memory MongoDB stand-in (`test/fakeMongo.js`) and an embedded witness. Great for quick testing, UI previews, and studying queries anywhere.
- **Mode B (Full Production-Style Mode — Real 4-Node MongoDB Replica Set):** Starts 4 `mongod` processes (`27017`–`27020`), the standalone Witness server (`9100`), Change-Stream Monitor, and the Express + React web app (`5000`). **Recommended for your final viva demo!**

---

## 1. Prerequisites

| Requirement | Minimum Version | Check Command |
|---|---|---|
| **Node.js & npm** | Node 18+ (20/22/24 recommended) | `node -v` and `npm -v` |
| **MongoDB Community Server** *(Mode B only)* | MongoDB 6.0+ (`mongod` on PATH) | `mongod --version` |

First, open PowerShell in the project folder and install/build once:
```powershell
cd "C:\Users\shafa\Desktop\Uni\7th Sem\1AdvDatabase system\Projects\chainvault-finops"
npm install
npm run build
```

---

## 2. Mode A — Run Instantly Without MongoDB (2 Minutes)

```powershell
# 1. Run all 47 automated unit & API tests
npm test

# 2. Run the full FinOps + Attack + Detection + Recovery story in-memory
npm run demo:fake

# 3. Run the CSC316 Labs 1, 3, 4, 5, 10, 11 query showcase in-memory
npm run labs:demo:fake

# 4. Launch the full interactive React web app in-memory
npm run dev:fake
```
Open **http://127.0.0.1:5000** and sign in as `admin` / `admin123` (or `analyst` / `analyst123`, `reviewer` / `reviewer123`).

---

## 3. Mode B — Full 4-Node MongoDB Replica Set (Recommended for Viva)

### Step 1: Start the 4-Node Replica Set (`rs0`)
```powershell
node scripts/replset.js start --delay 120
node scripts/replset.js status
```
Expected output:
- `port 27017`: `PRIMARY` (voting, priority 2)
- `port 27018`: `SECONDARY` (voting, priority 1)
- `port 27019`: `SECONDARY` (voting, priority 1)
- `port 27020`: `SECONDARY, hidden, delayed (non-voting)` (120 seconds behind for surgical recovery)

*(If `mongod` is not on PATH, pass `--mongod "C:\Program Files\MongoDB\Server\7.0\bin\mongod.exe"`.)*

### Step 2: Start the Independent Witness Server (Terminal 2 — Keep Running)
```powershell
npm run witness
```
Listens on `http://127.0.0.1:9100`.

### Step 3: Initialize Collections, Validators, Indexes & Demo Users (Terminal 1)
```powershell
node scripts/initDb.js
```
Creates all 14 collections, applies `$jsonSchema` validators, builds all unique/compound/multikey indexes, and seeds `admin`, `analyst`, and `reviewer`.

### Step 4: Start the Web Application (Terminal 3 — Keep Running)
```powershell
npm start
```
Open **http://127.0.0.1:5000**.

### Step 5: Optional Background Workers (Separate Terminals)
```powershell
node scripts/runSealer.js --loop    # Auto-seals every finished UTC minute to the Witness
node scripts/runMonitor.js          # Real-time Change-Stream Monitor: alerts on ledger update/delete
```

### Step 6: Clean Shutdown When Finished
```powershell
# Press Ctrl+C in web app / witness / monitor terminals, then stop MongoDB cleanly:
node scripts/replset.js stop
```

---

## 4. 5-Minute Live Viva Walkthrough Script

Follow this exact sequence in front of your instructor to demonstrate **FinOps + Integrity + Recovery + All MongoDB Labs**:

1. **Login & Dashboard (`admin / admin123`):**
   - Click **1 · Load demo data** -> **2 · Run scan** (Score = `19`, 14 open findings).
   - Click **3 · Apply quick fixes** -> **2 · Run scan** (Score jumps to `69`).
   - Click **Seal now** -> open **Integrity** -> click **Verify now** (green banner: **ALL OK**) -> click **Backup now**.
2. **Show Aggregation Pipelines (`#/costs`):**
   - Point out the stacked monthly chart (`$group` by `{ month, service }`), the **Who pays?** showback table (`$lookup` joining `cost_items` with `resources`), and the daily spike chart.
3. **Show All CSC316 MongoDB Labs Live (`#/labs` — Resources & Labs):**
   - **Labs 1 & 3 tab:** Filter `tags.env = prod`, `complianceTags = encrypted,backup` (`$all`), then toggle `checkHistory` `FO-04` between **`$elemMatch`** (10 matches) and **`dot notation`** (11 matches — falsely includes `vm-dev-02`!). Point to the dark **MongoDB Query Box** showing the exact `mongosh` query! Also test **1 · Preview (`find`)** before **2 · Execute (`deleteMany`)**.
   - **Lab 4 tab:** Click **Assign Policy** twice with the same `(resourceId, policyCode, quarter)` -> watch MongoDB's unique compound index reject the duplicate with **`E11000` (HTTP 409)**!
   - **Lab 5 tab:** Show `project_stats` (Computed average score updated atomically), `dashboard_views` (Subset top 5), and click **Append Telemetry Reading (`$push + $inc`)** until count hits 5 and rolls over to Bucket #3!
   - **Lab 10 tab:** Allocate \$100 from Reserve -> then try allocating \$99,999 (blocked atomically with `matchedCount: 0`!). Next, update Budget with `expectedVersion: 1` (succeeds, version becomes `2`), then click **Update with OCC** again *without* changing `expectedVersion` -> triggers **HTTP 409 OCC Conflict**!
   - **Lab 11 tab:** Switch `readPref("primary")` vs `readPref("secondaryPreferred")`, and in a terminal run `node scripts/replset.js stepdown` to demonstrate live **automatic failover election** (2 of 3 votes)!
4. **Live Attack, Tamper Detection & Surgical Recovery (Terminal + `#/integrity`):**
   ```powershell
   node scripts/attack.js edit-smart   # Insider edits a finding AND re-hashes the chain!
   node scripts/verify.js              # Layer 1 is fooled, Layer 2 Witness catches WITNESS_MISMATCH!
   ```
   - Open **Integrity** -> **Verify now** -> red **TAMPER DETECTED** banner + exact record diagnosis.
   - Click **Restore verified copies** -> damaged record is quarantined and restored from backup/delayed replica -> **Verify now** turns green **ALL OK**!

---

## 5. What to Test — All 47 Automated Tests Explained

Run `npm test` (uses Node's built-in `node --test` runner; no external test framework needed):

| Test File | # Tests | What It Verifies |
|---|---|---|
| `test/hashing.test.js` | 5 | Canonical JSON key-order independence, `eventHash` ignoring `_id`/`entryHash`, Merkle root sensitivity to leaf/order changes, Merkle inclusion proofs for tree sizes `1..17`, genesis/empty tree. |
| `test/ledger.test.js` | 7 | Hash-chain linking & verification, Layer 1 edit detection, middle-event deletion detection, tail deletion (proving why Layer 2 exists), unique index `(recordId, seq)` blocking duplicates (`E11000`), `$jsonSchema` rejecting malformed events, `rebuildFindingsCurrent()` cache replay. |
| `test/scanner.test.js` | 7 | Data generation & aggregation analytics (`dailyTotals`, `monthlyByService`, `costByProjectTag` `$lookup`, `budgetStatus`, `tagCoverage`), initial scan finding all planted issues, idempotent rescan (`SCAN_DONE` only), fix -> `FINDING_FIXED`, regression -> `FINDING_REOPENED`, ACID all-or-nothing rollback on error, all 8 rule unit checks. |
| `test/witness.test.js` | 1 | Write/read Bearer token enforcement, idempotent anchoring, `409 Conflict` refusing overwrites, `404` for unknown buckets, HMAC receipt signature validation. |
| `test/integrity.test.js` | 14 | Clean DB verification, unsealed running-minute protection, raw edit detection, smart re-hash edit caught by witness, tail delete caught by witness, forged extra event detection, tampered batch detection, witness-down reporting & retry, witness immutability, Merkle inclusion proof against witness root, ransomware wipe + backup recovery, surgical delayed-replica recovery, poisoned backup refusal, change-stream monitor alerting on update/delete only. |
| `test/api.test.js` | 7 | Mandatory login & wrong-password rejection (`401`), full end-to-end API story including tamper view, server-side RBAC (`403`) & CSRF (`400`) enforcement, forged HMAC cookie rejection (`401`), recovery button restoring wiped ledger. |
| `test/labPatterns.test.js` | 6 | **Lab 1** CRUD + preview-before-delete (`find` -> `deleteMany`); **Lab 3** nested dot notation, `$in`/`$all`/`$size`, `$elemMatch` vs dot-notation pitfall, `$exists`, `$type`, projection, sort, limit; **Lab 4** 1:1 dot-notation update preserving siblings + M:N `E11000` unique compound key; **Lab 5** Denormalization snapshots, Bucket rollover (`#2 -> #3`), Computed atomic pipeline (`avgScore = 44`), Subset top-5; **Lab 10** atomic `$inc` + `$gte` negative-reserve guard + OCC `version` `409 Conflict`; **Lab 11** `/api/cluster` `readPref` + RBAC/CSRF protection on new lab routes. |
| **Total** | **47** | **47 / 47 passing** |

### Extra CLI Benchmark & Explain Tools
```powershell
node scripts/explainDemo.js         # Compares IXSCAN (indexed) vs COLLSCAN (collection scan) executionStats
node scripts/benchmark.js           # Runs 4 performance experiments (append, Merkle tree, verify, recovery)
node scripts/prove.js               # Generates and verifies a CLI Merkle inclusion proof
node scripts/setupSecurity.js       # Optional: creates least-privilege MongoDB database roles
```

---

## 6. Troubleshooting

| Symptom | Cause & Fix |
|---|---|
| `mongod` not found | Add MongoDB's `bin` folder to Windows `PATH`, or pass `--mongod "C:\Program Files\MongoDB\Server\7.0\bin\mongod.exe"`. |
| `Transaction numbers are only allowed on a replica set member` | You connected to a standalone `mongod`. Start the replica set with `node scripts/replset.js start --delay 120`. |
| `Front end not built yet` | Run `npm run build` to compile `client/main.jsx` -> `server/public/app.js`. |
| Integrity page says Witness `UNREACHABLE` | Start `npm run witness` in a separate terminal. |
| `NO_CLEAN_COPY` during recovery | You attacked before creating a backup and waited >120s so the delayed replica already replicated the damage. Run `node scripts/backup.js` (or click **Backup now**) before simulating attacks. |
