-- =============================================================================
-- PROJECT NEERGUARD — Migration 0014: Phase 6 Official Government Water Data
-- Integration & Source Registry
--
-- Strictly additive, forward-only migration. Preserves migrations 0000-0013
-- and all existing tables, rows, and constraints untouched.
--
-- Adds:
-- 1. `WATER_RESOURCE_OBSERVATIONS` value on `data_import_dataset_category`
--    so staged government API / CSV observations reuse Stage 14 approval flow
-- 2. `government_data_sources` registry table tracking official Central and
--    Tamil Nadu water agencies, licenses, update cadences, verification status,
--    and last connectivity probe outcomes
-- 3. `government_source_sync_runs` append-only audit table capturing every
--    read-only discovery/fetch/stage run linked to `data_import_batches`
-- 4. Least-privilege runtime grants for `neerguard_app` role
-- =============================================================================

-- 1. Extend data_import_dataset_category enum additively
ALTER TYPE data_import_dataset_category ADD VALUE IF NOT EXISTS 'WATER_RESOURCE_OBSERVATIONS';

-- 2. Official Government Data Source Registry
CREATE TABLE IF NOT EXISTS government_data_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_key TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL,
  agency_name_en TEXT NOT NULL,
  agency_name_ta TEXT NOT NULL,
  official_portal_url TEXT NOT NULL,
  api_base_url TEXT,
  integration_method TEXT NOT NULL,
  verification_status TEXT NOT NULL CHECK (
    verification_status IN (
      'ACTIVE_OPEN_DATA',
      'PENDING_LIVE_VERIFICATION',
      'PENDING_OFFICIAL_INTEGRATION',
      'RESTRICTED_MANUAL_ACCESS'
    )
  ),
  is_connected BOOLEAN NOT NULL DEFAULT FALSE,
  requires_auth BOOLEAN NOT NULL DEFAULT FALSE,
  license_summary TEXT NOT NULL,
  update_frequency TEXT NOT NULL,
  geographic_coverage TEXT NOT NULL,
  last_checked_at TIMESTAMPTZ,
  last_check_status TEXT,
  last_check_http_code INTEGER,
  last_check_note TEXT,
  row_version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_gov_sources_row_version CHECK (row_version >= 1)
);

CREATE INDEX IF NOT EXISTS idx_gov_sources_status
  ON government_data_sources (verification_status, is_connected);

DROP TRIGGER IF EXISTS trg_gov_sources_updated_at ON government_data_sources;
CREATE TRIGGER trg_gov_sources_updated_at
  BEFORE UPDATE ON government_data_sources
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at_timestamp();

-- 3. Append-only Government Data Source Sync / Ingestion History
CREATE TABLE IF NOT EXISTS government_source_sync_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id UUID REFERENCES government_data_sources(id) ON DELETE RESTRICT,
  source_key TEXT NOT NULL,
  dataset_identifier TEXT NOT NULL,
  resource_identifier TEXT,
  sync_action TEXT NOT NULL CHECK (sync_action IN ('DISCOVER', 'INSPECT', 'PREVIEW', 'STAGE_IMPORT')),
  status TEXT NOT NULL CHECK (status IN ('SUCCESS', 'PARTIAL', 'FAILED')),
  http_status_code INTEGER,
  records_fetched INTEGER NOT NULL DEFAULT 0,
  records_valid INTEGER NOT NULL DEFAULT 0,
  records_invalid INTEGER NOT NULL DEFAULT 0,
  records_unmapped_district INTEGER NOT NULL DEFAULT 0,
  staged_import_ref TEXT,
  source_url TEXT,
  error_summary TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  actor_user_id TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_gov_sync_counts_nonneg CHECK (
    records_fetched >= 0
    AND records_valid >= 0
    AND records_invalid >= 0
    AND records_unmapped_district >= 0
  )
);

CREATE INDEX IF NOT EXISTS idx_gov_sync_runs_source_time
  ON government_source_sync_runs (source_key, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_gov_sync_runs_import_ref
  ON government_source_sync_runs (staged_import_ref)
  WHERE staged_import_ref IS NOT NULL;

CREATE OR REPLACE FUNCTION prevent_gov_sync_run_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'government_source_sync_runs is append-only; UPDATE and DELETE are forbidden';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_gov_sync_runs_immutable ON government_source_sync_runs;
CREATE TRIGGER trg_gov_sync_runs_immutable
  BEFORE UPDATE OR DELETE ON government_source_sync_runs
  FOR EACH ROW
  EXECUTE FUNCTION prevent_gov_sync_run_mutation();

-- 4. Least-privilege runtime role grants
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'neerguard_app') THEN
    GRANT SELECT, INSERT, UPDATE ON government_data_sources TO neerguard_app;
    REVOKE DELETE, TRUNCATE ON government_data_sources FROM neerguard_app;
    GRANT SELECT, INSERT ON government_source_sync_runs TO neerguard_app;
    REVOKE UPDATE, DELETE, TRUNCATE ON government_source_sync_runs FROM neerguard_app;
  ELSE
    RAISE NOTICE 'Role neerguard_app does not exist yet. Apply least-privilege grants after creating runtime role.';
  END IF;
END $$;
