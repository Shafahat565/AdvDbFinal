# ChainVault FinOps — Complete Command Cheat Sheet & Viva Quick Reference

> **Project Directory:** `C:\Users\shafa\Desktop\Uni\7th Sem\1AdvDatabase system\Projects\chainvault-finops`  
> **Demo Accounts:** `admin / admin123` (Full + Backup/Recovery) · `analyst / analyst123` (CRUD, Scans, Sealing) · `reviewer / reviewer123` (Read-Only + Verify)

Always open PowerShell in the project folder first:
```powershell
cd "C:\Users\shafa\Desktop\Uni\7th Sem\1AdvDatabase system\Projects\chainvault-finops"
```

---

## 1. One-Time Setup & Frontend Build

| Command | Purpose / What It Does |
|---|---|
| `npm install` | Installs Express, MongoDB Node driver, React 18, esbuild, and nodemon. |
| `npm run build` | Bundles `client/*.jsx` into `server/public/app.js` (re-run after any UI edit). |
| **`npm run dev`** | **ONE-COMMAND FULL STACK LAUNCHER (with `nodemon` auto-reload):** Auto-detects `mongod.exe`, starts the 4-node MongoDB Replica Set (`27017–27020`), runs `initDb.js`, and launches Witness (`:9100`), Change-Stream Monitor, Auto-Sealer, and Web App (`http://127.0.0.1:5000`) in one terminal! *(Falls back to in-memory `:5055` if `mongod` is missing or `--fake` is passed.)* |

---

## 2. Mode A — Instant Run (Zero MongoDB Installation Required)

Use this mode for fast UI demos, studying MongoDB queries, or running tests on any laptop without starting `mongod`:

| Command | Purpose / What It Does |
|---|---|
| `npm run dev:fake` | Starts the full web app + embedded witness on **http://127.0.0.1:5055** backed by in-memory MongoDB (`test/fakeMongo.js`). |
| `npm test` | Runs all **50 automated unit, API, concurrency, and tamper-recovery tests** (no MongoDB needed). |
| `npm run demo:fake` | Runs the complete FinOps + Attack + Tamper Detection + Surgical Recovery story in-memory. |
| `npm run labs:demo:fake` | Executes and prints every MongoDB concept query (CRUD, `$elemMatch`, M:N `E11000`, Bucket/Computed/Subset, atomic `$inc + $gte`, OCC `409`, CAP) in-memory. |

---

## 3. Mode B — Full 4-Node MongoDB Replica Set + Witness (Recommended for Viva)

Run these steps in order across separate PowerShell terminals:

| Step | Command | Purpose / What It Does |
|---|---|---|
| **1** | `node scripts/replset.js start --delay 120` | Starts 4 `mongod` servers: `27017` (PRIMARY, prio 2), `27018–27019` (voting SECONDARIES), and `27020` (hidden, non-voting, 120s delayed recovery node). *(Pass `--mongod "C:\path\to\mongod.exe"` if `mongod` is not on PATH.)* |
| **2** | `node scripts/replset.js status` | Displays the role (`PRIMARY`, `SECONDARY`, `hidden, delayed`) and health of all 4 nodes. |
| **3** | `npm run witness` *(Terminal 2 — keep open)* | Starts the independent cryptographic Witness server on **http://127.0.0.1:9100**. |
| **4** | `node scripts/initDb.js` | Creates all 15 collections, applies `$jsonSchema` validators, builds all unique/compound/multikey indexes, and seeds the 3 demo users. |
| **5** | `npm start` *(Terminal 3 — keep open)* | Starts the Express + React web application on **http://127.0.0.1:5000**. |
| **Optional** | `node scripts/runSealer.js --loop` | Background worker: automatically seals every finished UTC minute into a Merkle batch and anchors it in the Witness. |
| **Optional** | `node scripts/runMonitor.js` | Background Change-Stream Monitor: watches `events` and raises instant `critical` alerts on any unauthorized `update`, `replace`, or `delete`. |
| **Shutdown** | `node scripts/replset.js stop` | Cleanly shuts down all 4 `mongod` processes when finished. |

---

## 4. FinOps Lifecycle, Sealing, Backup & Verification (CLI on Real DB)

```powershell
node scripts/loadDemoData.js             # Seed 22 resources, 90 days of costs, budgets, policies, buckets & offers
node scripts/runScan.js                  # Evaluate 8 FinOps rules in 1 ACID snapshot transaction (Score = 19)
node scripts/loadDemoData.js --fix 1     # Apply Level 1 quick fixes (tags, budget alert, remove idle VMs/disks)
node scripts/runScan.js                  # Re-scan (Score jumps to 69)
node scripts/loadDemoData.js --fix 2     # Apply Level 2 full fixes (resize oversized VM, delete old snapshots, schedule dev VMs)
node scripts/runScan.js                  # Re-scan (Score jumps to 90)
node scripts/runSealer.js --force        # Seal current minute into Merkle batch & anchor in Witness
node scripts/backup.js                   # Create SHA-256 verified backup in backups/
node scripts/verify.js                   # Verify Layer 1 hash chains + Layer 2 Witness -> ALL OK
```

---

## 5. Unauthorized Tampering Simulation & Surgical Recovery

### A. Predefined CLI Attack Simulator (`scripts/attack.js`)

| Command | What Unauthorized Change It Makes | What Detects It? |
|---|---|---|
| `node scripts/attack.js edit` | Edits `payload.monthlySaving` to `9999` without touching hashes. | **Layer 1 (`BAD_HASH`)** + **Layer 2 (`MODIFIED`)** + **Monitor Alert** |
| `node scripts/attack.js edit-smart` | Edits `monthlySaving` to `9999` **AND recomputes every SHA-256 hash after it**. | **Layer 1 is FOOLED (0 issues)** — **ONLY Layer 2 Witness catches `MODIFIED`!** |
| `node scripts/attack.js delete-last` | Deletes the tail event (`demo-co/FO-02/account-budget`, `seq: 1`). | **Layer 1 is FOOLED** — **Layer 2 Witness catches `MISSING`!** + **Monitor Alert** |
| `node scripts/attack.js insert-fake` | Inserts a forged `FINDING_FIXED` event into an already sealed minute. | **Layer 2 Witness catches `EXTRA`!** |
| `node scripts/attack.js wipe` | Runs `events.deleteMany({})` (ransomware wipe of the entire ledger). | **Layer 2 catches all events `MISSING`** + **Monitor Alert** |

**Verify Detection & Surgically Recover:**
```powershell
node scripts/verify.js                   # Pinpoints exact tampered recordId, seq & expected vs found hashes
node scripts/recover.js                  # Quarantines damaged docs, restores verified clean copies, rebuilds cache
node scripts/verify.js                   # Confirms: ALL OK
```

### B. Manual Unauthorized Tampering in `mongosh`
```js
// Connect: mongosh "mongodb://localhost:27017/chainvault_finops"
db.events.updateOne({ recordId: "demo-co/FO-04/vm-dev-02", seq: 1 }, { $set: { "payload.monthlySaving": 0 } })
db.events.deleteOne({ recordId: "demo-co/FO-02/account-budget", seq: 1 })
db.batches.updateOne({}, { $set: { root: "0".repeat(64) } })
db.events.deleteMany({})
```

---

## 6. Failover, Query Plans, Benchmarks & Security Commands

| Command | Purpose / What It Does |
|---|---|
| `node scripts/replset.js stepdown` | Runs `replSetStepDown(60)` on the current PRIMARY to trigger a live majority failover election (2 of 3 voting nodes). |
| `npm run demo` | Interactive end-to-end story on real MongoDB (pauses between steps for viva narration). |
| `npm run labs:demo` | Executes every MongoDB concept query (CRUD, `$elemMatch`, M:N `E11000`, Bucket/Computed/Subset, atomic `$inc + $gte`, OCC `409`, CAP) against real MongoDB. |
| `node scripts/prove.js` | Generates and verifies an `O(log N)` Merkle inclusion proof from the command line. |
| `node scripts/explainDemo.js` | Runs `.explain('executionStats')` comparing indexed (`IXSCAN`) vs. unindexed (`COLLSCAN`) queries. |
| `node scripts/benchmark.js` | Runs 4 performance benchmarks (ledger append, Merkle tree build, verification, recovery). |
| `node scripts/setupSecurity.js` | Optional: creates least-privilege MongoDB database roles. |
