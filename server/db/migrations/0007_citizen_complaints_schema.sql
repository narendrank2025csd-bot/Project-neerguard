-- =============================================================================
-- PROJECT NEERGUARD — Migration 0007: Stage 12 Persistent Citizen Complaints
--
-- Additive, non-destructive migration introducing durable PostgreSQL storage
-- for Stage 10 Public Citizen Portal complaints and Stage 11 Complaint
-- Operations workflows.
--
-- Preserves all existing migrations 0000-0006 untouched.
-- Enforces:
--   1. Referential integrity to `districts`.
--   2. Optimistic concurrency guard (`row_version >= 1`).
--   3. Separation of duties CHECK constraint preventing self-verification.
--   4. Append-only immutability trigger on `complaint_audit_events`.
--   5. Least-privilege grants when `neerguard_app` runtime role exists.
--
-- ROLLBACK / REVERSAL (manual non-production reversal only):
--   DROP TRIGGER IF EXISTS trg_complaint_audit_events_immutable ON complaint_audit_events;
--   DROP TRIGGER IF EXISTS trg_citizen_complaints_updated_at ON citizen_complaints;
--   DROP TABLE IF EXISTS complaint_audit_events;
--   DROP TABLE IF EXISTS complaint_corrective_actions;
--   DROP TABLE IF EXISTS complaint_investigations;
--   DROP TABLE IF EXISTS complaint_assignments;
--   DROP TABLE IF EXISTS complaint_public_updates;
--   DROP TABLE IF EXISTS citizen_complaints;
--   DROP SEQUENCE IF EXISTS citizen_complaint_ref_seq;
-- =============================================================================

-- 1. Complaint enums (created idempotently)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'complaint_category') THEN
    CREATE TYPE complaint_category AS ENUM (
      'WATER_LEAKAGE',
      'PIPE_DAMAGE',
      'WATER_CONTAMINATION',
      'IRREGULAR_SUPPLY',
      'LOW_PRESSURE',
      'OVERFLOWING_TANK',
      'OTHER'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'complaint_status') THEN
    CREATE TYPE complaint_status AS ENUM (
      'SUBMITTED',
      'UNDER_REVIEW',
      'ACCEPTED',
      'ASSIGNED',
      'INVESTIGATION_IN_PROGRESS',
      'ACTION_REQUIRED',
      'RESOLVED',
      'CLOSED',
      'REJECTED'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'complaint_priority') THEN
    CREATE TYPE complaint_priority AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'infrastructure_condition') THEN
    CREATE TYPE infrastructure_condition AS ENUM ('GOOD', 'FAIR', 'POOR', 'CRITICAL');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'corrective_action_status') THEN
    CREATE TYPE corrective_action_status AS ENUM ('PLANNED', 'IN_PROGRESS', 'COMPLETED', 'BLOCKED');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'complaint_verification_outcome') THEN
    CREATE TYPE complaint_verification_outcome AS ENUM ('PENDING', 'VERIFIED', 'REWORK_REQUIRED');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'complaint_milestone_key') THEN
    CREATE TYPE complaint_milestone_key AS ENUM (
      'RECEIVED',
      'REVIEW_COMPLETED',
      'ASSIGNED_DEPT',
      'INVESTIGATION_STARTED',
      'ACTION_UNDERWAY',
      'RESOLUTION_SUBMITTED',
      'CLOSED',
      'REJECTED'
    );
  END IF;
END $$;

-- 2. Collision-free reference sequence
CREATE SEQUENCE IF NOT EXISTS citizen_complaint_ref_seq START WITH 1005 INCREMENT BY 1;

-- 3. Core citizen_complaints table
CREATE TABLE IF NOT EXISTS citizen_complaints (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_number TEXT NOT NULL UNIQUE,
  category complaint_category NOT NULL,
  district_id UUID NOT NULL REFERENCES districts(id) ON DELETE RESTRICT,
  district_code TEXT NOT NULL,
  district_name_en TEXT NOT NULL,
  district_name_ta TEXT NOT NULL,
  location TEXT NOT NULL,
  description TEXT NOT NULL,
  status complaint_status NOT NULL DEFAULT 'SUBMITTED',
  priority complaint_priority NOT NULL DEFAULT 'MEDIUM',
  assigned_department_code TEXT,
  assigned_department_en TEXT NOT NULL,
  assigned_department_ta TEXT NOT NULL,
  assigned_officer_name TEXT,
  due_at TIMESTAMPTZ NOT NULL,
  attachment_name TEXT,
  attachment_mime_type TEXT,
  attachment_size_bytes INTEGER,
  row_version INTEGER NOT NULL DEFAULT 1,
  data_origin data_origin NOT NULL DEFAULT 'MANUAL_ENTRY',
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_citizen_complaints_row_version CHECK (row_version >= 1),
  CONSTRAINT chk_citizen_complaints_attachment_size
    CHECK (attachment_size_bytes IS NULL OR (attachment_size_bytes > 0 AND attachment_size_bytes <= 5242880))
);

CREATE INDEX IF NOT EXISTS idx_citizen_complaints_district_status
  ON citizen_complaints (district_code, status);
CREATE INDEX IF NOT EXISTS idx_citizen_complaints_status_due
  ON citizen_complaints (status, due_at);
CREATE INDEX IF NOT EXISTS idx_citizen_complaints_priority_submitted
  ON citizen_complaints (priority, submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_citizen_complaints_dept_status
  ON citizen_complaints (assigned_department_code, status);

-- 4. Sanitized public milestone updates (non-PII citizen tracking projection)
CREATE TABLE IF NOT EXISTS complaint_public_updates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id UUID NOT NULL REFERENCES citizen_complaints(id) ON DELETE RESTRICT,
  status complaint_status NOT NULL,
  milestone_key complaint_milestone_key NOT NULL,
  note_en TEXT NOT NULL,
  note_ta TEXT NOT NULL,
  actor_department_en TEXT NOT NULL,
  actor_department_ta TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_complaint_public_updates_complaint
  ON complaint_public_updates (complaint_id, updated_at ASC);

-- 5. Official assignment & reassignment history (internal only)
CREATE TABLE IF NOT EXISTS complaint_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id UUID NOT NULL REFERENCES citizen_complaints(id) ON DELETE RESTRICT,
  department_code TEXT NOT NULL,
  department_name_en TEXT NOT NULL,
  department_name_ta TEXT NOT NULL,
  assigned_officer_name TEXT,
  priority complaint_priority NOT NULL,
  assignment_note TEXT,
  assigned_by_user_id TEXT NOT NULL,
  assigned_by_role user_role NOT NULL,
  is_reassignment BOOLEAN NOT NULL DEFAULT FALSE,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_complaint_assignments_complaint
  ON complaint_assignments (complaint_id, assigned_at DESC);

-- 6. Field investigations (internal only)
CREATE TABLE IF NOT EXISTS complaint_investigations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id UUID NOT NULL REFERENCES citizen_complaints(id) ON DELETE RESTRICT,
  inspection_date TEXT NOT NULL,
  findings TEXT NOT NULL,
  problem_verified BOOLEAN NOT NULL,
  infrastructure_condition infrastructure_condition NOT NULL,
  recommended_action TEXT NOT NULL,
  officer_remarks TEXT,
  evidence_name TEXT,
  evidence_mime_type TEXT,
  evidence_size_bytes INTEGER,
  recorded_by_user_id TEXT NOT NULL,
  recorded_by_role user_role NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_complaint_investigations_evidence_size
    CHECK (evidence_size_bytes IS NULL OR (evidence_size_bytes > 0 AND evidence_size_bytes <= 5242880))
);

CREATE INDEX IF NOT EXISTS idx_complaint_investigations_complaint
  ON complaint_investigations (complaint_id, recorded_at DESC);

-- 7. Corrective actions + independent verification (separation of duties enforced in SQL)
CREATE TABLE IF NOT EXISTS complaint_corrective_actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id UUID NOT NULL REFERENCES citizen_complaints(id) ON DELETE RESTRICT,
  action_description TEXT NOT NULL,
  start_date TEXT NOT NULL,
  completion_date TEXT,
  work_status corrective_action_status NOT NULL,
  remarks TEXT,
  recorded_by_user_id TEXT NOT NULL,
  recorded_by_role user_role NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  verification_outcome complaint_verification_outcome NOT NULL DEFAULT 'PENDING',
  verification_notes TEXT,
  verified_by_user_id TEXT,
  verified_by_role user_role,
  verified_at TIMESTAMPTZ,
  CONSTRAINT chk_complaint_action_distinct_verifier
    CHECK (verified_by_user_id IS NULL OR verified_by_user_id IS DISTINCT FROM recorded_by_user_id)
);

CREATE INDEX IF NOT EXISTS idx_complaint_actions_complaint
  ON complaint_corrective_actions (complaint_id, recorded_at DESC);

-- 8. Immutable append-only complaint audit trail
CREATE TABLE IF NOT EXISTS complaint_audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id UUID NOT NULL REFERENCES citizen_complaints(id) ON DELETE RESTRICT,
  complaint_reference TEXT NOT NULL,
  actor_user_id TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  previous_state complaint_status,
  new_state complaint_status,
  reason TEXT,
  timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_complaint_audit_events_complaint
  ON complaint_audit_events (complaint_id, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_complaint_audit_events_reference
  ON complaint_audit_events (complaint_reference, timestamp DESC);

-- 9. Triggers for updated_at and audit immutability
DROP TRIGGER IF EXISTS trg_citizen_complaints_updated_at ON citizen_complaints;
CREATE TRIGGER trg_citizen_complaints_updated_at
  BEFORE UPDATE ON citizen_complaints
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at_timestamp();

CREATE OR REPLACE FUNCTION prevent_complaint_audit_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'complaint_audit_events is append-only; UPDATE and DELETE are forbidden';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_complaint_audit_events_immutable ON complaint_audit_events;
CREATE TRIGGER trg_complaint_audit_events_immutable
  BEFORE UPDATE OR DELETE ON complaint_audit_events
  FOR EACH ROW
  EXECUTE FUNCTION prevent_complaint_audit_mutation();

-- 10. Optional least-privilege runtime role grants
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'neerguard_app') THEN
    GRANT SELECT, INSERT, UPDATE ON citizen_complaints TO neerguard_app;
    GRANT SELECT, INSERT ON complaint_public_updates TO neerguard_app;
    GRANT SELECT, INSERT ON complaint_assignments TO neerguard_app;
    GRANT SELECT, INSERT ON complaint_investigations TO neerguard_app;
    GRANT SELECT, INSERT, UPDATE ON complaint_corrective_actions TO neerguard_app;
    GRANT SELECT, INSERT ON complaint_audit_events TO neerguard_app;
    REVOKE UPDATE, DELETE, TRUNCATE ON complaint_audit_events FROM neerguard_app;
    GRANT USAGE, SELECT ON SEQUENCE citizen_complaint_ref_seq TO neerguard_app;
  ELSE
    RAISE NOTICE 'Role neerguard_app does not exist yet. Apply least-privilege grants after creating runtime role.';
  END IF;
END $$;
