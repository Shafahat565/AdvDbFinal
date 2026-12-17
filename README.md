# ChainVault FinOps (MERN edition)

A small **cloud-cost (FinOps) best-practice checker** on a **tamper-evident MongoDB database**, built with the
**MERN stack**: **M**ongoDB, **E**xpress, **R**eact, **N**ode.js. Course project for CSC316 Advance Database Systems.

* The *app* is deliberately simple: 8 FinOps rules, a score, a savings estimate, a React dashboard with 7 views (including an interactive **Resources & Labs** MongoDB Query Explorer).
* The *database* is the point: JSON-Schema validators, purpose-built indexes (including unique compound keys & multikey indexes), Lab 1 CRUD + safe preview-before-delete, Lab 3 nested/array/`$in`/`$all`/`$size`/`$elemMatch`/`$exists`/`$type`/projection/sort/limit queries, Lab 4 embed vs reference vs M:N junction collection, Lab 5 Denormalization + Bucket + Computed + Subset schema patterns, Lab 10 atomic `$inc` + `$gte` guard + Optimistic Concurrency Control (`version`) + multi-document transactions, Lab 11 replica set (`w: majority`, `readConcern: majority`, `readPref`, `rs.stepDown`, CAP CP vs AP) with a hidden delayed member, change streams, least-privilege roles, a hash-chained append-only ledger, Merkle-tree batches anchored in a separate witness, and surgical recovery.

Full documentation with diagrams and screenshots: `ChainVault_FinOps_Project_Documentation.docx`.

## Quick start (about 15 minutes)

You need **Node.js 18 or newer** (20 or 22 recommended) and **MongoDB Community Server 6.0+** (`mongod` on your PATH).

```bash
# 1. install packages and build the React front end
npm install
npm run build

# 2. start the replica set: 3 voting members (27017-27019) + 1 hidden, non-voting member (27020) delayed 120 s
node scripts/replset.js start --delay 120
node scripts/replset.js status

# 3. start the witness in its own terminal and keep it running
npm run witness

# 4. create collections, validators, indexes and demo users
node scripts/initDb.js

# 5. start the web app (another terminal), then open http://127.0.0.1:5000
npm start
```

Sign in as `admin / admin123` (also `analyst / analyst123`, `reviewer / reviewer123`) and use **Demo controls**:
**Load demo data -> Run scan -> Apply quick fixes -> Run scan -> Seal now**, then **Integrity -> Verify now**.

Optional workers (each in its own terminal):

```bash
node scripts/runSealer.js --loop        # seals every finished minute automatically
node scripts/runMonitor.js              # change-stream monitor: alerts on update/delete
```

## Run the whole story from the command line

```bash
npm run demo                             # data, scans, fixes, sealing, ATTACKS, detection, recovery (press Enter between steps)
npm run demo:fake                        # same with NO MongoDB at all (in-memory self-test)
npm run labs:demo                        # walkthrough of every CSC316 MongoDB Lab concept (Labs 1, 3, 4, 5, 10, 11) with exact queries
npm run labs:demo:fake                   # same Lab walkthrough with NO MongoDB at all
node scripts/replset.js stepdown         # Lab 11 Task 4: step down current primary and trigger automatic failover election
```

Step by step:

```bash
node scripts/loadDemoData.js
node scripts/runScan.js                  # score 19
node scripts/loadDemoData.js --fix 1
node scripts/runScan.js                  # score 69
node scripts/runSealer.js --force
node scripts/backup.js
node scripts/verify.js                   # ALL OK
node scripts/attack.js edit-smart        # insider edits a saving and repairs the hashes
node scripts/verify.js                   # MODIFIED: Layer 1 is fooled, the witness is not
node scripts/recover.js
node scripts/verify.js                   # ALL OK
node scripts/attack.js wipe              # ransomware
node scripts/recover.js
```

Other tools: `prove.js` (Merkle inclusion proof), `explainDemo.js` (index vs no index), `benchmark.js` (4 experiments),
`setupSecurity.js` (optional least-privilege roles).

## Tests

```bash
npm test         # 47 tests with Node's built-in test runner; no MongoDB needed (test/fakeMongo.js is an in-memory stand-in)
```

## Project layout

```
server/        Node back end (CommonJS)
  config.js clock.js hashing.js db.js schema.js ledger.js auth.js api.js app.js
  finops/      rules.js analytics.js datagen.js scanner.js
  integrity/   sealer.js verifier.js monitor.js recovery.js backup.js witnessClient.js attacks.js
  public/      index.html style.css app.js (built React bundle)
client/        React front end (JSX): main.jsx pages.jsx charts.jsx api.js
witness/       witnessServer.js   (stand-alone, standard library only)
scripts/       replset initDb loadDemoData runScan runSealer runMonitor verify attack backup recover prove
               explainDemo benchmark setupSecurity demo   (all .js)
test/          fakeMongo.js helpers.js devServer.js *.test.js
```

`server/api.js` holds the whole JSON API as plain functions; `server/app.js` is the thin Express layer around it.
`node test/devServer.js` serves the same app over the in-memory stand-in (no MongoDB), handy for a quick look.

## Troubleshooting

| Problem | Fix |
|---|---|
| `mongod` not found | Add MongoDB's `bin` folder to PATH, or `node scripts/replset.js start --mongod "C:\...\mongod.exe"` |
| `MongoServerSelectionError` | Replica set not up: `node scripts/replset.js status`; wait about 10 s after start |
| "Transaction numbers are only allowed on a replica set member" | You are on a standalone mongod; use the replica set (step 2) |
| Page says "Front end not built yet" | Run `npm run build` |
| Integrity page says witness UNREACHABLE | Start the witness (step 3); tokens must match on both sides |
| Everything shows "not sealed" | Press **Seal now** or run `runSealer.js --force` (normal sealing waits for the minute to end) |
| Recovery says NO_CLEAN_COPY | No backup and the delayed member already holds the damage: run `scripts/backup.js` before attacks |
