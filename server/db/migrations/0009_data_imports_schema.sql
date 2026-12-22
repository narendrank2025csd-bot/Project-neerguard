-- Stage 14: Verified Water Data Integration & Operational Readiness
-- Additive, idempotent migration preserving 0000–0008 and existing tables untouched.
--
-- Rollback guide (manual non-production only):
--   -- DROP TABLE IF EXISTS data_import_audit_events;
--   -- DROP TABLE IF EXISTS data_import_rows;
--   -- DROP TABLE IF EXISTS data_import_batches;
--   -- DROP SEQUENCE IF EXISTS data_import_ref_seq;

CREATE SEQUENCE IF NOT EXISTS data_import_ref_seq START WITH 1001 INCREMENT BY 1;

DO $$ BEGIN
  CREATE TYPE data_import_status AS ENUM (
    'DRAFT',
    'VALIDATING',
    'VALIDATED',
    'PENDING_APPROVAL',
    'APPROVED',
    'IMPORTED',
    'REJECTED',
    'FAILED'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE data_import_dataset_category AS ENUM (
    'INFRASTRUCTURE_ASSETS',
    'RESERVOIRS',
    'TREATMENT_PLANTS',
    'PUMPING_STATIONS',
    'STORAGE_TANKS',
    'DISTRIBUTION_FACILITIES',
    'INFRASTRUCTURE_INSPECTIONS',
    'MAINTENANCE_RECORDS',
    'RESERVOIR_OBSERVATIONS'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE data_import_row_status AS ENUM (
    'VALID',
    'INVALID',
    'DUPLICATE',
    'IMPORTED'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS data_import_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  import_ref TEXT NOT NULL UNIQUE,
  dataset_category data_import_dataset_category NOT NULL,
  original_filename TEXT NOT NULL,
  source_classification infra_data_source NOT NULL DEFAULT 'VERIFIED_IMPORT',
  status data_import_status NOT NULL DEFAULT 'VALIDATED',
  district_code TEXT,
  uploaded_by_user_id TEXT NOT NULL,
  uploaded_by_role user_role NOT NULL,
  total_rows INTEGER NOT NULL DEFAULT 0,
  valid_rows INTEGER NOT NULL DEFAULT 0,
  invalid_rows INTEGER NOT NULL DEFAULT 0,
  duplicate_rows INTEGER NOT NULL DEFAULT 0,
  approved_rows INTEGER NOT NULL DEFAULT 0,
  imported_rows INTEGER NOT NULL DEFAULT 0,
  approved_by_user_id TEXT,
  approved_by_role user_role,
  approved_at TIMESTAMPTZ,
  rejection_reason TEXT,
  notes TEXT,
  imported_at TIMESTAMPTZ,
  result_summary JSONB,
  row_version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_data_import_batches_row_version CHECK (row_version >= 1),
  CONSTRAINT chk_data_import_batches_counts_nonneg CHECK (
    total_rows >= 0 AND valid_rows >= 0 AND invalid_rows >= 0
    AND duplicate_rows >= 0 AND approved_rows >= 0 AND imported_rows >= 0
  ),
  CONSTRAINT chk_data_import_distinct_approver CHECK (
    approved_by_user_id IS NULL OR approved_by_user_id IS DISTINCT FROM uploaded_by_user_id
  )
);

CREATE INDEX IF NOT EXISTS idx_data_import_batches_status
  ON data_import_batches (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_data_import_batches_district
  ON data_import_batches (district_code, dataset_category);

CREATE TABLE IF NOT EXISTS data_import_rows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL REFERENCES data_import_batches(id) ON DELETE CASCADE,
  row_number INTEGER NOT NULL,
  raw_data JSONB NOT NULL,
  normalized_data JSONB,
  validation_status data_import_row_status NOT NULL,
  errors JSONB NOT NULL DEFAULT '[]'::jsonb,
  warnings JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_duplicate BOOLEAN NOT NULL DEFAULT FALSE,
  approved_for_import BOOLEAN NOT NULL DEFAULT FALSE,
  target_asset_ref TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_data_import_batch_row UNIQUE (batch_id, row_number)
);

CREATE INDEX IF NOT EXISTS idx_data_import_rows_batch_status
  ON data_import_rows (batch_id, validation_status);

CREATE TABLE IF NOT EXISTS data_import_audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL REFERENCES data_import_batches(id) ON DELETE RESTRICT,
  action TEXT NOT NULL,
  previous_status data_import_status,
  new_status data_import_status,
  actor_user_id TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  reason TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_data_import_audit_batch
  ON data_import_audit_events (batch_id, occurred_at ASC);

CREATE OR REPLACE FUNCTION prevent_data_import_audit_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'data_import_audit_events is append-only; UPDATE and DELETE are forbidden';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_data_import_audit_events_immutable ON data_import_audit_events;
CREATE TRIGGER trg_data_import_audit_events_immutable
  BEFORE UPDATE OR DELETE ON data_import_audit_events
  FOR EACH ROW
  EXECUTE FUNCTION prevent_data_import_audit_mutation();

CREATE OR REPLACE FUNCTION touch_data_import_batches_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_data_import_batches_updated_at ON data_import_batches;
CREATE TRIGGER trg_data_import_batches_updated_at
  BEFORE UPDATE ON data_import_batches
  FOR EACH ROW
  EXECUTE FUNCTION touch_data_import_batches_updated_at();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'neerguard_app') THEN
    GRANT USAGE, SELECT ON SEQUENCE data_import_ref_seq TO neerguard_app;
    GRANT SELECT, INSERT, UPDATE ON data_import_batches TO neerguard_app;
    GRANT SELECT, INSERT, UPDATE ON data_import_rows TO neerguard_app;
    GRANT SELECT, INSERT ON data_import_audit_events TO neerguard_app;
    REVOKE UPDATE, DELETE, TRUNCATE ON data_import_audit_events FROM neerguard_app;
  END IF;
END $$;
