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

## Commands
```bash
npm run db:migrate     # Apply pending migrations inside individual transactions
npm run db:seed        # Load idempotent SYNTH-TN-DEMO-V1 + SYNTH-TN-WI-EXT-V1 datasets
npm run db:reset:dev   # Local-only destructive reset (refuses NODE_ENV=production)
```

## Production Partitioning Note
When scaling `telemetry_readings` beyond tens of millions of rows, convert it to monthly `RANGE (recorded_at)` partitions and include `recorded_at` inside every `UNIQUE` index as required by PostgreSQL.
