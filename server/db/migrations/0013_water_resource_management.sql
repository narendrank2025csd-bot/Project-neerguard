-- =============================================================================
-- PROJECT NEERGUARD — Migration 0013: Phase 5 Water Resource Management &
-- Government Data Administration
--
-- Strictly additive, forward-only migration. Preserves migrations 0000-0012
-- and all existing tables, rows, and constraints untouched.
--
-- Adds:
-- 1. Four water resource category values on `infra_category`:
--    LAKE, TANK_POND, RIVER_STATION, GROUNDWATER_STATION
-- 2. Lifecycle, provenance, verification, and publication columns on
--    `infrastructure_registry_assets` (non-promoting safe defaults)
-- 3. `water_resource_observations` table for append-only, metric/unit-validated
--    measurements across all water resource categories with correction lineage
--    and separation-of-duties CHECK constraints
-- 4. `water_resource_publication_history` append-only workflow audit table
-- 5. Least-privilege runtime grants for `neerguard_app` role
-- =============================================================================

-- 1. Extend existing infra_category enum additively
ALTER TYPE infra_category ADD VALUE IF NOT EXISTS 'LAKE';
ALTER TYPE infra_category ADD VALUE IF NOT EXISTS 'TANK_POND';
ALTER TYPE infra_category ADD VALUE IF NOT EXISTS 'RIVER_STATION';
ALTER TYPE infra_category ADD VALUE IF NOT EXISTS 'GROUNDWATER_STATION';

-- 2. New workflow enums (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'water_publication_status') THEN
    CREATE TYPE water_publication_status AS ENUM (
      'DRAFT',
      'PUBLISHED',
      'UNPUBLISHED'
    );
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'water_measurement_type') THEN
    CREATE TYPE water_measurement_type AS ENUM (
      'WATER_LEVEL',
      'STORAGE_VOLUME',
      'STORAGE_PERCENT',
      'INFLOW_RATE',
      'OUTFLOW_RATE',
      'RIVER_DISCHARGE',
      'GROUNDWATER_DEPTH',
      'GROUNDWATER_ELEVATION',
      'WATER_QUALITY_PH',
      'WATER_QUALITY_TDS'
    );
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'water_workflow_action') THEN
    CREATE TYPE water_workflow_action AS ENUM (
      'SUBMITTED',
      'CORRECTION_SUBMITTED',
      'VERIFIED',
      'REJECTED',
      'PUBLISHED',
      'UNPUBLISHED',
      'RESOURCE_VERIFIED',
      'RESOURCE_REJECTED',
      'RESOURCE_PUBLISHED',
      'RESOURCE_UNPUBLISHED',
      'ACTIVATED',
      'DEACTIVATED'
    );
  END IF;
END $$;

-- 3. Additive lifecycle, verification, and publication columns on `infrastructure_registry_assets`
ALTER TABLE infrastructure_registry_assets
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS source_provider TEXT,
  ADD COLUMN IF NOT EXISTS source_reference TEXT,
  ADD COLUMN IF NOT EXISTS registered_by_user_id TEXT,
  ADD COLUMN IF NOT EXISTS verification_status verification_status NOT NULL DEFAULT 'UNVERIFIED',
  ADD COLUMN IF NOT EXISTS verified_by_user_id TEXT,
  ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS verification_note TEXT,
  ADD COLUMN IF NOT EXISTS publication_status water_publication_status NOT NULL DEFAULT 'DRAFT',
  ADD COLUMN IF NOT EXISTS published_by_user_id TEXT,
  ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS unpublished_by_user_id TEXT,
  ADD COLUMN IF NOT EXISTS unpublished_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS publication_note TEXT;

CREATE INDEX IF NOT EXISTS idx_infra_registry_active_pub
  ON infrastructure_registry_assets (is_active, verification_status, publication_status, district_code);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_infra_registry_no_verified_synthetic'
  ) THEN
    ALTER TABLE infrastructure_registry_assets
      ADD CONSTRAINT chk_infra_registry_no_verified_synthetic
      CHECK (NOT (data_source = 'SYNTHETIC_DEMO' AND verification_status = 'VERIFIED'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_infra_registry_no_published_synthetic'
  ) THEN
    ALTER TABLE infrastructure_registry_assets
      ADD CONSTRAINT chk_infra_registry_no_published_synthetic
      CHECK (NOT (data_source = 'SYNTHETIC_DEMO' AND publication_status = 'PUBLISHED'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_infra_registry_published_requires_verified'
  ) THEN
    ALTER TABLE infrastructure_registry_assets
      ADD CONSTRAINT chk_infra_registry_published_requires_verified
      CHECK (NOT (publication_status = 'PUBLISHED' AND verification_status <> 'VERIFIED'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_infra_registry_sod_verify'
  ) THEN
    ALTER TABLE infrastructure_registry_assets
      ADD CONSTRAINT chk_infra_registry_sod_verify
      CHECK (verified_by_user_id IS NULL OR registered_by_user_id IS NULL OR verified_by_user_id <> registered_by_user_id);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_infra_registry_sod_publish'
  ) THEN
    ALTER TABLE infrastructure_registry_assets
      ADD CONSTRAINT chk_infra_registry_sod_publish
      CHECK (published_by_user_id IS NULL OR registered_by_user_id IS NULL OR published_by_user_id <> registered_by_user_id);
  END IF;
END $$;

-- 4. Append-only water resource observations table with correction lineage
CREATE TABLE IF NOT EXISTS water_resource_observations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id UUID NOT NULL REFERENCES infrastructure_registry_assets(id) ON DELETE RESTRICT,
  measurement_type water_measurement_type NOT NULL,
  value NUMERIC(16, 4) NOT NULL,
  unit TEXT NOT NULL,
  observed_at TIMESTAMPTZ NOT NULL,
  data_origin infra_data_source NOT NULL DEFAULT 'MANUAL_ENTRY',
  source_provider TEXT,
  source_reference TEXT,
  collection_method observation_method NOT NULL DEFAULT 'MANUAL_ENTRY',
  recorded_by_user_id TEXT NOT NULL,
  recorded_by_role user_role NOT NULL,
  import_batch_ref TEXT,
  verification_status verification_status NOT NULL DEFAULT 'PENDING_VERIFICATION',
  verified_by_user_id TEXT,
  verified_by_role user_role,
  verified_at TIMESTAMPTZ,
  verification_note TEXT,
  publication_status water_publication_status NOT NULL DEFAULT 'DRAFT',
  published_by_user_id TEXT,
  published_by_role user_role,
  published_at TIMESTAMPTZ,
  unpublished_by_user_id TEXT,
  unpublished_at TIMESTAMPTZ,
  publication_note TEXT,
  supersedes_observation_id UUID REFERENCES water_resource_observations(id) ON DELETE RESTRICT,
  correction_reason TEXT,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_wro_no_verified_synthetic
    CHECK (NOT (data_origin = 'SYNTHETIC_DEMO' AND verification_status = 'VERIFIED')),
  CONSTRAINT chk_wro_no_published_synthetic
    CHECK (NOT (data_origin = 'SYNTHETIC_DEMO' AND publication_status = 'PUBLISHED')),
  CONSTRAINT chk_wro_published_requires_verified
    CHECK (NOT (publication_status = 'PUBLISHED' AND verification_status <> 'VERIFIED')),
  CONSTRAINT chk_wro_sod_verify
    CHECK (verified_by_user_id IS NULL OR verified_by_user_id <> recorded_by_user_id),
  CONSTRAINT chk_wro_sod_publish
    CHECK (published_by_user_id IS NULL OR published_by_user_id <> recorded_by_user_id),
  CONSTRAINT chk_wro_correction_reason
    CHECK (supersedes_observation_id IS NULL OR correction_reason IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_wro_asset_observed
  ON water_resource_observations (asset_id, observed_at DESC);
CREATE INDEX IF NOT EXISTS idx_wro_workflow_queue
  ON water_resource_observations (verification_status, publication_status, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_wro_duplicate_guard
  ON water_resource_observations (asset_id, measurement_type, observed_at, value, unit);

-- Trigger: prevent overwriting recorded measurement values/provenance; allow workflow transitions only
CREATE OR REPLACE FUNCTION prevent_water_observation_value_mutation()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.asset_id IS DISTINCT FROM OLD.asset_id
    OR NEW.measurement_type IS DISTINCT FROM OLD.measurement_type
    OR NEW.value IS DISTINCT FROM OLD.value
    OR NEW.unit IS DISTINCT FROM OLD.unit
    OR NEW.observed_at IS DISTINCT FROM OLD.observed_at
    OR NEW.data_origin IS DISTINCT FROM OLD.data_origin
    OR NEW.recorded_by_user_id IS DISTINCT FROM OLD.recorded_by_user_id
    OR NEW.supersedes_observation_id IS DISTINCT FROM OLD.supersedes_observation_id THEN
    RAISE EXCEPTION 'water_resource_observations measurements are immutable; submit a correction record instead';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_wro_immutable_values ON water_resource_observations;
CREATE TRIGGER trg_wro_immutable_values
  BEFORE UPDATE ON water_resource_observations
  FOR EACH ROW
  EXECUTE FUNCTION prevent_water_observation_value_mutation();

DROP TRIGGER IF EXISTS trg_wro_no_delete ON water_resource_observations;
CREATE OR REPLACE FUNCTION prevent_water_observation_delete()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'water_resource_observations measurements are immutable; DELETE is forbidden';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_wro_no_delete
  BEFORE DELETE ON water_resource_observations
  FOR EACH ROW
  EXECUTE FUNCTION prevent_water_observation_delete();

DROP TRIGGER IF EXISTS trg_wro_updated_at ON water_resource_observations;
CREATE TRIGGER trg_wro_updated_at
  BEFORE UPDATE ON water_resource_observations
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at_timestamp();

-- 5. Append-only publication & verification history table
CREATE TABLE IF NOT EXISTS water_resource_publication_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type TEXT NOT NULL CHECK (entity_type IN ('RESOURCE', 'OBSERVATION')),
  entity_id TEXT NOT NULL,
  asset_id UUID NOT NULL REFERENCES infrastructure_registry_assets(id) ON DELETE RESTRICT,
  asset_ref TEXT NOT NULL,
  action water_workflow_action NOT NULL,
  previous_verification_status verification_status,
  new_verification_status verification_status,
  previous_publication_status water_publication_status,
  new_publication_status water_publication_status,
  note TEXT,
  actor_user_id TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_wrph_asset_created
  ON water_resource_publication_history (asset_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_wrph_entity
  ON water_resource_publication_history (entity_type, entity_id, created_at DESC);

CREATE OR REPLACE FUNCTION prevent_water_pub_history_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'water_resource_publication_history is append-only; UPDATE and DELETE are forbidden';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_wrph_immutable ON water_resource_publication_history;
CREATE TRIGGER trg_wrph_immutable
  BEFORE UPDATE OR DELETE ON water_resource_publication_history
  FOR EACH ROW
  EXECUTE FUNCTION prevent_water_pub_history_mutation();

-- 6. Least-privilege runtime role grants
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'neerguard_app') THEN
    GRANT SELECT, INSERT, UPDATE ON water_resource_observations TO neerguard_app;
    REVOKE DELETE, TRUNCATE ON water_resource_observations FROM neerguard_app;
    GRANT SELECT, INSERT ON water_resource_publication_history TO neerguard_app;
    REVOKE UPDATE, DELETE, TRUNCATE ON water_resource_publication_history FROM neerguard_app;
  ELSE
    RAISE NOTICE 'Role neerguard_app does not exist yet. Apply least-privilege grants after creating runtime role.';
  END IF;
END $$;
