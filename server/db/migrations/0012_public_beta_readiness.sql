-- =============================================================================
-- Migration 0012: Production Database Readiness & All-38-District Complaints
-- =============================================================================
-- Forward-only, additive, idempotent migration (Stage 15F).
-- Preserves historical migrations 0000-0011 and all existing records.
--
-- Purpose:
--   Allow citizen complaints from all 38 official Tamil Nadu revenue districts
--   (stored in `tn_admin_districts`, migration 0011) to persist in PostgreSQL
--   even before an operational `districts` row exists for that district,
--   without fabricating placeholder rows in `districts`.
-- =============================================================================

-- 1. Make operational `districts` FK nullable while keeping ON DELETE RESTRICT
ALTER TABLE citizen_complaints
  ALTER COLUMN district_id DROP NOT NULL;

-- 2. Enforce canonical Tamil Nadu district code format (e.g. TN-CHE, TN-MDU)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_citizen_complaints_district_code_format'
  ) THEN
    ALTER TABLE citizen_complaints
      ADD CONSTRAINT chk_citizen_complaints_district_code_format
      CHECK (district_code ~ '^TN-[A-Z]{2,4}$');
  END IF;
END $$;

-- 3. Composite index for fast per-district citizen status & recency queries across all 38 districts
CREATE INDEX IF NOT EXISTS idx_citizen_complaints_admin_district_status
  ON citizen_complaints (district_code, status, submitted_at DESC);
