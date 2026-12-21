-- =============================================================================
-- PROJECT NEERGUARD — Migration 0002: Audit Log Immutability & Updated-At Triggers
--
-- Enforces append-only audit integrity at the database layer so neither
-- accidental application bugs nor ad-hoc queries can silently rewrite history.
-- =============================================================================

CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only; UPDATE and DELETE are forbidden';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON audit_logs;
CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION prevent_audit_log_mutation();

-- Automatic updated_at maintenance on mutable core entities
CREATE OR REPLACE FUNCTION set_updated_at_timestamp()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DO $$
DECLARE
  target_table TEXT;
BEGIN
  FOREACH target_table IN ARRAY ARRAY[
    'system_settings',
    'utilities',
    'districts',
    'administrative_units',
    'distribution_zones',
    'pipeline_segments',
    'infrastructure_assets',
    'flow_meters',
    'departments',
    'users',
    'inspections',
    'repair_records'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON %I;', target_table, target_table);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();',
      target_table,
      target_table
    );
  END LOOP;
END $$;

-- Optional least-privilege runtime role grants (executed only if role `neerguard_app` exists)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'neerguard_app') THEN
    GRANT SELECT, INSERT ON audit_logs TO neerguard_app;
    REVOKE UPDATE, DELETE, TRUNCATE ON audit_logs FROM neerguard_app;
  ELSE
    RAISE NOTICE 'Role neerguard_app does not exist yet. Apply least-privilege REVOKE/GRANT after creating runtime role.';
  END IF;
END $$;
