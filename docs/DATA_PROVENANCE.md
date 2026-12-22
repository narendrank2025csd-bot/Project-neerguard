# Data Provenance Taxonomy & Integrity Policy (Stage 15A)

NEERGUARD strictly separates **where data came from** (`dataOrigin` / `dataSource`), **whether it has been verified** (`verificationStatus`), and **whether a live stream is connected** (`connectivityStatus`). Synthetic demonstration data must never be represented as genuine government or operational measurements.

## 1. Canonical Unified Data Origins (`UNIFIED_DATA_ORIGINS`)

| Classification | Meaning | Default `verificationStatus` | Default `connectivityStatus` |
| --- | --- | --- | --- |
| `SYNTHETIC_DEMO` | Deterministic development/testing fixtures generated strictly when `ENABLE_IN_MEMORY_DEMO=true` and `NODE_ENV !== 'production'`. | `UNVERIFIED` | `NOT_CONNECTED` |
| `MANUAL_ENTRY` | Direct record entry by an authorised officer (field staff, engineer, operator). | `UNVERIFIED` | `NOT_CONNECTED` |
| `IMPORTED_UNVERIFIED` | Default classification for uploaded CSV/batch datasets prior to authorised verification. | `UNVERIFIED` | `NOT_CONNECTED` |
| `VERIFIED_IMPORT` | Batch-imported dataset that has passed an authorised verification workflow (e.g. separation-of-duties review). | `VERIFIED` | `NOT_CONNECTED` |
| `LIVE_OPERATIONAL` | Authoritative, verified live operational telemetry from a connected utility feed. | `VERIFIED` | `CONNECTED` |
| `SENSOR_IOT` | Readings emitted by field meters/sensors whose live operational status is not automatically assumed. | `UNVERIFIED` | `UNKNOWN` |

## 2. Orthogonal Status Axes

- **`verificationStatus`**: `UNVERIFIED` | `PENDING_VERIFICATION` | `VERIFIED` | `REJECTED`
- **`connectivityStatus`**: `CONNECTED` | `DISCONNECTED` | `UNKNOWN` | `NOT_CONNECTED`
- **`observationMethod`**: `SYNTHETIC_GENERATOR` | `MANUAL_STAFF_GAUGE` | `MANUAL_ENTRY` | `CSV_BATCH_IMPORT` | `AUTOMATED_TELEMETRY` | `API_SYNC` | `UNKNOWN`

## 3. Backward-Compatible Legacy Mappings (Non-Promoting)

Legacy `DATA_ORIGINS` (`IMPORTED_OPERATIONAL`, `SENSOR_IOT`, etc.) are retained for existing Stage 0–9 PostgreSQL columns and historical records. They are mapped explicitly without auto-promotion:

- `IMPORTED_OPERATIONAL` -> **`IMPORTED_UNVERIFIED`** (`verificationStatus: 'UNVERIFIED'`, `connectivityStatus: 'NOT_CONNECTED'`). It is **never** automatically promoted to `VERIFIED_IMPORT`.
- `SENSOR_IOT` -> **`SENSOR_IOT`** (`verificationStatus: 'UNVERIFIED'`, `connectivityStatus: 'UNKNOWN'`). It is **never** automatically promoted to `LIVE_OPERATIONAL`.
- `SYNTHETIC_DEMO` -> **`SYNTHETIC_DEMO`** (`verificationStatus: 'UNVERIFIED'`, `connectivityStatus: 'NOT_CONNECTED'`).

Use `mapLegacyDataOrigin()` and `mapLegacyInfraDataSource()` from `shared/provenance.ts`.

## 4. Provenance Transition Rules

Enforced by `isProvenanceTransitionAllowed(from, to, { authorisedVerification })`:

1. `SYNTHETIC_DEMO` **cannot** transition to any non-synthetic origin under any circumstances.
2. No non-synthetic origin can silently transition to `SYNTHETIC_DEMO`.
3. `IMPORTED_UNVERIFIED` -> `VERIFIED_IMPORT` requires `authorisedVerification: true`.
4. `MANUAL_ENTRY` -> `VERIFIED_IMPORT` requires `authorisedVerification: true`.
5. `SENSOR_IOT` -> `LIVE_OPERATIONAL` requires `authorisedVerification: true`.
6. Reservoir observations marked `SYNTHETIC_DEMO` cannot carry `dataQuality: 'MEASURED'` or `verificationStatus: 'VERIFIED'` without explicit non-synthetic verification. A PostgreSQL `CHECK` constraint (`chk_reservoir_obs_no_verified_synthetic`) reinforces this in migration `0010_unified_provenance_taxonomy.sql`.

## 5. Demonstration Mode Isolation

- Single environment flag: `ENABLE_IN_MEMORY_DEMO` (default: `false`).
- When `NODE_ENV === 'production'`, demonstration mode is unconditionally disabled regardless of environment flag values.
- Unconfigured environments (`SQL_*` unset and demo disabled) fail closed with `UNCONFIGURED_FAIL_CLOSED` and HTTP `503 DATABASE_NOT_CONFIGURED` on database-backed endpoints.
- Authorised administrators with `SETTINGS_MANAGE` permission can inspect the active mode via `GET /api/v1/admin/system/data-mode`.

## 6. Tamil Nadu District Master Reference

Operational validation uses `shared/tn-districts.ts` covering all 38 Tamil Nadu revenue districts (`code`, `nameEn`, `nameTa`).

- **Source**: Tamil Nadu Revenue Department administrative district list (38 revenue districts)
- **Version**: `1.0.0`
- **Effective Date**: `2026-01-01`
- **Verification Status**: `PENDING_OFFICIAL_SYNC` (pending synchronization with official Gazette / LGD codes)
- **Maintenance**: Contains zero water supply, storage, population, or schedule metrics. Operational services must never import `server/db/seed/districts.ts` (`SEED_DISTRICTS`).
