# ChainVault FinOps — Unauthorized Tampering, Detection & Live Recovery Demo Guide

> **Purpose:** Complete step-by-step guide explaining **how unauthorized database changes are simulated**, **how ChainVault FinOps detects every attack** (Layer 1 Hash Chains, Layer 2 External Merkle Witness, and Real-Time Change-Stream Monitor), **how surgical recovery restores clean data**, and **how to demonstrate all 3 methods live** (CLI Attack Simulator, Manual `mongosh`/Compass edits, and Automated Tests).

---

## 1. Why Standard Database Security Is Not Enough

In a normal database, an **insider with DBA/admin credentials**, a **compromised application server**, or **ransomware** can silently execute `updateOne()` or `deleteMany()` on audit tables — erasing \$200/month cloud-waste findings or wiping historical records with no trace left behind.

**ChainVault FinOps solves this with 3 independent lines of defense:**
1. **Layer 1 — Per-Record SHA-256 Hash Chain (`server/ledger.js`):** Every event for a `recordId` stores `seq` (`1, 2, 3...`), `prevHash` (the previous event's `entryHash`), and `entryHash` (SHA-256 of canonical JSON). Any raw field edit breaks `entryHash` (`BAD_HASH`) or chain linkage (`BROKEN_LINK` / `GAP`).
2. **Layer 2 — Minute Merkle Batches + Independent External Witness (`sealer.js`, `verifier.js`, `witnessServer.js`):** Every finished UTC minute is hashed into a **Merkle tree** and anchored on a **separate HTTP Witness server (`:9100`)** with an append-only disk store that refuses overwrites (`409 Conflict`). Even a **smart insider who edits data AND recomputes every hash in MongoDB** cannot alter the Witness anchor — caught immediately as `MODIFIED` / `WITNESS_MISMATCH`!
3. **Real-Time Change-Stream Monitor (`scripts/runMonitor.js`):** Watches MongoDB's oplog via Change Streams on the append-only `events` collection. Legitimate `insert` operations pass silently; any unauthorized `update`, `replace`, or `delete` raises an instant `critical` alert in the **Change Alerts** view.

---

## 2. Visual Architecture & Attack-to-Detection Diagrams

### Diagram 1: Three-Layer Defense Against Unauthorized Changes

```mermaid
flowchart TB
    ATK["Unauthorized Actor\n(Rogue Admin / Compromised App / Ransomware)"]
    ATK -->|"updateOne / deleteOne / deleteMany / smartEdit"| EV["MongoDB events Collection\n(Append-Only Hash-Chained Ledger)"]

    EV --> L1["Layer 1: Per-Record Hash Chain\nChecks seq continuity, prevHash, SHA-256 entryHash"]
    EV --> L2["Layer 2: Minute Merkle Batches\nRecomputes Merkle Root per UTC minute"]
    EV --> CS["Real-Time Change-Stream Monitor\nwatches events oplog stream"]

    L2 -->|"Compare Root"| WIT["Independent External Witness (:9100)\nImmutable Append-Only Anchor + HMAC Receipts"]
    CS -->|"Instant Alert on update/replace/delete"| AL["alerts Collection\n(Red Badge in Web UI)"]

    L1 --> VER{"verifier.verifyAll()"}
    WIT --> VER
    VER -->|"Tamper Found"| DIAG["Exact Record & Bucket Diagnosis\n(BAD_HASH / MODIFIED / MISSING / EXTRA / WITNESS_MISMATCH)"]
```

### Diagram 2: Which Defense Catches Which Attack?

```mermaid
flowchart LR
    A1["1. Raw Edit\n(attack.js edit / mongosh updateOne)"] --> C1["Caught by Layer 1 (BAD_HASH)\n+ Layer 2 (MODIFIED) + Monitor"]
    A2["2. Smart Insider Edit\n(edit + recompute all hashes)"] --> C2["Layer 1 FOOLED (0 issues!)\nCaught by Layer 2 Witness (MODIFIED)"]
    A3["3. Tail Deletion\n(attack.js delete-last)"] --> C3["Layer 1 FOOLED (0 issues!)\nCaught by Layer 2 Witness (MISSING) + Monitor"]
    A4["4. Forged Insert\n(attack.js insert-fake)"] --> C4["Caught by Layer 2 Witness (EXTRA)"]
    A5["5. Ransomware Wipe\n(deleteMany({}))"] --> C5["Caught by Layer 2 Witness (ALL MISSING) + Monitor"]
```

### Diagram 3: Surgical Recovery Sequence (Zero-Trust Verification)

```mermaid
sequenceDiagram
    actor Admin
    participant UI as Integrity UI / recover.js
    participant DB as MongoDB Primary (:27017)
    participant WIT as Independent Witness (:9100)
    participant SRC as Clean Source (SHA-256 Backup OR 120s Delayed Node :27020)

    Admin->>UI: Click "Restore verified copies" (or node scripts/recover.js)
    UI->>DB: Verify all chains & batches against Witness -> pinpoint ONLY damaged records
    UI->>DB: Copy corrupted documents to quarantine collection (forensic evidence)
    UI->>SRC: Fetch clean candidate documents for damaged records
    UI->>WIT: Recompute Merkle root of candidate docs & verify against Witness anchor
    alt Candidate matches Witness root
        UI->>DB: Replace only damaged records & replay events -> rebuild findings_current
        UI->>WIT: Final verifyAll() -> ALL OK!
        UI-->>Admin: Green banner: All checks passed!
    else Backup was poisoned / corrupted
        UI-->>Admin: Refuses poisoned source (never restores unverified data!)
    end
```

---

## 3. Preparation Before Running Any Demo Attack

Always establish a clean, sealed, backed-up baseline first so you can demonstrate **both detection AND recovery**:

```powershell
cd "C:\Users\shafa\Desktop\Uni\7th Sem\1AdvDatabase system\Projects\chainvault-finops"

# In Web UI (admin / admin123):
# 1) Dashboard -> 1 · Load demo data -> 2 · Run scan -> Seal now
# 2) Ledger Integrity -> Verify now (green ALL OK) -> Backup now

# Or via CLI:
node scripts/loadDemoData.js
node scripts/runScan.js
node scripts/runSealer.js --force
node scripts/backup.js
node scripts/verify.js              # Prints: ALL OK
```

*(Optional: start `node scripts/runMonitor.js` in a separate terminal to watch real-time Change-Stream alerts fire the instant you tamper!)*

---

## 4. Way 1 — Predefined CLI Attack Simulator (`scripts/attack.js`)

The fastest and cleanest way to demonstrate all 5 threat scenarios during a viva:

| Attack Mode | Command | What It Does Inside MongoDB | Detection Result |
|---|---|---|---|
| **Raw Edit** | `node scripts/attack.js edit` | Runs `events.updateOne({ recordId: 'demo-co/FO-04/vm-dev-02', seq: 1 }, { $set: { 'payload.monthlySaving': 9999 } })` without touching hashes. | **Layer 1** (`BAD_HASH`) + **Layer 2** (`MODIFIED`) + **Monitor Alert** |
| **Smart Insider Edit** | `node scripts/attack.js edit-smart` | Edits `monthlySaving` to `9999` **AND recomputes every `entryHash` and `prevHash` in the chain**. | **Layer 1 is FOOLED (0 chain issues)** — **ONLY Layer 2 Witness catches `MODIFIED`!** |
| **Delete Last Event** | `node scripts/attack.js delete-last` | Deletes `demo-co/FO-02/account-budget` (`seq: 1`) from the tail of its chain. | **Layer 1 is FOOLED** — **Layer 2 Witness catches `MISSING`!** + **Monitor Alert** |
| **Forged Event** | `node scripts/attack.js insert-fake` | Inserts a fake `FINDING_FIXED` event (`demo-co/FO-99/fake-saving`) into a sealed minute. | **Layer 2 Witness catches `EXTRA`!** |
| **Ransomware Wipe** | `node scripts/attack.js wipe` | Runs `events.deleteMany({})` — wipes the entire ledger. | **Layer 2 catches all events `MISSING`** + **Monitor Alert** |

**Detect & Recover immediately after any attack:**
```powershell
node scripts/verify.js     # Or click "Verify now" in Ledger Integrity -> red TAMPER DETECTED
node scripts/recover.js    # Or click "Restore verified copies" -> green ALL OK!
```

---

## 5. Way 2 — Manual Unauthorized Changes (`mongosh` & MongoDB Compass)

To prove to your instructor that detection is **100% genuine and not scripted**, invite them to modify MongoDB directly using **`mongosh`** or **MongoDB Compass**!

### A. Manual `mongosh` Queries
Connect to the primary (`mongosh "mongodb://localhost:27017/chainvault_finops"`) and run any query below:

```js
// 1. Raw field tampering (caught by Layer 1 BAD_HASH + Layer 2 MODIFIED + Change-Stream Monitor)
db.events.updateOne(
  { recordId: "demo-co/FO-04/vm-dev-02", seq: 1 },
  { $set: { "payload.monthlySaving": 0 } }
)

// 2. Silent deletion of a finding event (caught by Layer 2 MISSING + Change-Stream Monitor)
db.events.deleteOne({ recordId: "demo-co/FO-02/account-budget", seq: 1 })

// 3. Tampering with a sealed Merkle batch directly in MongoDB (caught by External Witness!)
db.batches.updateOne({}, { $set: { root: "0".repeat(64) } })

// 4. Ransomware full collection wipe (caught by Layer 2 MISSING + Change-Stream Monitor)
db.events.deleteMany({})
```

### B. Manual Editing in MongoDB Compass (GUI)
1. Open **MongoDB Compass** and connect to `mongodb://localhost:27017`.
2. Open database **`chainvault_finops`** -> collection **`events`**.
3. Hover over any document, click the **pencil (Edit)** icon, change `payload.monthlySaving` or `payload.detail`, and click **Update**.
4. Switch back to **ChainVault FinOps -> Ledger Integrity** and click **Verify now** -> the exact tampered `recordId`, `seq`, expected hash, and found hash appear immediately!

---

## 6. Way 3 — Real-Time Monitor, Full Story Script & Automated Test Suite

1. **Full Automated Story (Zero Setup):**
   - `npm run demo:fake` — runs data load -> scans -> fixes -> sealing -> **smart-edit & ransomware wipe attacks** -> verification -> surgical recovery in-memory (no MongoDB required).
   - `npm run demo --pause` — runs the same interactive story step-by-step on your real 4-node replica set (pauses between steps for viva narration).
2. **Automated Integrity Test Suite (`npm test`):**
   - Runs **50 automated tests**, including **14 dedicated tamper & recovery tests** in `test/integrity.test.js` (raw edit, smart re-hash edit, tail delete, forged insert, tampered batch, witness-down handling, witness immutability `409`, Merkle inclusion proof, ransomware wipe recovery, 120s delayed-replica surgical recovery, poisoned-backup refusal, and change-stream monitor alerting).

---

## 7. Live Screenshots: Detection, Surgical Recovery & Hash Chain

### A. Smart-Edit Insider Attack Caught by Layer 2 Witness
![Integrity Page showing TAMPER DETECTED after Smart-Edit Attack](screenshots/12_integrity_tamper_detected.png)
Notice **Layer 1: 0 issues** (the attacker recomputed every hash in MongoDB!), yet **Layer 2** caught `MODIFIED` on `demo-co/FO-04/vm-dev-02` (`seq 1` & `seq 2`) with exact expected vs. found SHA-256 fingerprints because the external Witness anchor cannot be rewritten.

### B. One-Click Surgical Recovery & Verified Merkle Inclusion Proof
![Integrity Page restored to ALL OK with PROVEN Merkle Inclusion Proof](screenshots/13_integrity_recovered_proven.png)
After clicking **Restore verified copies**, damaged documents are moved to `quarantine`, verified clean copies are restored, `findings_current` is rebuilt, verification returns green **`✔ All checks passed`**, and the **Merkle Inclusion Proof** verifies `demo-co/scan #1` directly against the Witness root (`PROVEN`).

### C. Per-Record Cryptographic Hash Chain (`#/history`)
![Finding Hash-Chain History showing linked SHA-256 events](screenshots/14_finding_hash_history.png)
Shows each event (`seq 1 FINDING_RAISED` -> `seq 2 FINDING_FIXED`) linked via `prevHash -> entryHash` with `OK` status pills and the denormalized snapshot payload.

---

## 8. Quick Viva Q&A Cheat Sheet

| Question | Crisp Answer |
|---|---|
| **Why do you need Layer 2 if Layer 1 already uses SHA-256 hashes?** | A rogue admin with DB write access can edit an event *and* recompute every hash after it (`attack.js edit-smart`), or delete the last event (`delete-last`). Layer 1 sees 0 issues, but Layer 2's external Witness immediately flags `MODIFIED` / `MISSING`. |
| **Can the attacker also overwrite the Witness?** | No — the Witness runs as a separate process with its own append-only file, separate write/read Bearer tokens, and returns `409 Conflict` if anyone attempts to overwrite an existing minute anchor. |
| **How does Change-Stream detection differ from `verify.js`?** | Change Streams (`runMonitor.js`) detect unauthorized `update`/`delete` **in real time** (milliseconds) as soon as the write hits the oplog; `verify.js` provides **cryptographic proof** of full historical integrity even if the monitor was offline. |
| **What if an attacker poisons the backup folder before recovery?** | `backup.js` writes a SHA-256 manifest (`checkBackup()`), AND `recovery.js` verifies every candidate document's Merkle root against the Witness before restoring — poisoned backups are rejected. |
| **Why is the 4th replica-set node hidden, non-voting, and delayed by 120s?** | Being delayed 120s gives a 2-minute "time machine" of clean data for surgical recovery; being `votes: 0, priority: 0, hidden: true` ensures it never slows down `w: majority` writes, never serves client reads, and never participates in failover elections. |
