# 02. Visual Architecture, Mindmaps, Data Models & Sequence Diagrams

> All diagrams below use standard **Mermaid** syntax (supported natively in VS Code Markdown Preview, GitHub, GitLab, and Antigravity).

---

## 1. Complete Project Mindmap (Concept Hierarchy)

```mermaid
flowchart LR
    ROOT["ChainVault FinOps\n(MERN + Tamper-Evident MongoDB)"]

    ROOT --> FINOPS["FinOps Domain\n(Cloud Cost Governance)"]
    ROOT --> LABS["CSC316 MongoDB Labs\n(Labs 1, 3, 4, 5, 10, 11)"]
    ROOT --> INTEGRITY["2-Layer Integrity\n& Surgical Recovery"]
    ROOT --> APP["MERN Web App\n& CLI Toolkit"]

    FINOPS --> F1["8 Automated Rules\n(FO-01 to FO-08)"]
    FINOPS --> F2["Health Score (0-100)\n& Monthly Savings"]
    FINOPS --> F3["Aggregation Analytics\n($match, $group, $lookup)"]

    LABS --> L1["Lab 1: CRUD +\nPreview-Before-Delete"]
    LABS --> L3["Lab 3: Dot Notation, $in/$all/$size,\n$elemMatch, $exists, $type, Sort/Limit"]
    LABS --> L4["Lab 4: 1:1 Embed, 1:N Ref,\nM:N Junction + E11000 Unique Index"]
    LABS --> L5["Lab 5: Denormalization, Bucket,\nComputed Pipeline, Subset View"]
    LABS --> L10["Lab 10: ACID Tx, Atomic $inc+$gte,\nOCC version Field (409 Conflict)"]
    LABS --> L11["Lab 11: 4-Node Replica Set, Oplog,\nreadPref, rs.stepDown, CAP (CP vs AP)"]

    INTEGRITY --> I1["Layer 1: Per-Record\nSHA-256 Hash Chain"]
    INTEGRITY --> I2["Layer 2: Minute Merkle Batches\n+ Independent Witness Server"]
    INTEGRITY --> I3["Change-Stream Monitor\n+ Delayed Replica & Backup Recovery"]

    APP --> A1["7 React Views +\nLive MongoDB Query Box"]
    APP --> A2["RBAC + HMAC Cookies\n+ CSRF Protection"]
    APP --> A3["47 Automated Tests +\nCLI Demo & Lab Scripts"]
```

---

## 2. Full System Architecture (MERN + 4-Node Replica Set + Witness)

```mermaid
flowchart TB
    USER["Browser\nReact 18 SPA (7 Views)"] -->|"HTTP JSON + Cookie + CSRF"| EXPRESS["Express Server\nserver/app.js (port 5000)"]
    EXPRESS --> API["Framework-Independent API\nserver/api.js"]
    API --> FIN["FinOps Engine\nrules.js, scanner.js,\nanalytics.js, labPatterns.js"]
    API --> INT["Integrity Engine\nsealer.js, verifier.js,\nbackup.js, recovery.js"]
    API --> LED["Ledger Core\nledger.js, hashing.js, schema.js"]

    FIN --> STORE["Store (server/db.js)\nw: majority / readConcern: majority"]
    INT --> STORE
    LED --> STORE

    subgraph RS["MongoDB Replica Set rs0 (4 Nodes)"]
        P["Node 1 :27017\nPRIMARY (votes:1, prio:2)"]
        S1["Node 2 :27018\nSECONDARY (votes:1)"]
        S2["Node 3 :27019\nSECONDARY (votes:1)"]
        DEL["Node 4 :27020\nHIDDEN DELAYED 120s\n(votes:0, prio:0)"]
        P -->|"Async Oplog"| S1
        P -->|"Async Oplog"| S2
        P -->|"Delayed Oplog (120s)"| DEL
    end

    STORE -->|"Writes & Majority Reads"| P
    STORE -.->|"Optional secondaryPreferred"| S1

    INT -->|"POST /anchor (Bearer Token)\nGET /anchor/:bucket"| WIT["Independent Witness Server\nwitness/witnessServer.js (:9100)\nAppend-Only Disk Store + HMAC Receipts"]
    MON["Change-Stream Monitor\nscripts/runMonitor.js"] -->|"watch(events)"| P
    MON -->|"Critical Alert on update/delete"| P
    REC["Surgical Recovery\nrecovery.js"] -.->|"Clean Copy"| DEL
    REC -.->|"Clean Copy"| BAK["Verified JSON Backups\nbackups/"]
```

---

## 3. MongoDB Data Model (ER Diagram — All 14 Collections)

```mermaid
erDiagram
    RESOURCES ||--o{ COST_ITEMS : "1:N referenced (resourceId)"
    RESOURCES ||--o{ METRIC_BUCKETS : "1:N Lab 5 Bucket (resourceId+day+bucketNo)"
    RESOURCES ||--o{ POLICY_ASSIGNMENTS : "M:N Lab 4 Junction"
    FINOPS_POLICIES ||--o{ POLICY_ASSIGNMENTS : "M:N Lab 4 Junction"
    EVENTS ||--o{ FINDINGS_CURRENT : "materialized cache (recordId)"
    EVENTS }o--|| BATCHES : "sealed per minute (bucket)"
    BATCHES ||--|| RECEIPTS : "witness signature (bucket)"
    BUDGETS ||--|| PROJECT_STATS : "Lab 5 Computed KPIs (project)"
    PROJECT_STATS ||--|| DASHBOARD_VIEWS : "Lab 5 Subset Top-5 (project)"

    RESOURCES {
        string resourceId PK "unique uq_resource"
        string project
        string type "vm|disk|snapshot|bucket|lb"
        object tags "nested: owner, env, project"
        object ownerProfile "1:1 embedded: team, email, region"
        array complianceTags "multikey index: encrypted, backup..."
        array checkHistory "array of objects for $elemMatch"
        number avgCpu7d
        number peakCpu7d
    }
    COST_ITEMS {
        string date
        string month
        string resourceId FK
        string service
        string project
        number costUSD
    }
    BUDGETS {
        string project PK "unique uq_project"
        number monthlyBudget
        number alertThreshold
        number availableReserve "Lab 10 atomic $gte+$inc"
        number allocatedTotal
        int version "Lab 10 OCC version"
    }
    FINOPS_POLICIES {
        string policyCode PK "unique uq_policy_code"
        string title
        string stage
    }
    POLICY_ASSIGNMENTS {
        string resourceId FK "compound unique"
        string policyCode FK "compound unique"
        string quarter "compound unique (E11000)"
        string priority
        string assignedBy
    }
    METRIC_BUCKETS {
        string resourceId
        string day
        int bucketNo "rolls over at count=5"
        array readings "time, cpuPct, costRate"
        int count
    }
    PROJECT_STATS {
        string project PK "Lab 5 Computed"
        int totalScans
        number scoreSum
        number avgScore "atomic pipeline update"
    }
    DASHBOARD_VIEWS {
        string project PK "Lab 5 Subset"
        int latestScore
        array topFindings "max 5 priority findings"
    }
    EVENTS {
        string recordId "uq_record_seq"
        int seq "1, 2, 3..."
        string type "RAISED|FIXED|REOPENED|SCAN_DONE"
        object payload "includes ruleTitleSnapshot"
        string bucket "YYYY-MM-DDTHH:MM"
        string prevHash "SHA-256"
        string entryHash "SHA-256"
    }
    BATCHES {
        string bucket PK "uq_bucket"
        int count
        string root "Merkle Root SHA-256"
        string prevBatchHash
        string batchHash
    }
    RECEIPTS {
        string bucket PK
        string batchHash
        string signature "HMAC-SHA256 from Witness"
    }
```

---

## 4. FinOps Scan ACID Transaction Sequence (Lab 5 + Lab 10)

```mermaid
sequenceDiagram
    actor Analyst
    participant API as server/api.js
    participant Scan as finops/scanner.js
    participant Tx as MongoDB ACID Transaction (snapshot + w:majority)

    Analyst->>API: POST /api/action/scan
    API->>Scan: runScan(store, "demo-co", "analyst")
    Scan->>Tx: Read resources, budgets, dailyTotals, monthlyCost
    Scan->>Scan: Evaluate 8 FinOps rules & compute health score
    Scan->>Tx: START TRANSACTION (snapshot, w:majority)
    loop For each failing or newly fixed rule
        Scan->>Tx: appendEvent() -> events.insertOne (with ruleTitleSnapshot)
        Scan->>Tx: findings_current.replaceOne / updateOne
    end
    Scan->>Tx: appendEvent() -> SCAN_DONE summary
    Scan->>Tx: project_stats.updateOne (Lab 5 atomic pipeline: totalScans, scoreSum, avgScore)
    Scan->>Tx: dashboard_views.replaceOne (Lab 5 Subset: top 5 findings)
    alt All operations succeed
        Tx-->>Scan: COMMIT (all-or-nothing)
        Scan-->>API: { scanNo, score, open, raised, fixed }
    else Any error occurs
        Tx-->>Scan: ABORT & ROLLBACK (zero partial writes)
    end
```

---

## 5. Two-Layer Tamper Evidence & Surgical Recovery Flow

```mermaid
flowchart TD
    E1["Event seq=1\nprevHash=0000..."] --> E2["Event seq=2\nprevHash=E1.hash"] --> E3["Event seq=3\nprevHash=E2.hash"]

    subgraph L1["Layer 1: Per-Record Hash Chain (Inside MongoDB)"]
        E1
        E2
        E3
    end

    E1 --> M["Merkle Tree\n(per UTC minute bucket)"]
    E2 --> M
    E3 --> M

    subgraph L2["Layer 2: External Witness Anchor (Separate Process)"]
        M --> B["batches collection\n(root + prevBatchHash + batchHash)"]
        B -->|"POST /anchor"| W["Witness Server (:9100)\nImmutable Append-Only Store"]
        W -->|"Signed HMAC Receipt"| R["receipts collection"]
    end

    ATK["Insider / Ransomware Attack\n(edit-raw / edit-smart / delete / wipe)"] -.-> L1
    ATK --> DET{"verifier.verifyAll()"}
    DET -->|"Layer 1 catches"| C1["BAD_HASH / BROKEN_LINK / GAP"]
    DET -->|"Layer 2 Witness catches\neven smart re-hashers!"| C2["WITNESS_MISMATCH / MISSING_EVENTS / BATCH_TAMPERED"]

    C1 --> REC["Surgical Recovery (recovery.js)"]
    C2 --> REC
    REC --> Q["Move damaged docs\nto quarantine"]
    REC --> SRC["Fetch verified clean docs from\nBackup OR 120s Delayed Replica (:27020)"]
    SRC --> REB["Restore only damaged records +\nrebuildFindingsCurrent()"]
    REB --> OK["Re-verify -> ALL OK"]
```

---

## 6. Lab 10 Concurrency: Optimistic Concurrency Control (OCC) & Atomic Reserve

```mermaid
sequenceDiagram
    actor AnalystA as Analyst A
    participant DB as MongoDB (budgets)
    actor AnalystB as Analyst B

    AnalystA->>DB: Read budget -> { monthlyBudget: 1400, version: 1 }
    AnalystB->>DB: Read budget -> { monthlyBudget: 1400, version: 1 }

    AnalystA->>DB: updateOne({ project:"demo-co", version:1 }, { $set:{monthlyBudget:1500}, $inc:{version:1} })
    DB-->>AnalystA: matchedCount: 1, modifiedCount: 1 -> HTTP 200 (version is now 2)

    AnalystB->>DB: updateOne({ project:"demo-co", version:1 }, { $set:{monthlyBudget:1600}, $inc:{version:1} })
    DB-->>AnalystB: matchedCount: 0, modifiedCount: 0 -> HTTP 409 OCC Conflict!
    Note over AnalystB: No locks held! Analyst B re-reads version 2 and retries cleanly.
```

---

## 7. Lab 11 Replica Set Failover (`rs.stepDown`) & CAP Trade-off

```mermaid
flowchart LR
    N["Normal Operation\n27017 PRIMARY + 27018/27019 SECONDARY\n(27020 Hidden Delayed 120s, votes=0)"]
    -->|"node scripts/replset.js stepdown\nreplSetStepDown(60)"| S["27017 Steps Down\nIneligible for 60s"]
    -->|"Majority Election\n(2 of 3 voting nodes)"| E["New Primary Elected\n27018 or 27019 becomes PRIMARY"]
    -->|"Writes Resume\n27017 rejoins as SECONDARY"| N
```

| Workload | MongoDB Setting | CAP Classification | Behavior During Network Partition |
|---|---|---|---|
| **Ledger (`events`, `batches`, `receipts`) & `budgets`** | `writeConcern: { w: 'majority' }`, `readConcern: { level: 'majority' }`, `snapshot` transactions | **CP (Consistency + Partition Tolerance)** | Refuses writes on minority side so no split-brain or lost updates ever happen (like banking). |
| **Optional Analytics Reads (`GET /api/cluster?readPref=secondaryPreferred`)** | `readPreference: 'secondaryPreferred'` | **AP-leaning (Eventual Consistency)** | Reads from secondary even if oplog lags by milliseconds, favoring read scaling and availability. |

---

## 8. Live Free-API Cloud Offers & Full Dynamic CRUD Architecture

```mermaid
flowchart LR
    subgraph EXT["Free Zero-Key Public APIs"]
        AZ["Azure Retail Prices API\nprices.azure.com"]
        FX["Open Exchange Rates\nopen.er-api.com (USD/PKR/EUR/GBP)"]
        GH["GitHub Releases API\napi.github.com (MongoDB & Docker)"]
    end

    subgraph API["ChainVault FinOps API (server/api.js)"]
        LF["liveFeeds.js\nSync + Fallback Cache"]
        LP["labPatterns.js\nFull Dynamic CRUD + QueryBox"]
    end

    subgraph DB["MongoDB Collections (15 Total)"]
        CO["cloud_offers\n(upsert, create, bookmark, apply, edit, delete)"]
        RES["resources\n(insertOne, dot-notation PATCH, delete, cleanup)"]
        POL["finops_policies + policy_assignments\n(M:N CRUD + E11000 unique index)"]
        BUD["budgets\n(atomic $inc+$gte, topUp, OCC version)"]
    end

    AZ --> LF
    FX --> LF
    GH --> LF
    LF -->|"replaceOne upsert:true"| CO
    LP --> RES
    LP --> POL
    LP --> BUD
```

---

## 9. Complete Dynamic CRUD Operations Mindmap

```mermaid
flowchart LR
    CRUD["Dynamic CRUD Across\nChainVault FinOps"]
    CRUD --> C1["Resources (resources)"]
    CRUD --> C2["Cloud Offers (cloud_offers)"]
    CRUD --> C3["Policies & M:N Links\n(finops_policies / policy_assignments)"]
    CRUD --> C4["Budgets & Telemetry\n(budgets / metric_buckets)"]

    C1 --> C1A["Create: POST /api/resources (insertOne)"]
    C1 --> C1B["Read: GET /api/resources (1-Click Lab 3 Presets)"]
    C1 --> C1C["Update: PATCH /api/resources/:id (dot-notation $set)"]
    C1 --> C1D["Delete: DELETE + Safe Preview->deleteMany"]

    C2 --> C2A["Sync Live: POST /api/offers/sync (Free APIs)"]
    C2 --> C2B["Create: POST /api/offers (Custom Deals)"]
    C2 --> C2C["Update: PATCH /api/offers/:id (Star/Apply/Edit)"]
    C2 --> C2D["Delete: DELETE /api/offers/:id"]

    C3 --> C3A["Policies: POST / PATCH / DELETE (with cascade)"]
    C3 --> C3B["Assignments: Assign (E11000 409) / Unassign"]

    C4 --> C4A["Reserve: Allocate ($gte+$inc) / Top-Up (+$inc)"]
    C4 --> C4B["OCC Budget: PATCH with expectedVersion (409)"]
    C4 --> C4C["Buckets: $push + $inc rollover at count=5"]
```

> **Draw.io Editable Source File:** The complete multi-layer enterprise architecture diagram is also included as an editable draw.io file at `docs/ChainVault_FinOps_Architecture.drawio` (open in [app.diagrams.net](https://app.diagrams.net) or VS Code Draw.io Integration).
