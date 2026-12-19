# 03. File-by-File Codebase Explanation & How to Contribute

This guide explains **every single folder and file** in `chainvault-finops`, how they communicate at runtime, and how to extend the project cleanly without breaking tests or integrity guarantees.

---

## 1. High-Level Request & Data Flow

```
Browser (client/*.jsx -> bundled into server/public/app.js)
   │  fetch('/api/...', { headers: { 'X-CSRF-Token': csrf } })
   ▼
Express Wrapper (server/app.js)
   │  parses JSON + cookies, delegates to dispatch(ctx, req)
   ▼
Framework-Independent Router (server/api.js)
   │  checks HMAC session cookie, CSRF token, and RBAC role
   ├──► FinOps Modules (server/finops/*.js)      ──► Store (server/db.js) ──► MongoDB
   ├──► Integrity Modules (server/integrity/*.js) ──► Store + WitnessClient ──► Witness (:9100)
   └──► Ledger Core (server/ledger.js)            ──► Store (events + findings_current)
```

**Key architectural insight:** `server/api.js` does **not** import Express! It exports `dispatch(ctx, req) -> { status, body, cookie }`. That is why all 47 automated tests run directly against `dispatch()` and `test/fakeMongo.js` with zero network sockets and zero MongoDB server setup.

---

## 2. Complete File-by-File Inventory

### A. Root Configuration Files

| File | Purpose & What Happens Inside |
|---|---|
| `package.json` | Defines dependencies (`express`, `mongodb`), dev tools (`esbuild`, `react`, `react-dom`), and npm scripts (`build`, `start`, `witness`, `test`, `demo`, `demo:fake`, `labs:demo`, `labs:demo:fake`, `dev:fake`). |
| `.env.example` | Template for environment variables: `MONGO_URI`, `DELAYED_URI`, `DB_NAME`, `PROJECT_NAME`, `PORT`, `WITNESS_URL`, `WITNESS_WRITE_TOKEN`, `WITNESS_READ_TOKEN`, `SECRET_KEY`, `BACKUP_DIR`. |
| `README.md` | Quick-start commands, architecture summary, and troubleshooting table. |

---

### B. `server/` — Core Backend & Database Layer

| File | Role | Key Exports & How It Works |
|---|---|---|
| `server/config.js` | Configuration | `loadSettings()` reads `.env` / `process.env` with safe local defaults (`mongodb://localhost:27017,localhost:27018,localhost:27019/?replicaSet=rs0`, port `5000`, witness `http://127.0.0.1:9100`). |
| `server/clock.js` | Deterministic Clock | `now()`, `nowIso()`, `todayStr()`, `daysAgo(n)`, `bucketOf(ts)`, `setClock(fn)`. Lets tests freeze or advance time so minute-boundary sealing is 100% deterministic. |
| `server/hashing.js` | Cryptography | `GENESIS` (`64` zeros), `canonicalJson(obj)` (sorts object keys recursively so hashes never depend on key order), `sha256()`, `eventHash(ev)` (ignores `_id` and `entryHash`), `merkleRoot(leaves)`, `merkleProof(leaves, idx)`, `verifyProof()`. |
| `server/db.js` | MongoDB Handle & Transactions | `getClient(uri)` (lazy-loads `mongodb` driver) and `class Store`. Applies `{ writeConcern: { w: 'majority' }, readConcern: { level: 'majority' } }` to critical collections (`events`, `batches`, `receipts`, `findings_current`), exposes handles for all 14 collections, and wraps `store.transaction(fn)` using `snapshot` read concern + `majority` write concern. |
| `server/schema.js` | Schema Validators & Indexes | `VALIDATORS` (`$jsonSchema` rules for collections), `INDEXES` (unique, compound, and multikey indexes), `hashPassword` / `checkPassword` (PBKDF2-SHA256, 200,000 iterations + `timingSafeEqual`), and `initDb(store)` which creates/updates collections, indexes, and 3 demo users. |
| `server/ledger.js` | Layer 1 Hash Chain | `makeEvent()`, `appendEvent()` (reads last `seq`, computes `prevHash` + `entryHash`, inserts with `E11000` retry on concurrent collision), `history()`, `verifyChains()` (checks `GAP`, `BROKEN_LINK`, `BAD_HASH`), and `rebuildFindingsCurrent()` (replays `events` to rebuild `findings_current`). |
| `server/auth.js` | Session Security | `sign(secret, payload)`, `verify(secret, token)` (HMAC-SHA256 signed `cv_session` cookie), `parseCookies()`. |
| `server/api.js` | JSON API Dispatcher | `createContext()`, `dispatch(ctx, req)`, `ROLE_CAN`. Handles login/logout, CSRF validation, RBAC enforcement, all FinOps/Integrity routes, and all Lab 1/3/4/5/10/11 endpoints. |
| `server/app.js` | Express HTTP Server | `createApp(ctx)` serves `server/public/` (built React bundle) and forwards every `/api/*` request to `dispatch()`. |

---

### C. `server/finops/` — FinOps Engine & Coursework Query Patterns

| File | Role | Key Exports & How It Works |
|---|---|---|
| `server/finops/rules.js` | 8 FinOps Rules | `RULES`, `REQUIRED_TAGS`, `PENALTY`, `evaluate(ctx)`, `score(findings)`, `recordId(project, f)`. Pure functions — easy to unit test and extend. |
| `server/finops/analytics.js` | Aggregation Pipelines | `dailyTotals`, `costByResource`, `monthlyByService`, `costByProjectTag` (`$match` -> `$group` -> `$lookup` -> `$unwind` -> `$group` -> `$sort`), `budgetStatus`, `tagCoverage`. |
| `server/finops/datagen.js` | Demo Data & Fixes | `generate(store, project)` seeds deterministic 90-day cost data, 22 resources (with `ownerProfile`, `complianceTags`, `checkHistory`), `budgets` (with `availableReserve`, `version: 1`), `finops_policies`, `policy_assignments`, `metric_buckets`, and `project_stats`. `applyFixes(store, project, level)` simulates Level 1 (quick wins) and Level 2 (full remediation). |
| `server/finops/scanner.js` | Transactional Scanner | `loadContext()` and `runScan()` — runs all 8 rules and writes ledger events (with Lab 5 denormalized snapshots), `findings_current`, `project_stats` (Lab 5 atomic pipeline update), and `dashboard_views` (Lab 5 top-5 subset) inside **one ACID transaction**. |
| `server/finops/labPatterns.js` | CSC316 Labs 1–11 Engine | Implements `searchResources` (Lab 3), `createResource` / `deleteResource` / `previewCleanup` / `executeCleanup` (Lab 1), `updateOwnerProfile` / `listPolicies` / `assignPolicy` (Lab 4), `recordMetricReading` / `getPatternsSummary` (Lab 5), `allocateBudgetReserve` / `updateBudgetOCC` (Lab 10), and `clusterInfo` (Lab 11). Every function returns `{ ..., querySpec }` with the exact `mongosh` query. |

---

### D. `server/integrity/` — Layer 2 Sealing, Witness, Monitor, Attacks & Recovery

| File | Role | Key Exports & How It Works |
|---|---|---|
| `server/integrity/witnessClient.js` | Witness HTTP Client | `WitnessClient` talks to `witnessServer.js` with separate write/read Bearer tokens (`anchor()`, `getAnchor()`, `health()`). |
| `server/integrity/sealer.js` | Minute Batch Sealer | `sealDue(store, witness, graceSec, force)` collects unsealed finished UTC minutes, computes Merkle roots & batch chain hashes, writes `batches`, sends roots to the Witness, and stores signed receipts in `receipts`. |
| `server/integrity/verifier.js` | 2-Layer Verifier & Proofs | `verifyAll(store, witness)` runs Layer 1 (`verifyChains`) + Layer 2 (recomputes Merkle roots from `events`, checks `batches`, checks Witness anchors, flags `BATCH_TAMPERED`, `WITNESS_MISMATCH`, `MISSING_EVENTS`, `EXTRA_EVENTS`, `WITNESS_UNREACHABLE`). `proveEvent()` builds and verifies `O(log N)` Merkle inclusion proofs. |
| `server/integrity/monitor.js` | Change-Stream Watchdog | Watches `events` via MongoDB Change Streams; ignores `insert` (allowed), raises `critical` alerts in `alerts` on any `update`, `replace`, or `delete` (marks as `expected` if `maintenance` flag is active during recovery). |
| `server/integrity/backup.js` | Verified Backups | `makeBackup(store, dir)` exports collections + SHA-256 manifest; `checkBackup(folder)` verifies backup integrity before recovery trusts it (refuses poisoned backups!). |
| `server/integrity/recovery.js` | Surgical Recovery | `BackupFileSource`, `DelayedReplicaSource`, `recover(store, witness, sources)` identifies only damaged records/buckets, moves tampered docs to `quarantine`, restores clean docs verified against the Witness, and replays the ledger to rebuild `findings_current`. |
| `server/integrity/attacks.js` | Simulated Attack Suite | Implements controlled red-team attacks for viva demos: `edit-raw` (breaks Layer 1 hash), `edit-smart` (edits + re-hashes chain to fool Layer 1 — caught by Layer 2 Witness!), `delete-tail`, `forge`, `tamper-batch`, and `wipe` (ransomware). |

---

### E. `witness/`, `client/`, `scripts/`, and `test/`

| Folder / File | Purpose |
|---|---|
| `witness/witnessServer.js` | Standalone HTTP server (Node stdlib only, zero npm deps). Stores anchored Merkle roots in an append-only JSONL file, refuses overwrites (`409 Conflict`), and signs HMAC-SHA256 receipts. |
| `client/api.js` | Thin `fetch` wrapper attaching `X-CSRF-Token` and `credentials: 'same-origin'`. |
| `client/charts.jsx` | Lightweight zero-dependency SVG charts: `Gauge`, `Bars`, `Stacked`, `Line`. |
| `client/main.jsx` | React root, hash router (`#/dashboard`, `#/findings`, `#/costs`, `#/labs`, `#/integrity`, `#/alerts`, `#/history`), nav bar, session bootstrap, and flash banner. |
| `client/pages.jsx` | All 7 React views including `LabsExplorer` (with the live dark-themed `QueryBox` showing the exact `mongosh` query executed). |
| `server/public/` | `index.html`, `style.css`, and `app.js` (compiled by `npm run build` via esbuild). |
| `scripts/replset.js` | Starts/checks/steps down/stops the 4-node MongoDB replica set (`start`, `status`, `stepdown`, `stop`). |
| `scripts/initDb.js`, `loadDemoData.js`, `runScan.js`, `runSealer.js`, `runMonitor.js`, `verify.js`, `backup.js`, `attack.js`, `recover.js`, `prove.js` | Single-purpose CLI tools for every lifecycle step. |
| `scripts/demo.js` | Full end-to-end story script (`npm run demo` / `npm run demo:fake`). |
| `scripts/labConceptsDemo.js` | Dedicated CSC316 MongoDB Labs 1, 3, 4, 5, 10, 11 CLI showcase (`npm run labs:demo` / `npm run labs:demo:fake`). |
| `scripts/explainDemo.js`, `benchmark.js`, `setupSecurity.js` | Query-plan index comparison (`IXSCAN` vs `COLLSCAN`), performance benchmarks, and least-privilege MongoDB role creation. |
| `test/fakeMongo.js` | In-memory MongoDB driver stand-in supporting CRUD, `$in`/`$all`/`$size`/`$elemMatch`/`$exists`/`$type`, `$set`/`$inc`/`$push`, aggregation pipelines, pipeline updates, `$jsonSchema` validation, unique indexes (`E11000`), and snapshot transactions. |
| `test/devServer.js` | Runs the full web app on `http://127.0.0.1:5000` backed by `fakeMongo.js` + an embedded witness (zero MongoDB install needed!). |
| `test/*.test.js` | 7 test suites totaling **47 automated tests** (`api`, `hashing`, `integrity`, `labPatterns`, `ledger`, `scanner`, `witness`). |

---

## 3. How to Contribute or Extend the Project

### A. Adding a New FinOps Rule (e.g., `FO-09`)
1. Open `server/finops/rules.js`:
   - Add `R('FO-09', 'Title', 'Optimize', 'Medium', 'Why it matters', 'How to fix')` to `RULES`.
   - Write a pure check function `const checkFoo = (ctx) => ...` returning `f('FO-09', resourceId, detail, saving)`.
   - Append `checkFoo` to the `CHECKS` array.
2. Add a unit test in `test/scanner.test.js` and run `npm test`.

### B. Adding a New MongoDB Collection or Index
1. Add the `$jsonSchema` validator to `VALIDATORS` and index definitions to `INDEXES` in `server/schema.js`.
2. Expose the collection handle on `Store` in `server/db.js`.
3. Re-run `node scripts/initDb.js` (idempotent — uses `collMod` on existing collections).

### C. Adding a New API Endpoint & UI Feature
1. Implement the database logic in `server/finops/` (returning `{ data, querySpec }` if you want it shown in the Query Box).
2. Register the route in `server/api.js` (remember: non-`GET` routes automatically enforce CSRF + `analyst`/`admin` RBAC!).
3. Add UI controls in `client/pages.jsx` and run:
   ```powershell
   npm run build
   npm test
   ```
4. Add a test in `test/labPatterns.test.js` or `test/api.test.js` verifying both the query behavior and RBAC/error status codes.
