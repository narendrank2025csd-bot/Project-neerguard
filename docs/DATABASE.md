# PROJECT NEERGUARD — Database Relationship & Integrity Specification (Stage 1 Final)

Target engine: **PostgreSQL 15+ with PostGIS (SRID 4326)** via **Drizzle ORM** (`drizzle-orm/pg-core`).
*Fallback:* If a target dev database lacks PostGIS privileges, indexed `lat`/`lng` + `boundary_geojson`/`geometry_geojson` columns remain authoritative for Leaflet rendering without blocking migrations.

## 1. Foreign Key Deletion Policy

| Policy | Tables / Columns | Rationale |
|---|---|---|
| `ON DELETE RESTRICT` | `utilities`, `districts`, `administrative_units`, `distribution_zones`, `pipeline_segments`, `flow_meters`, `departments`, `data_provenance_batches`, `inspections` | Prevents accidental cascading deletion of infrastructure, provenance, or maintenance history. Use `is_active = false` / `archived_at` soft-archiving instead. |
| `ON DELETE SET NULL` | `audit_logs.actor_user_id`, `users.approved_by`, `inspections.assigned_to`, `anomaly_events.triaged_by`, `system_settings.updated_by` | Preserves historical operational and audit records if a user account is deactivated or removed. |
| `ON DELETE CASCADE` | `user_zone_assignments`, `user_district_assignments`, `ai_messages` (on conversation purge only) | Pure join mappings or user-owned transient chat threads with no operational record value. |

## 2. Critical Integrity Fixes Applied

### A. Idempotent Telemetry Ingestion (Resolving Nullable `external_event_id`)
PostgreSQL treats `NULL <> NULL` in standard unique constraints. To prevent duplicate readings when `external_event_id IS NULL`, use **two partial unique indexes**:

```sql
-- 1. IoT / SCADA events with external IDs (strict event-level idempotency)
CREATE UNIQUE INDEX uq_telemetry_meter_ext_event
  ON telemetry_readings (meter_id, external_event_id)
  WHERE external_event_id IS NOT NULL;

-- 2. Manual / synthetic readings without external IDs
CREATE UNIQUE INDEX uq_telemetry_meter_window_null_ext
  ON telemetry_readings (meter_id, recorded_at, reading_window_minutes, data_origin)
  WHERE external_event_id IS NULL;

-- At least one physical measurement must be present
ALTER TABLE telemetry_readings
  ADD CONSTRAINT chk_telemetry_has_measurement
  CHECK (flow_rate_lps IS NOT NULL OR volume_kl IS NOT NULL OR pressure_bar IS NOT NULL);
```

Additional guards:
- `payload_hash TEXT` stores SHA-256 of incoming normalized reading for conflict detection (same `external_event_id` with different payload returns `409 IDEMPOTENCY_CONFLICT`).
- Partitioned by `RANGE (recorded_at)` monthly in production.

### B. Provenance & Derivation Separation
Every operational record carries:
- `data_origin` (`SYNTHETIC_DEMO` | `MANUAL_ENTRY` | `IMPORTED_OPERATIONAL` | `SENSOR_IOT`)
- `batch_id` (`FK -> data_provenance_batches.id ON DELETE RESTRICT`)
- Derived tables (`water_balance_snapshots`, `water_loss_assessments`, `predictive_risk_scores`) additionally carry `calculation_basis` (`MEASURED` | `DERIVED_BALANCE` | `MODEL_ESTIMATE` | `INTERPOLATED`).

### C. Tamil Nadu Multi-Authority Hierarchy
Supports distinct utility governance structures accurately:
- **Chennai (`CMWSSB`)**: `BOARD` → `AREA` → `DEPOT` → `DMA`
- **Coimbatore (`CCMC`)**: `CORPORATION` → `ZONE` → `WARD` → `DMA` (+ bulk link to `TWAD`)
- **Madurai (`MCMC`)**: `CORPORATION` → `ZONE` → `DIVISION` → `DMA` (+ bulk link to `TWAD`)
- **Tiruchirappalli (`TCMC`)**: `CORPORATION` → `ZONE` → `WARD` → `DMA` (+ bulk link to `TWAD`)

Integrity guards on `administrative_units`:
- `CHECK (parent_id IS DISTINCT FROM id)`
- `hierarchy_path TEXT NOT NULL` (e.g. `/CMWSSB/AREA-01/DEPOT-04`)
- `depth SMALLINT NOT NULL CHECK (depth BETWEEN 0 AND 6)`
- Service-layer cycle detection before any `parent_id` update.

### D. Audit Log Immutability Enforcement
```sql
CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only; UPDATE and DELETE are forbidden';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_mutation();

-- Least privilege grants for runtime app user
REVOKE UPDATE, DELETE, TRUNCATE ON audit_logs FROM neerguard_app;
GRANT SELECT, INSERT ON audit_logs TO neerguard_app;
```
Each row also stores `actor_role_snapshot`, `request_id`, `outcome` (`ALLOW` | `DENY` | `ERROR`), `prev_hash`, and `entry_hash` (SHA-256 chain) to detect out-of-band tampering.

### E. Numeric & Temporal Constraints Summary
- All timestamps: `TIMESTAMPTZ` stored in UTC.
- All volumes/flows: `NUMERIC` (never floating point `REAL`/`DOUBLE` for financial or accounting sums).
- Coordinates (`lat`/`lng`): `CHECK (lat BETWEEN 7.5 AND 14.0)` and `CHECK (lng BETWEEN 76.0 AND 81.0)` optional Tamil Nadu bounding guard (or global `-90..90` / `-180..180` if wider testing needed).
- `water_balance_snapshots`: `CHECK (period_end >= period_start)` and `CHECK (confidence_score BETWEEN 0 AND 100)`.
- `inspections`, `repair_records`: `row_version INTEGER NOT NULL DEFAULT 1` for optimistic concurrency (`409` on stale update) and `client_submission_id UUID UNIQUE` for offline retry deduplication.

## 3. Core Entity Map (29 Tables)

1. **Provenance & Config (2):** `data_provenance_batches`, `system_settings`
2. **Identity & RBAC (4):** `departments`, `users`, `user_district_assignments`, `user_zone_assignments`
3. **Jurisdiction (3):** `utilities`, `districts`, `administrative_units`
4. **Infrastructure (4):** `distribution_zones`, `pipeline_segments`, `infrastructure_assets` *(added explicitly in Stage 3)*, `flow_meters`
5. **Telemetry & Balance (3):** `telemetry_readings`, `consumption_records`, `water_balance_snapshots`
6. **Leakage & Analytics (3):** `anomaly_events`, `water_loss_assessments`, `predictive_risk_scores`
7. **Maintenance Ops (5):** `inspections`, `inspection_observations`, `inspection_media`, `repair_records`, `repair_verifications` *(with DB-level separation-of-duties check `reviewed_by IS DISTINCT FROM submitted_by`)*
8. **AI Governance (3):** `ai_conversations`, `ai_messages`, `ai_citations`
9. **Accountability (2):** `report_exports`, `audit_logs`

## 4. Local PostgreSQL Setup & Operations

### Prerequisites
- PostgreSQL 15+ running locally (PostGIS 3+ recommended; migrations gracefully fall back to `lat`/`lng` + GeoJSON if PostGIS is absent).

### Provisioning Local Roles & Database
```sql
CREATE DATABASE neerguard_dev;
CREATE ROLE neerguard_app WITH LOGIN PASSWORD 'replace_with_local_password';
GRANT CONNECT ON DATABASE neerguard_dev TO neerguard_app;
\c neerguard_dev
GRANT USAGE ON SCHEMA public TO neerguard_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO neerguard_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO neerguard_app;
-- After running migration 0002, audit_logs UPDATE/DELETE/TRUNCATE are revoked from neerguard_app.
```

### Commands
```bash
npm run db:migrate       # Runs server/db/migrations/*.sql in order with checksum verification
npm run db:seed          # Runs idempotent SYNTH-TN-DEMO-V1 synthetic dataset (refuses NODE_ENV=production)
npm run db:reset:dev     # Drops & recreates local public schema (refuses production/non-local hosts)
npm run test:unit        # Runs unit tests without requiring PostgreSQL
npm run test:integration # Runs API tests + live PostgreSQL tests (skips DB suite if SQL_* unset)
```

### Troubleshooting
- **`Migration checksum mismatch`:** An already-applied `.sql` file was edited. Revert it and create a new numbered migration (`0003_*.sql`).
- **`audit_logs is append-only`:** Expected behaviour for any `UPDATE` or `DELETE` against `audit_logs`.
- **`PostGIS extension is not installed`:** Non-fatal notice from `0001_postgis_optional.sql`; spatial UI falls back to `lat`/`lng` and GeoJSON.
- **`Refusing to reset non-local database host`:** Safety guard in `reset-dev.ts`; ensure `SQL_HOST=localhost` for local resets.

## 5. Stage 8 Additive Migration (`0005_leakage_intelligence_schema.sql`)

Additive, idempotent migration preserving migrations `0000`–`0004`, existing enums, and Stage 10 ownership of `inspections`:

- **Added to `anomaly_events`:** `dedup_key TEXT`, `row_version INTEGER NOT NULL DEFAULT 1 CHECK (row_version >= 1)`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `priority_score NUMERIC(5,2) CHECK (priority_score IS NULL OR priority_score BETWEEN 0 AND 100)`, `priority_band severity_level`, `priority_version TEXT`, `priority_factors_json JSONB`.
- **Partial unique indexes:**
  - `uq_anomalies_dedup_key ON anomaly_events (dedup_key) WHERE dedup_key IS NOT NULL`
  - `uq_loss_assessment_anomaly_cause ON water_loss_assessments (anomaly_id, cause_category) WHERE anomaly_id IS NOT NULL`
  - `uq_active_inspection_per_anomaly ON inspections (anomaly_id) WHERE anomaly_id IS NOT NULL AND status NOT IN ('CLOSED', 'CANCELLED')`
- **Supporting indexes:**
  - `idx_anomalies_priority_detected ON anomaly_events (priority_score DESC, detected_at ASC)`
  - `idx_anomalies_origin_window ON anomaly_events (data_origin, window_end DESC)`
- **Conflict reconstruction (zero new table):** Post-confirmation contradictions are reconstructed deterministically from `audit_logs` and `inspection_observations` ordered strictly by `ORDER BY server_received_at DESC, id DESC`. `client_recorded_at` is treated as supplementary metadata with clock-skew warnings. Conflict key formula: lowercase `SHA256("${anomalyId}:${confirmationAuditId}:${contestingObservationId}")` hex digest.
- **Deduplication key:** `buildAnomalyDedupKey()` includes `zoneId`, `meterId` (or `ZONE`), `ruleType`, `dataOrigin`, `windowStartIso`, `windowEndIso`, and `engineVersion` so distinct data origins never collide.
- **Advisory lock & Stage 10 concurrency contract:** Level 1 `neerguard:leakage_ingest:<zoneId>` (sorted ascending) or `neerguard:leakage_case:<anomalyId>` (sorted ascending) → Level 2 `SELECT ... FOR UPDATE` on `anomaly_events` followed by `SELECT ... FOR UPDATE` on parent `inspections` rows → domain writes (`inspection_observations` / `anomaly_events` / `water_loss_assessments`) → Level 3 `neerguard:audit_logs_chain` inside `appendAuditLog`. Stage 10 observation-write transactions MUST acquire `neerguard:leakage_case:<anomalyId>` (when `anomaly_id IS NOT NULL`) and lock the parent `inspections` row `FOR UPDATE` before inserting into `inspection_observations` so confirmation reads and concurrent field submissions serialize strictly without write-skew.
- **Assessment history preservation:** `water_loss_assessments` retains the unique index `uq_loss_assessment_anomaly_cause` while full before-and-after snapshots (categories, weights, evidence summaries, `isFieldVerified`, `calculationBasis`, `dataOrigin`, `batchId`, and `weightMethod`) are captured inside append-only `LEAKAGE_ASSESSMENTS_UPDATED` audit records. Rejected transitions and locked-assessment edits persist `DENY` audit records outside the rolled-back domain transaction so zero partial mutations remain while rejection evidence is retained.
