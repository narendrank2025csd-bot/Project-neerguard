# PROJECT NEERGUARD

Intelligent water-management and water-loss prevention platform for Tamil Nadu.

> **Current Status:** Stages 1–5 completed (live PostgreSQL validation pending local DB; live Firebase validation pending `VITE_FIREBASE_*` / `FIREBASE_PROJECT_ID`). Stage 6 Government Command Centre implemented end-to-end (`command-centre` repository, deterministic aggregation service, RBAC/scope-guarded REST API, Recharts executive UI, EN/TA translations, unit/integration/UI tests). Stages 7–15 are not yet implemented.

## Architecture Overview

- **Frontend (`src/`):** React 19, TypeScript, Vite, Tailwind CSS v4, Radix UI accessible primitives, Recharts data visualisations, semantic design tokens (`src/styles/tokens.css`), role-aware `AppLayout` shell, Stage 6 `CommandCentreView`, EN/TA centralised i18n, Firebase Client Auth with `inMemoryPersistence`
- **Backend (`server/`, `server.ts`):** Node.js 22, Express, TypeScript, Zod, Helmet, CORS, rate limiting, Firebase Admin token verification, strict RBAC & jurisdiction isolation
- **Database (`server/db/`):** PostgreSQL 15+ + optional PostGIS (`SRID 4326`), Drizzle ORM, 29 tables across 10 domain schema modules, 4 checksum-verified SQL migrations (`0000`–`0003`), append-only hash-chained audit repository, idempotent telemetry ingestion repository, and deterministic `SYNTH-TN-DEMO-V1` Tamil Nadu seed
- **Shared (`shared/`):** Framework-agnostic enums, RBAC permission matrix, strict auth schemas, provenance definitions, deterministic IWA water-balance engine (`IWA-TS-1.0.0`), and role-authorised finite state machines
- **Docs (`docs/`):** Finalized specifications (`ARCHITECTURE.md`, `DATABASE.md`, `WATER_ACCOUNTING.md`, `WORKFLOWS_AND_SECURITY.md`, `API_V1.md`, `DESIGN_SYSTEM.md`)
- **Tests (`tests/`):** Vitest unit/component tests (Node + React Testing Library/jsdom) + Supertest API & mocked Auth/RBAC tests + guarded live PostgreSQL integration tests

## Local Development Commands

```bash
npm install              # Install dependencies
npm run dev              # Start Express + Vite dev server on http://localhost:3000
npm run db:migrate       # Apply ordered SQL migrations (requires local PostgreSQL 15+)
npm run db:seed          # Load idempotent SYNTH-TN-DEMO-V1 dataset
npm run db:reset:dev     # Reset local dev schema (refuses production/remote hosts)
npm run test             # Run unit + integration tests (DB suite skips if SQL_* unset)
npm run test:unit        # Run pure unit tests without a database
npm run test:integration # Run API & live PostgreSQL integration tests
npm run typecheck        # TypeScript check (tsc --noEmit)
npm run lint             # TypeScript lint/syntax check
npm run build            # Production client build (dist/)
```

## Environment & Cost Safety

Copy `.env.example` to `.env` for local configuration. No cloud resources, paid services, or API keys are provisioned automatically. See `docs/ARCHITECTURE.md` for external credential requirements for upcoming stages.

## Data Provenance Notice

NEERGUARD strictly separates:
1. Synthetic development data (`SYNTHETIC_DEMO`)
2. Manually entered data (`MANUAL_ENTRY`)
3. Imported operational data (`IMPORTED_OPERATIONAL`)
4. Sensor/IoT data (`SENSOR_IOT`)

Synthetic datasets must never be represented as actual government infrastructure or live operational measurements.
