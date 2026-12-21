-- =============================================================================
-- PROJECT NEERGUARD — Migration 0005: Stage 8 Leakage Intelligence Schema Additions
--
-- Additive, non-destructive migration supporting:
--   1. Idempotent anomaly signal deduplication (`anomaly_events.dedup_key`).
--   2. Optimistic concurrency & update tracking (`row_version`, `updated_at`).
--   3. Explainable priority persistence (`priority_score`, `priority_band`,
--      `priority_version`, `priority_factors_json`).
--   4. Partial unique indexes preventing duplicate signals, duplicate cause
--      assessments per anomaly, and multiple simultaneous active inspections
--      per anomaly.
--   5. Supporting queue & provenance query indexes.
--
-- Notes:
--   - Does NOT modify migrations 0000-0004.
--   - Does NOT alter `shared/enums.ts` enums or add new tables (post-confirmation
--     conflicts are reconstructed deterministically from `audit_logs` +
--     `inspection_observations` ordered by `server_received_at DESC, id DESC`).
--   - Zero columns added or removed on `inspections` (Stage 10 owns execution).
--
-- ROLLBACK / REVERSAL (manual dev reversal only; preserves historical rows):
--   DROP INDEX IF EXISTS idx_anomalies_origin_window;
--   DROP INDEX IF EXISTS idx_anomalies_priority_detected;
--   DROP INDEX IF EXISTS uq_active_inspection_per_anomaly;
--   DROP INDEX IF EXISTS uq_loss_assessment_anomaly_cause;
--   DROP INDEX IF EXISTS uq_anomalies_dedup_key;
--   ALTER TABLE anomaly_events DROP CONSTRAINT IF EXISTS chk_anomalies_priority_score;
--   ALTER TABLE anomaly_events DROP CONSTRAINT IF EXISTS chk_anomalies_row_version;
--   ALTER TABLE anomaly_events DROP COLUMN IF EXISTS priority_factors_json;
--   ALTER TABLE anomaly_events DROP COLUMN IF EXISTS priority_version;
--   ALTER TABLE anomaly_events DROP COLUMN IF EXISTS priority_band;
--   ALTER TABLE anomaly_events DROP COLUMN IF EXISTS priority_score;
--   ALTER TABLE anomaly_events DROP COLUMN IF EXISTS updated_at;
--   ALTER TABLE anomaly_events DROP COLUMN IF EXISTS row_version;
--   ALTER TABLE anomaly_events DROP COLUMN IF EXISTS dedup_key;
-- =============================================================================

-- 1. Additive columns on anomaly_events
ALTER TABLE anomaly_events
  ADD COLUMN IF NOT EXISTS dedup_key TEXT;

ALTER TABLE anomaly_events
  ADD COLUMN IF NOT EXISTS row_version INTEGER NOT NULL DEFAULT 1;

ALTER TABLE anomaly_events
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE anomaly_events
  ADD COLUMN IF NOT EXISTS priority_score NUMERIC(5, 2);

ALTER TABLE anomaly_events
  ADD COLUMN IF NOT EXISTS priority_band severity_level;

ALTER TABLE anomaly_events
  ADD COLUMN IF NOT EXISTS priority_version TEXT;

ALTER TABLE anomaly_events
  ADD COLUMN IF NOT EXISTS priority_factors_json JSONB;

-- 2. Check constraints on anomaly_events
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_anomalies_row_version'
  ) THEN
    ALTER TABLE anomaly_events
      ADD CONSTRAINT chk_anomalies_row_version
      CHECK (row_version >= 1);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_anomalies_priority_score'
  ) THEN
    ALTER TABLE anomaly_events
      ADD CONSTRAINT chk_anomalies_priority_score
      CHECK (priority_score IS NULL OR priority_score BETWEEN 0 AND 100);
  END IF;
END $$;

-- 3. Partial unique indexes (integrity invariants)
CREATE UNIQUE INDEX IF NOT EXISTS uq_anomalies_dedup_key
  ON anomaly_events (dedup_key)
  WHERE dedup_key IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_loss_assessment_anomaly_cause
  ON water_loss_assessments (anomaly_id, cause_category)
  WHERE anomaly_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_active_inspection_per_anomaly
  ON inspections (anomaly_id)
  WHERE anomaly_id IS NOT NULL AND status NOT IN ('CLOSED', 'CANCELLED');

-- 4. Supporting query indexes
CREATE INDEX IF NOT EXISTS idx_anomalies_priority_detected
  ON anomaly_events (priority_score DESC, detected_at ASC);

CREATE INDEX IF NOT EXISTS idx_anomalies_origin_window
  ON anomaly_events (data_origin, window_end DESC);
