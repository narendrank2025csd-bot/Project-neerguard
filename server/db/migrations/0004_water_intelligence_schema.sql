-- =============================================================================
-- PROJECT NEERGUARD — Migration 0004: Stage 7 Water Intelligence Schema Additions
--
-- Additive, non-destructive migration supporting:
--   1. flow_meters.decommissioned_at lifecycle boundary.
--   2. meter_window_schedules for historical reading-window intervals and transitions.
--   3. Conditional overlap-exclusion constraints (requires btree_gist + clean existing data).
--   4. Water-balance snapshot query index covering (zone_id, calculation_version, data_origin, period_end).
--
-- UNIQUE CONSTRAINT RECONCILIATION NOTE:
--   `water_balance_snapshots` already enforces:
--     UNIQUE (zone_id, period_start, period_end, calculation_version)
--   Notice `data_origin` is NOT part of that existing constraint, so only one row
--   per (zone, exact period, calculation_version) can exist regardless of origin.
--   This migration preserves `uq_balance_zone_period_version` for Stage 3/6 compatibility.
--   Stage 7 recomputation therefore filters by explicit (calculation_version, data_origin)
--   and rejects overwriting a snapshot belonging to a different data_origin unless
--   explicitly authorised, rather than silently mixing origins in place.
--
-- ROLLBACK / REVERSAL (manual dev reversal only; preserves data if skipped):
--   ALTER TABLE water_balance_snapshots DROP CONSTRAINT IF EXISTS ex_balance_zone_version_no_overlap;
--   DROP INDEX IF EXISTS idx_balance_zone_version_origin_end;
--   DROP TABLE IF EXISTS meter_window_schedules;
--   ALTER TABLE flow_meters DROP CONSTRAINT IF EXISTS chk_meters_decommissioned_after_install;
--   ALTER TABLE flow_meters DROP COLUMN IF EXISTS decommissioned_at;
-- =============================================================================

-- 1. Meter decommissioning lifecycle column (nullable for active assets)
ALTER TABLE flow_meters
  ADD COLUMN IF NOT EXISTS decommissioned_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_meters_decommissioned_after_install'
  ) THEN
    ALTER TABLE flow_meters
      ADD CONSTRAINT chk_meters_decommissioned_after_install
      CHECK (
        decommissioned_at IS NULL
        OR installed_at IS NULL
        OR decommissioned_at >= (installed_at::TIMESTAMP AT TIME ZONE 'UTC')
      );
  END IF;
END $$;

-- 2. Historical reading-window schedule table
CREATE TABLE IF NOT EXISTS meter_window_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  meter_id UUID NOT NULL REFERENCES flow_meters(id) ON DELETE RESTRICT,
  reading_window_minutes INTEGER NOT NULL,
  effective_from TIMESTAMPTZ NOT NULL,
  effective_to TIMESTAMPTZ,
  reason TEXT,
  data_origin data_origin NOT NULL,
  batch_id UUID NOT NULL REFERENCES data_provenance_batches(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_meter_window_positive CHECK (reading_window_minutes > 0),
  CONSTRAINT chk_meter_window_range_order CHECK (effective_to IS NULL OR effective_to > effective_from)
);

CREATE INDEX IF NOT EXISTS idx_meter_window_schedule_meter_from
  ON meter_window_schedules (meter_id, effective_from);

-- 3. Supporting index for Stage 7 version + origin pinned balance lookups
CREATE INDEX IF NOT EXISTS idx_balance_zone_version_origin_end
  ON water_balance_snapshots (zone_id, calculation_version, data_origin, period_end);

-- 4. Attempt optional btree_gist + safe overlap exclusion checks
--    NEVER deletes or overwrites historical records if overlaps exist.
DO $$
DECLARE
  has_btree_gist BOOLEAN := FALSE;
  snapshot_conflict_count INTEGER := 0;
  schedule_conflict_count INTEGER := 0;
BEGIN
  BEGIN
    CREATE EXTENSION IF NOT EXISTS btree_gist;
  EXCEPTION
    WHEN insufficient_privilege OR undefined_file THEN
      RAISE NOTICE 'btree_gist extension is not available; overlap exclusion constraints skipped. Application-level advisory locks and checks remain enforced.';
  END;

  SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'btree_gist')
    INTO has_btree_gist;

  IF NOT has_btree_gist THEN
    RETURN;
  END IF;

  -- 4a. Inspect existing meter_window_schedules for overlaps before adding exclusion
  SELECT COUNT(*)
    INTO schedule_conflict_count
    FROM meter_window_schedules a
    JOIN meter_window_schedules b
      ON a.meter_id = b.meter_id
     AND a.id < b.id
     AND tstzrange(a.effective_from, COALESCE(a.effective_to, 'infinity'::TIMESTAMPTZ), '[)')
         && tstzrange(b.effective_from, COALESCE(b.effective_to, 'infinity'::TIMESTAMPTZ), '[)');

  IF schedule_conflict_count > 0 THEN
    RAISE NOTICE 'Detected % overlapping row pairs in meter_window_schedules; skipping ex_meter_window_no_overlap. Resolve manually without silent deletion.', schedule_conflict_count;
  ELSIF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ex_meter_window_no_overlap'
  ) THEN
    ALTER TABLE meter_window_schedules
      ADD CONSTRAINT ex_meter_window_no_overlap
      EXCLUDE USING gist (
        meter_id WITH =,
        tstzrange(effective_from, COALESCE(effective_to, 'infinity'::TIMESTAMPTZ), '[)') WITH &&
      );
  END IF;

  -- 4b. Inspect existing water_balance_snapshots for overlapping periods within same (zone_id, calculation_version)
  SELECT COUNT(*)
    INTO snapshot_conflict_count
    FROM water_balance_snapshots a
    JOIN water_balance_snapshots b
      ON a.zone_id = b.zone_id
     AND a.calculation_version = b.calculation_version
     AND a.id < b.id
     AND daterange(a.period_start, a.period_end, '[]')
         && daterange(b.period_start, b.period_end, '[]');

  IF snapshot_conflict_count > 0 THEN
    RAISE NOTICE 'Detected % overlapping snapshot pairs in water_balance_snapshots; skipping ex_balance_zone_version_no_overlap. Stage 7 read-time canonical cover policy will exclude dominated rows without silent deletion.', snapshot_conflict_count;
  ELSIF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ex_balance_zone_version_no_overlap'
  ) THEN
    ALTER TABLE water_balance_snapshots
      ADD CONSTRAINT ex_balance_zone_version_no_overlap
      EXCLUDE USING gist (
        zone_id WITH =,
        calculation_version WITH =,
        daterange(period_start, period_end, '[]') WITH &&
      );
  END IF;
END $$;
