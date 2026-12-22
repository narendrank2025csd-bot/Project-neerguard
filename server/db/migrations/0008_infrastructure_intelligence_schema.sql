-- =============================================================================
-- PROJECT NEERGUARD — Migration 0008: Stage 13 Water Infrastructure Intelligence
--
-- Additive, non-destructive migration introducing durable PostgreSQL storage
-- for the structured Tamil Nadu Water Infrastructure Registry, reservoir
-- observations, inspections, maintenance records, immutable status history,
-- and cross-module complaint/leakage associations.
--
-- Preserves all existing migrations 0000-0007 and existing `infrastructure_assets`
-- table untouched. Uses `infrastructure_registry_assets` with an optional
-- cross-reference column `legacy_asset_id` pointing to `infrastructure_assets(id)`.
--
-- ROLLBACK / REVERSAL (manual non-production reversal only):
--   DROP TRIGGER IF EXISTS trg_infra_status_history_immutable ON infrastructure_status_history;
--   DROP TRIGGER IF EXISTS trg_infra_registry_updated_at ON infrastructure_registry_assets;
--   DROP TABLE IF EXISTS infrastructure_incident_links;
--   DROP TABLE IF EXISTS infrastructure_status_history;
--   DROP TABLE IF EXISTS reservoir_observations;
--   DROP TABLE IF EXISTS infrastructure_maintenance_records;
--   DROP TABLE IF EXISTS infrastructure_inspections;
--   DROP TABLE IF EXISTS infrastructure_registry_assets;
-- =============================================================================

-- 1. Enums (idempotent)
DO $$ BEGIN
  CREATE TYPE infra_category AS ENUM (
    'RESERVOIR',
    'TREATMENT_PLANT',
    'STORAGE_TANK',
    'PUMPING_STATION',
    'PIPELINE',
    'SUPPLY_CONNECTION',
    'MONITORING_STATION',
    'DISTRIBUTION_FACILITY'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE infra_health_status AS ENUM (
    'GOOD',
    'NEEDS_INSPECTION',
    'MAINTENANCE_REQUIRED',
    'CRITICAL',
    'UNDER_MAINTENANCE',
    'DECOMMISSIONED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE infra_operational_status AS ENUM (
    'OPERATIONAL',
    'DEGRADED',
    'OFFLINE',
    'UNDER_MAINTENANCE',
    'DECOMMISSIONED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE infra_maintenance_status AS ENUM (
    'UP_TO_DATE',
    'SCHEDULED',
    'IN_PROGRESS',
    'OVERDUE',
    'COMPLETED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE infra_maintenance_type AS ENUM (
    'PREVENTIVE',
    'CORRECTIVE',
    'EMERGENCY',
    'CALIBRATION',
    'REHABILITATION'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE infra_data_source AS ENUM (
    'SYNTHETIC_DEMO',
    'VERIFIED_IMPORT',
    'LIVE_OPERATIONAL'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE reservoir_data_quality AS ENUM (
    'MEASURED',
    'PROVISIONAL',
    'ESTIMATED',
    'SIMULATED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE infra_incident_link_type AS ENUM (
    'COMPLAINT',
    'LEAKAGE'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 2. Primary Water Infrastructure Registry table (preserves legacy `infrastructure_assets`)
CREATE TABLE IF NOT EXISTS infrastructure_registry_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_ref TEXT NOT NULL UNIQUE,
  name_en TEXT NOT NULL,
  name_ta TEXT NOT NULL,
  category infra_category NOT NULL,
  district_id UUID NOT NULL REFERENCES districts(id) ON DELETE RESTRICT,
  district_code TEXT NOT NULL,
  district_name_en TEXT NOT NULL,
  district_name_ta TEXT NOT NULL,
  admin_jurisdiction TEXT NOT NULL,
  legacy_asset_id UUID REFERENCES infrastructure_assets(id) ON DELETE SET NULL,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  operational_status infra_operational_status NOT NULL DEFAULT 'OPERATIONAL',
  condition_status infra_health_status NOT NULL DEFAULT 'GOOD',
  maintenance_status infra_maintenance_status NOT NULL DEFAULT 'UP_TO_DATE',
  installation_date TEXT,
  capacity_value NUMERIC(14, 3),
  capacity_unit TEXT,
  last_inspection_at TIMESTAMPTZ,
  data_source infra_data_source NOT NULL DEFAULT 'VERIFIED_IMPORT',
  technical_specs JSONB NOT NULL DEFAULT '{}'::jsonb,
  row_version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_infra_registry_row_version CHECK (row_version >= 1),
  CONSTRAINT chk_infra_registry_coords_pair CHECK ((lat IS NULL) = (lng IS NULL)),
  CONSTRAINT chk_infra_registry_lat CHECK (lat IS NULL OR (lat BETWEEN 7.5 AND 14.0)),
  CONSTRAINT chk_infra_registry_lng CHECK (lng IS NULL OR (lng BETWEEN 76.0 AND 81.0)),
  CONSTRAINT chk_infra_registry_capacity CHECK (capacity_value IS NULL OR capacity_value > 0)
);

CREATE INDEX IF NOT EXISTS idx_infra_registry_district_category
  ON infrastructure_registry_assets (district_code, category);
CREATE INDEX IF NOT EXISTS idx_infra_registry_condition
  ON infrastructure_registry_assets (condition_status, operational_status);
CREATE INDEX IF NOT EXISTS idx_infra_registry_data_source
  ON infrastructure_registry_assets (data_source);

-- 3. Infrastructure inspections history
CREATE TABLE IF NOT EXISTS infrastructure_inspections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id UUID NOT NULL REFERENCES infrastructure_registry_assets(id) ON DELETE RESTRICT,
  inspection_date TEXT NOT NULL,
  condition_observed infra_health_status NOT NULL,
  findings TEXT NOT NULL,
  recommended_action TEXT NOT NULL,
  recorded_by_user_id TEXT NOT NULL,
  recorded_by_role user_role NOT NULL,
  data_source infra_data_source NOT NULL DEFAULT 'VERIFIED_IMPORT',
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_infra_inspections_asset
  ON infrastructure_inspections (asset_id, recorded_at DESC);

-- 4. Maintenance records
CREATE TABLE IF NOT EXISTS infrastructure_maintenance_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id UUID NOT NULL REFERENCES infrastructure_registry_assets(id) ON DELETE RESTRICT,
  maintenance_type infra_maintenance_type NOT NULL,
  description TEXT NOT NULL,
  maintenance_status infra_maintenance_status NOT NULL,
  scheduled_date TEXT NOT NULL,
  completed_date TEXT,
  remarks TEXT,
  recorded_by_user_id TEXT NOT NULL,
  recorded_by_role user_role NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_infra_maintenance_asset
  ON infrastructure_maintenance_records (asset_id, recorded_at DESC);

-- 5. Reservoir observations time series
CREATE TABLE IF NOT EXISTS reservoir_observations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id UUID NOT NULL REFERENCES infrastructure_registry_assets(id) ON DELETE RESTRICT,
  recorded_at TIMESTAMPTZ NOT NULL,
  storage_capacity_mcm NUMERIC(14, 3),
  stored_volume_mcm NUMERIC(14, 3) NOT NULL,
  storage_pct NUMERIC(5, 2),
  water_level_m NUMERIC(10, 3),
  inflow_mld NUMERIC(12, 3),
  outflow_mld NUMERIC(12, 3),
  data_quality reservoir_data_quality NOT NULL,
  data_source infra_data_source NOT NULL DEFAULT 'VERIFIED_IMPORT',
  recorded_by_user_id TEXT NOT NULL,
  CONSTRAINT chk_reservoir_obs_volume_nonneg CHECK (stored_volume_mcm >= 0),
  CONSTRAINT chk_reservoir_obs_pct_bounds CHECK (storage_pct IS NULL OR (storage_pct BETWEEN 0 AND 100)),
  CONSTRAINT chk_reservoir_obs_level_nonneg CHECK (water_level_m IS NULL OR water_level_m >= 0),
  CONSTRAINT chk_reservoir_obs_inflow_nonneg CHECK (inflow_mld IS NULL OR inflow_mld >= 0),
  CONSTRAINT chk_reservoir_obs_outflow_nonneg CHECK (outflow_mld IS NULL OR outflow_mld >= 0)
);

CREATE INDEX IF NOT EXISTS idx_reservoir_obs_asset_time
  ON reservoir_observations (asset_id, recorded_at DESC);

-- 6. Append-only infrastructure status history
CREATE TABLE IF NOT EXISTS infrastructure_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id UUID NOT NULL REFERENCES infrastructure_registry_assets(id) ON DELETE RESTRICT,
  previous_operational_status infra_operational_status,
  new_operational_status infra_operational_status NOT NULL,
  previous_condition_status infra_health_status,
  new_condition_status infra_health_status NOT NULL,
  reason TEXT NOT NULL,
  actor_user_id TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_infra_status_history_asset
  ON infrastructure_status_history (asset_id, changed_at DESC);

-- 7. Cross-module incident links (Citizen Complaints & Leakage Incidents)
CREATE TABLE IF NOT EXISTS infrastructure_incident_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id UUID NOT NULL REFERENCES infrastructure_registry_assets(id) ON DELETE RESTRICT,
  incident_type infra_incident_link_type NOT NULL,
  incident_ref TEXT NOT NULL,
  note TEXT,
  linked_by_user_id TEXT NOT NULL,
  linked_by_role user_role NOT NULL,
  linked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_infra_incident_link UNIQUE (asset_id, incident_type, incident_ref)
);

CREATE INDEX IF NOT EXISTS idx_infra_incident_links_asset
  ON infrastructure_incident_links (asset_id, incident_type);
CREATE INDEX IF NOT EXISTS idx_infra_incident_links_ref
  ON infrastructure_incident_links (incident_type, incident_ref);

-- 8. Triggers for updated_at and immutable status history
DROP TRIGGER IF EXISTS trg_infra_registry_updated_at ON infrastructure_registry_assets;
CREATE TRIGGER trg_infra_registry_updated_at
  BEFORE UPDATE ON infrastructure_registry_assets
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at_timestamp();

CREATE OR REPLACE FUNCTION prevent_infra_status_history_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'infrastructure_status_history is append-only; UPDATE and DELETE are forbidden';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_infra_status_history_immutable ON infrastructure_status_history;
CREATE TRIGGER trg_infra_status_history_immutable
  BEFORE UPDATE OR DELETE ON infrastructure_status_history
  FOR EACH ROW
  EXECUTE FUNCTION prevent_infra_status_history_mutation();

-- 9. Optional PostGIS SRID 4326 Point column & GIST index (only if PostGIS is installed)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'postgis') THEN
    ALTER TABLE infrastructure_registry_assets
      ADD COLUMN IF NOT EXISTS geom geometry(Point, 4326);
    CREATE INDEX IF NOT EXISTS idx_infra_registry_geom
      ON infrastructure_registry_assets USING GIST (geom);
    UPDATE infrastructure_registry_assets
      SET geom = ST_SetSRID(ST_MakePoint(lng, lat), 4326)
      WHERE geom IS NULL AND lat IS NOT NULL AND lng IS NOT NULL;
  ELSE
    RAISE NOTICE 'PostGIS not installed; infrastructure_registry_assets will use lat/lng fallback.';
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Skipping optional PostGIS geometry setup for infrastructure_registry_assets: %', SQLERRM;
END $$;

-- 10. Optional least-privilege runtime role grants
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'neerguard_app') THEN
    GRANT SELECT, INSERT, UPDATE ON infrastructure_registry_assets TO neerguard_app;
    GRANT SELECT, INSERT ON infrastructure_inspections TO neerguard_app;
    GRANT SELECT, INSERT ON infrastructure_maintenance_records TO neerguard_app;
    GRANT SELECT, INSERT ON reservoir_observations TO neerguard_app;
    GRANT SELECT, INSERT ON infrastructure_status_history TO neerguard_app;
    GRANT SELECT, INSERT, DELETE ON infrastructure_incident_links TO neerguard_app;
    REVOKE UPDATE, DELETE, TRUNCATE ON infrastructure_status_history FROM neerguard_app;
  ELSE
    RAISE NOTICE 'Role neerguard_app does not exist yet. Apply least-privilege grants after creating runtime role.';
  END IF;
END $$;
