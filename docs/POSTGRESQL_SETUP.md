# PostgreSQL Setup & Persistence Guide — PROJECT NEERGUARD

This guide covers configuring a **developer-managed** or **optional local** PostgreSQL instance for persistent citizen complaints, infrastructure records, data imports, and the Tamil Nadu administrative directory.

> **Important boundary:** AI Studio does not include a built-in PostgreSQL server. Do **not** provision paid cloud databases unless explicitly approved. When PostgreSQL variables are blank or unreachable, PROJECT NEERGUARD runs in **`UNCONFIGURED_FAIL_CLOSED`** mode:
> - Citizen complaint submissions return **`503 DATABASE_NOT_CONFIGURED`**.
> - The UI disables complaint submission and never generates fake tracking numbers or silent in-memory fallbacks.

## 1. Required Environment Variables

Configure these **server-side only** (never prefix with `VITE_`, never commit `.env` to Git):

| Variable | Format | Required at Runtime | Purpose |
| :--- | :--- | :---: | :--- |
| `SQL_HOST` | Hostname or IP (e.g. `127.0.0.1` or managed host) | Yes | PostgreSQL server host |
| `SQL_PORT` | Integer `1–65535` (default `5432`) | Optional | PostgreSQL port |
| `SQL_DB_NAME` | Identifier (e.g. `neerguard_dev`) | Yes | Database name |
| `SQL_USER` | Least-privilege role (e.g. `neerguard_app`) | Yes | Runtime app user (DML only) |
| `SQL_PASSWORD` | Secret string | Yes | Runtime user password |
| `SQL_SSL` | `'true'` or `'false'` (default `'false'`) | Optional | Enforce TLS (`rejectUnauthorized: true`) for managed DBs |
| `SQL_POOL_MAX` | Integer `1–50` (default `10`) | Optional | Pool connection limit |
| `SQL_ADMIN_USER` | Privileged role (e.g. `postgres`) | Migrations only | Used only by `npm run db:migrate` / directory sync |
| `SQL_ADMIN_PASSWORD` | Secret string | Migrations only | Migration user password |
| `ENABLE_IN_MEMORY_DEMO` | `'false'` (forced `false` in `production`) | Optional | Must remain `false` for real operational use |

In hosted environments, inject secrets via your platform's secret manager rather than `.env` files.

## 2. Optional Local PostgreSQL Quick Setup

1. Install PostgreSQL 15+ (PostGIS optional — the app runs cleanly without PostGIS using GeoJSON/`lat`/`lng` fallback).
2. Create the database and a least-privilege runtime role:
   ```sql
   CREATE DATABASE neerguard_dev;
   CREATE ROLE neerguard_app WITH LOGIN PASSWORD '<replace_with_strong_local_password>';
   ```
3. Copy `.env.example` to `.env` and fill in `SQL_*` and `SQL_ADMIN_*`.

## 3. Apply Migrations `0000`–`0011` in Order

Migrations are immutable, SHA-256 checksummed, and applied lexically in individual transactions:

```bash
npm run db:migrate
```

Ordered sequence:
1. `0000_initial_schema.sql`
2. `0001_postgis_optional.sql`
3. `0002_audit_immutability.sql`
4. `0003_account_status_lifecycle.sql`
5. `0004_water_intelligence_schema.sql`
6. `0005_leakage_intelligence_schema.sql`
7. `0006_geographic_geometry_backfill.sql`
8. `0007_citizen_complaints_schema.sql`
9. `0008_infrastructure_intelligence_schema.sql`
10. `0009_data_imports_schema.sql`
11. `0010_unified_provenance_taxonomy.sql`
12. `0011_tn_admin_directory_and_complaint_locations.sql`

> **Note on existing `citizen_complaints.district_id` FK:** Migration `0007` links `citizen_complaints.district_id` to `districts(id)`. Migration `0011` preserves that constraint untouched and adds `tn_admin_districts`, `tn_local_bodies`, and nullable structured columns (`local_body_id`, `local_body_type`, `urban_rural`, `subdivision_id`, `ward_id`, `ward_label`, `locality_id`, `manual_locality`, `address_landmark`). Before accepting live citizen complaints for all 38 districts in PostgreSQL, ensure corresponding authoritative district rows exist in `districts` (without fabricating coordinates) or run an approved future migration relaxing `district_id` to reference `tn_admin_districts`.

## 4. Sync the Verified Tamil Nadu Administrative Directory

After migrations complete, load the verified 38 districts, 25 municipal corporations, and 37 district panchayats idempotently:

```bash
npx tsx server/db/scripts/sync-admin-directory.ts
```

## 5. Verify Database Health (Safe Diagnostics)

Call:
```http
GET /api/v1/health/db
```

Expected healthy response:
- `configured: true`
- `reachable: true`
- `complaintsSchemaReady: true`
- `infrastructureSchemaReady: true`
- `dataImportsSchemaReady: true`
- `directorySchemaReady: true`
- `diagnosticCode: "OK"`

The endpoint never returns hostnames, passwords, connection strings, or internal stack traces.

## 6. Verify Complaint Persistence Across Restarts

1. Start the server with live `SQL_*` configured and `ENABLE_IN_MEMORY_DEMO=false`.
2. Submit a complaint via `POST /api/v1/public/complaints` with a valid `districtCode` (e.g. `TN-CHE`) and optional `localBodyId` (e.g. `TN-CORP-CHE`).
3. Confirm `201 Created` returns a database-generated sequence reference (`NG-TN-YYYY-NNNN`) and `dataOrigin: "MANUAL_ENTRY"`.
4. Restart the Node server process.
5. Call `GET /api/v1/public/complaints/<REF>` and verify the complaint, public updates, and structured location IDs are returned identically.
6. Run the live PostgreSQL integration suite:
   ```bash
   npm run test:integration
   ```
   (`tests/integration/db/postgres.integration.test.ts` runs automatically when `SQL_*` variables are set and skips cleanly when unset.)
