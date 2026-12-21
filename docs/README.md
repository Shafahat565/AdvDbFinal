# ChainVault FinOps — Complete Project & CSC316 ADB Study Guide

Welcome to the `docs/` guide suite for **ChainVault FinOps** (MERN-stack Cloud FinOps Checker on a Tamper-Evident MongoDB Database — CSC316 Advanced Database Systems).

---

## Reading Roadmap

| # | Guide | What You Will Learn |
|---|---|---|
| **01** | [01_PROJECT_OVERVIEW_AND_FEATURES.md](./01_PROJECT_OVERVIEW_AND_FEATURES.md) | The problem & project idea, real-world usefulness, end-to-end working, all **8 FinOps rules**, all **7 React views**, and **RBAC** roles. |
| **02** | [02_VISUAL_ARCHITECTURE_AND_DIAGRAMS.md](./02_VISUAL_ARCHITECTURE_AND_DIAGRAMS.md) | **7 Mermaid visual diagrams & mindmaps**: Concept Mindmap, Full MERN + Replica Set + Witness Architecture, 14-Collection ER Diagram, Scan ACID Transaction Sequence, Two-Layer Tamper Detection & Recovery Flow, Lab 10 OCC Sequence, and Lab 11 Failover State Machine. |
| **03** | [03_FILE_BY_FILE_GUIDE_AND_CONTRIBUTING.md](./03_FILE_BY_FILE_GUIDE_AND_CONTRIBUTING.md) | Complete **file-by-file walkthrough** of `server/`, `server/finops/`, `server/integrity/`, `client/`, `witness/`, `scripts/`, and `test/`, plus how to extend/contribute cleanly. |
| **04** | [04_SETUP_RUN_AND_TESTING_GUIDE.md](./04_SETUP_RUN_AND_TESTING_GUIDE.md) | **Step-by-step running instructions** for Mode A (Instant Zero-MongoDB) and Mode B (Full 4-Node Replica Set + Witness), the **5-Minute Viva Live Demo Script**, all **47 automated tests** explained, and troubleshooting. |
| **05** | [05_BUTTON_FUNCTION_QUERY_LAB_MAP.md](./05_BUTTON_FUNCTION_QUERY_LAB_MAP.md) | **Deep-Dive Viva Master Map:** Every UI screen/button -> HTTP API -> JS Function -> Exact MongoDB `mongosh` Query -> Index -> **CSC316 Lab (1, 3, 4, 5, 10, 11)** + exact explanations. |
| **06** | [06_VISUAL_PROJECT_WALKTHROUGH.md](./06_VISUAL_PROJECT_WALKTHROUGH.md) | **Complete Visual Project Walkthrough (14 Live Screenshots):** Step-by-step screenshots of every feature, live free-API offers, dark mode, Lab 1–11 demos, `E11000`, OCC `409`, smart-edit tamper detection, surgical recovery & Merkle proofs. |
| **Draw.io** | [ChainVault_FinOps_Architecture.drawio](./ChainVault_FinOps_Architecture.drawio) | Editable full multi-layer enterprise architecture diagram (open in draw.io / diagrams.net). |
| **PDF** | [ChainVault_FinOps_Complete_Guide.pdf](./ChainVault_FinOps_Complete_Guide.pdf) | All 6 guides + Draw.io architecture + 9 Mermaid diagrams + 14 live screenshots combined in one publication-quality PDF. |

---

## 30-Second Quick Start

```powershell
cd "C:\Users\shafa\Desktop\Uni\7th Sem\1AdvDatabase system\Projects\chainvault-finops"
npm test                  # Verify all 47 automated tests pass (no MongoDB required)
npm run labs:demo:fake    # Print every Lab 1, 3, 4, 5, 10, 11 query & output in terminal
npm run dev:fake          # Open http://127.0.0.1:5000 (sign in: admin / admin123)
```

For the full 4-node MongoDB replica set + independent witness demo, follow [04_SETUP_RUN_AND_TESTING_GUIDE.md](./04_SETUP_RUN_AND_TESTING_GUIDE.md#3-mode-b--full-4-node-mongodb-replica-set-recommended-for-viva).
