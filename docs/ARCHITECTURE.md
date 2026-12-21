# PROJECT NEERGUARD — Finalized System Architecture (Stage 1)

## 1. Repository Layout (Justified Adaptation)

The user prompt proposed separate `client/`, `server/`, `shared/`, `docs/`, and `tests/` directories. Because the active Vite + AI Studio runtime expects `index.html` and `/src/main.tsx` at the workspace root (and preserves `src/assets` during production builds), we adopt a **single-package modular monorepo layout** with zero duplication of `node_modules` or build tooling:

```text
/
├── index.html                    # Client HTML entry (loads /src/main.tsx)
├── server.ts                     # Unified Express + Vite dev/prod entry point (port 3000)
├── src/                          # Client frontend (React 19, TypeScript, Tailwind CSS v4)
│   ├── i18n/                     # Centralised en/ta dictionaries
│   ├── components/               # Reusable UI primitives (Stages 5+)
│   ├── features/                 # Domain modules 01–08 + Auth + Admin (Stages 4–14)
│   └── lib/                      # Typed API client & config helpers
├── server/                       # Backend modular monolith (Node.js 22, Express, TS)
│   ├── app.ts                    # Pure Express app factory (testable via Supertest)
│   ├── config/                   # Zod-validated environment & security config
│   ├── middleware/               # Request ID, Helmet/CORS/rate-limit, errors, auth hooks
│   ├── routes/v1/                # Versioned REST API routers (/api/v1/*)
│   ├── db/                       # Stage 3+: Drizzle schema, migrations, synthetic seed
│   └── services/                 # Stage 3+: Domain business logic & adapters
├── shared/                       # Shared framework-agnostic contracts
│   ├── enums.ts                  # Canonical roles, origins, severities, statuses
│   ├── api.ts                    # Typed API envelope & error structures
│   ├── provenance.ts             # Data origin & calculation basis contracts
│   ├── water-balance.ts          # Pure deterministic IWA water-balance engine
│   └── workflows.ts              # Role-authorized FSM transition rules
├── docs/                         # Finalized Stage 1 specifications
│   ├── ARCHITECTURE.md
│   ├── DATABASE.md
│   ├── WATER_ACCOUNTING.md
│   ├── WORKFLOWS_AND_SECURITY.md
│   └── API_V1.md
└── tests/
    ├── unit/                     # Vitest unit tests (water balance, workflows, provenance)
    ├── integration/              # Supertest API contract tests
    └── e2e/                      # Playwright specs (added in Stage 15)
```

## 2. Architecture Decisions & Critical Corrections

| Area | Prior Draft Issue | Resolution |
|---|---|---|
| Monorepo root | Separate `client/package.json` would break root Vite harness | Single-package root layout (`src/`, `server/`, `shared/`, `docs/`, `tests/`). |
| Telemetry uniqueness | `UNIQUE(meter_id, recorded_at, external_event_id)` allows duplicate `NULL` event IDs in PostgreSQL | Replaced with two **partial unique indexes** (one `WHERE external_event_id IS NOT NULL`, one `WHERE external_event_id IS NULL`). |
| Data provenance | Conflated source origin (`SYNTHETIC_DEMO`) with derivation (`ESTIMATED_MODEL`) | Split into two orthogonal enums: `data_origin` (`SYNTHETIC_DEMO`, `MANUAL_ENTRY`, `IMPORTED_OPERATIONAL`, `SENSOR_IOT`) and `calculation_basis` (`MEASURED`, `DERIVED_BALANCE`, `MODEL_ESTIMATE`, `INTERPOLATED`). |
| Unauthorised use formula | Previous draft multiplied `AC × factor` (invalid — unauthorized use is not a share of authorized consumption) | Replaced with explicit connection/SIV basis inputs and strict non-leakage flagging (`OVER_ACCOUNTED_SUSPECT` instead of silent zero-clamping). |
| Billing-lag adjustment | Risked double-counting inside both consumption and apparent losses | Applied **once** to compute `effective_bac_kl`; documented in `assumptions_json`. |
| Leakage confirmation & repair FSM | Missing dedicated confirmation & repair-assignment transitions | Added explicit states (`CONFIRMED_LEAK`, `REPAIR_ASSIGNED`, `REPAIR_COMPLETED`, `VERIFICATION_REJECTED`, etc.) enforced by role in `shared/workflows.ts`. |
| Audit log immutability | Policy stated in prose only | Enforced via PostgreSQL `BEFORE UPDATE OR DELETE` trigger, least-privilege role grants (`INSERT, SELECT` only), and optional `prev_hash`/`entry_hash` tamper-evidence chain. |
| Foreign key deletes | Unspecified `ON DELETE` defaults | Every FK classified explicitly (`RESTRICT` for master/business records, `SET NULL` for audit actor references, `CASCADE` only for pure assignment join tables). |
| Admin hierarchy cycles | Self-referencing `parent_id` lacked cycle guard | Added `CHECK (parent_id IS DISTINCT FROM id)`, materialized `hierarchy_path`, and cycle validation in service layer. |
| Infrastructure & cost | Prior turn anticipated Cloud SQL provisioning | Strictly local development for now; zero cloud resources provisioned, zero paid services enabled. |

## 3. Environment Reality Check (Measured)

- **Node.js:** `v22.24.0`
- **npm:** `10.9.9`
- **PostgreSQL / PostGIS / Docker in container:** Not installed locally (`NO_PSQL`, `NO_POSTGRES`, `NO_DOCKER`).
- **Configured runtime variables present:** `APP_URL`, `GEMINI_API_KEY` (unconfigured: `SQL_*`, `FIREBASE_*`).
- **Implication:** Stage 2 builds and tests the complete shared contracts, pure IWA engine, workflow FSM, Express `/api/v1` foundation, and foundation shell cleanly without external dependencies. Stage 3 SQL migrations require either a local PostgreSQL 15+ / PostGIS instance or explicit user approval for a free/hosted DB.
