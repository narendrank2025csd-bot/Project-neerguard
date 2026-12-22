-- Migration 0010: Unified Data Provenance Taxonomy & Observation Metadata (Stage 15A)
-- Forward-only, additive migration. Does NOT modify migrations 0000-0009.
-- Does NOT drop tables, columns, enums, or historical records.
-- Does NOT auto-promote legacy IMPORTED_OPERATIONAL -> VERIFIED_IMPORT or SENSOR_IOT -> LIVE_OPERATIONAL.

-- 1. Extend canonical `data_origin` enum with unified Stage 15A origins
ALTER TYPE data_origin ADD VALUE IF NOT EXISTS 'IMPORTED_UNVERIFIED';
ALTER TYPE data_origin ADD VALUE IF NOT EXISTS 'VERIFIED_IMPORT';
ALTER TYPE data_origin ADD VALUE IF NOT EXISTS 'LIVE_OPERATIONAL';

-- 2. Extend `infra_data_source` enum so infrastructure, imports, and observations share one taxonomy
ALTER TYPE infra_data_source ADD VALUE IF NOT EXISTS 'MANUAL_ENTRY';
ALTER TYPE infra_data_source ADD VALUE IF NOT EXISTS 'IMPORTED_UNVERIFIED';
ALTER TYPE infra_data_source ADD VALUE IF NOT EXISTS 'SENSOR_IOT';

-- 3. Create orthogonal verification status enum (separate from origin and connectivity)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'verification_status') THEN
    CREATE TYPE verification_status AS ENUM (
      'UNVERIFIED',
      'PENDING_VERIFICATION',
      'VERIFIED',
      'REJECTED'
    );
  END IF;
END $$;

-- 4. Create observation method enum for traceable reservoir readings
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'observation_method') THEN
    CREATE TYPE observation_method AS ENUM (
      'SYNTHETIC_GENERATOR',
      'MANUAL_STAFF_GAUGE',
      'MANUAL_ENTRY',
      'CSV_BATCH_IMPORT',
      'AUTOMATED_TELEMETRY',
      'API_SYNC',
      'UNKNOWN'
    );
  END IF;
END $$;

-- 5. Additive provenance columns on `reservoir_observations`
-- All existing historical rows receive safe non-promoting defaults ('UNVERIFIED', 'UNKNOWN').
ALTER TABLE reservoir_observations
  ADD COLUMN IF NOT EXISTS source_id TEXT,
  ADD COLUMN IF NOT EXISTS source_name TEXT,
  ADD COLUMN IF NOT EXISTS observation_method observation_method NOT NULL DEFAULT 'UNKNOWN',
  ADD COLUMN IF NOT EXISTS ingested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS verification_status verification_status NOT NULL DEFAULT 'UNVERIFIED';

CREATE INDEX IF NOT EXISTS idx_reservoir_obs_verification
  ON reservoir_observations (verification_status, data_source);

-- 6. Defensive check: never let SYNTHETIC_DEMO observations be marked VERIFIED
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_reservoir_obs_no_verified_synthetic'
  ) THEN
    ALTER TABLE reservoir_observations
      ADD CONSTRAINT chk_reservoir_obs_no_verified_synthetic
      CHECK (NOT (data_source = 'SYNTHETIC_DEMO' AND verification_status = 'VERIFIED'));
  END IF;
END $$;

-- 7. Least-privilege runtime grant preservation for neerguard_app role if present
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'neerguard_app') THEN
    GRANT SELECT, INSERT ON reservoir_observations TO neerguard_app;
  END IF;
END $$;
