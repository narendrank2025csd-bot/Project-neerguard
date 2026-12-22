# Database Migrations

Migrations are executed sequentially in lexical order by `server/db/scripts/migrate.ts` and tracked in the `schema_migrations` table with SHA-256 checksums (editing an already-applied migration fails verification loudly).

## Ordered Files
1. `0000_initial_schema.sql` — 29 relational tables, enums, foreign keys, unique/partial-unique indexes, and `CHECK` constraints.
2. `0001_postgis_optional.sql` — Enables PostGIS (`SRID 4326`) geometry columns and GIST indexes if the extension is installed; otherwise continues cleanly on `lat`/`lng` + GeoJSON.
3. `0002_audit_immutability.sql` — Enforces append-only `audit_logs` via `BEFORE UPDATE OR DELETE` trigger, adds `updated_at` triggers, and applies least-privilege `REVOKE/GRANT` for `neerguard_app` if that role exists.
4. `0003_account_status_lifecycle.sql` — Adds account status lifecycle support.
5. `0004_water_intelligence_schema.sql` — Additive Stage 7 migration adding `flow_meters.decommissioned_at`, `meter_window_schedules`, Stage 7 lookup index, and conflict-safe conditional `btree_gist` overlap exclusion constraints (preserves `uq_balance_zone_period_version` and never deletes/overwrites conflicting historical records).
6. `0005_leakage_intelligence_schema.sql` — Additive Stage 8 migration adding `dedup_key`, `row_version`, `updated_at`, and priority columns/constraints on `anomaly_events` plus partial unique indexes (`uq_anomalies_dedup_key`, `uq_loss_assessment_anomaly_cause`, `uq_active_inspection_per_anomaly`).
7. `0006_geographic_geometry_backfill.sql` — Additive Stage 9 idempotent migration that safely backfills SRID `4326` PostGIS `geom` columns for `districts` (`MultiPolygon`, wrapping `Polygon` via `ST_Multi`), `distribution_zones` (`Polygon`), `pipeline_segments` (`LineString`), `infrastructure_assets` (`Point`), and `flow_meters` (`Point`) from valid existing GeoJSON/coordinates without fabricating missing polygons. Exits cleanly with a `NOTICE` if PostGIS is unavailable.
8. `0007_citizen_complaints_schema.sql` — Additive Stage 12 migration adding durable PostgreSQL storage for citizen complaints (`citizen_complaints`, `complaint_public_updates`, `complaint_assignments`, `complaint_investigations`, `complaint_corrective_actions`, `complaint_audit_events`), sequence `citizen_complaint_ref_seq`, separation-of-duties `CHECK` constraint, append-only audit trigger, and least-privilege grants for `neerguard_app`.
9. `0008_infrastructure_intelligence_schema.sql` — Additive Stage 13 migration adding `infrastructure_registry_assets` (preserving existing `infrastructure_assets`), `infrastructure_inspections`, `infrastructure_maintenance_records`, `reservoir_observations`, append-only `infrastructure_status_history`, and `infrastructure_incident_links` with optional PostGIS SRID `4326` Point geometry and least-privilege grants for `neerguard_app`.
10. `0009_data_imports_schema.sql` — Additive Stage 14 migration adding `data_import_batches`, `data_import_rows`, and append-only `data_import_audit_events` with separation-of-duties approval constraint, sequence `data_import_ref_seq`, and least-privilege grants for `neerguard_app`.
11. `0010_unified_provenance_taxonomy.sql` — Additive Stage 15A forward-only migration extending `data_origin` and `infra_data_source` enums to the unified taxonomy, adding `verification_status` and `observation_method` enums plus additive provenance columns on `reservoir_observations`, and enforcing `chk_reservoir_obs_no_verified_synthetic` without modifying prior migrations or auto-promoting legacy records.
12. `0011_tn_admin_directory_and_complaint_locations.sql` — Additive Stage 15B forward-only migration creating the hierarchical Tamil Nadu administrative directory reference tables (`tn_admin_districts`, `tn_admin_subdivisions`, `tn_local_bodies`, `tn_admin_wards`, `tn_admin_localities`) with nullable coordinates, strict urban/rural type checks, and backward-compatible nullable location hierarchy columns on `citizen_complaints` plus least-privilege `neerguard_app` `SELECT` grants.
13. `0012_public_beta_readiness.sql` — Additive Stage 15F forward-only migration making `citizen_complaints.district_id` nullable (preserving the `ON DELETE RESTRICT` FK to `districts`) so verified complaints from all 38 official Tamil Nadu districts persist cleanly before operational onboarding, adding `chk_citizen_complaints_district_code_format` and `idx_citizen_complaints_admin_district_status`.

## Commands
```bash
npm run db:migrate                # Apply pending migrations inside individual transactions + reconcile PostGIS if available
npm run db:sync-directory         # Idempotently sync all 38 TN districts & verified local bodies into migration 0011 tables
npm run db:postgis:enable         # Manually run idempotent late-PostGIS enablement & NULL-geometry backfill
npm run db:postgis:enable -- --check  # Dry-run read-only PostGIS readiness inspection
npm run db:seed                   # Load idempotent SYNTH-TN-DEMO-V1 + SYNTH-TN-WI-EXT-V1 datasets
npm run db:reset:dev              # Local-only destructive reset (refuses NODE_ENV=production)
```

## Late-PostGIS Enablement & Recovery Strategy
Migrations `0000`–`0006` are immutable once recorded in `schema_migrations` (SHA-256 verified). If PostgreSQL was initially deployed **without** PostGIS, both `0001_postgis_optional.sql` and `0006_geographic_geometry_backfill.sql` exited cleanly with a `NOTICE` and are already marked applied.

When PostGIS is installed or enabled later on that database:
1. Run `npm run db:postgis:enable -- --check` to inspect extension availability, the 5 SRID `4326` `geom` columns, the 5 GIST indexes, and any pending `NULL` geometries without making changes.
2. Run `npm run db:postgis:enable` (or `npm run db:migrate -- --reconcile-postgis`). Both execute `server/db/sql/postgis_enable_and_backfill.sql` inside a single transaction, leaving `schema_migrations` checksums untouched.
3. Safety guarantees:
   - Never drops, truncates, or overwrites existing non-`NULL` geometries or authoritative `lat`/`lng`/GeoJSON columns.
   - Warns (without altering) if an existing `geom` column has a non-`4326` SRID or unexpected geometry type.
   - Isolates malformed GeoJSON per row via `EXCEPTION` blocks; invalid records remain `NULL` and appear in `GET /api/v1/geographic/data-quality`.
   - If the app role lacks `CREATE EXTENSION` privileges, emits a clear `NOTICE` and exits safely. Ask a DBA/superuser to run `CREATE EXTENSION postgis;`, then re-run `npm run db:postgis:enable`.
   - On instances without PostGIS installed, the reconciliation step emits a `NOTICE` and exits `0`, leaving GeoJSON/lat-lng fallback mode active.
4. Runtime recovery: After reconciliation completes, the server's TTL-based capability cache in `geographic.repository.ts` automatically transitions from `FALLBACK_GEOJSON` to `POSTGIS` without requiring a process restart.
5. Rollback / recovery: Because authoritative `lat`/`lng` and GeoJSON columns are never modified, rolling back spatial columns only requires clearing backfilled values (`UPDATE <table> SET geom = NULL;`) if ever needed in non-production debugging. Do **not** drop `geom` columns in production unless also rebuilding GIST indexes.

## Verification Queries
```sql
SELECT extname, extversion FROM pg_extension WHERE extname = 'postgis';
SELECT f_table_name, f_geometry_column, srid, type
  FROM geometry_columns
  WHERE f_table_schema = 'public'
  ORDER BY f_table_name;
SELECT indexname FROM pg_indexes
  WHERE schemaname = 'public'
    AND indexname IN (
      'idx_districts_geom',
      'idx_zones_geom',
      'idx_pipelines_geom',
      'idx_assets_geom',
      'idx_meters_geom'
    );
```

## Production Partitioning Note
When scaling `telemetry_readings` beyond tens of millions of rows, convert it to monthly `RANGE (recorded_at)` partitions and include `recorded_at` inside every `UNIQUE` index as required by PostgreSQL.
