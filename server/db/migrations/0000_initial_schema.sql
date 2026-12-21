-- =============================================================================
-- PROJECT NEERGUARD — Migration 0000: Initial Relational Schema (29 Tables)
-- Target: PostgreSQL 15+ (PostGIS geometry added conditionally in 0001)
-- Note: Every enum value matches shared/enums.ts & server/db/schema/enums.ts.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. Enums
-- -----------------------------------------------------------------------------
CREATE TYPE user_role AS ENUM ('GOV_ADMIN', 'ENGINEER', 'FIELD_OFFICER', 'SYSTEM_ADMIN');
CREATE TYPE account_status AS ENUM ('PENDING_APPROVAL', 'ACTIVE', 'SUSPENDED', 'REVOKED');
CREATE TYPE utility_type AS ENUM ('METRO_BOARD', 'MUNICIPAL_CORP', 'BULK_STATE_BOARD');
CREATE TYPE admin_unit_type AS ENUM (
  'STATE', 'BOARD', 'CORPORATION', 'REGION', 'CIRCLE', 'ZONE', 'AREA', 'DIVISION', 'DEPOT', 'WARD'
);
CREATE TYPE data_origin AS ENUM (
  'SYNTHETIC_DEMO', 'MANUAL_ENTRY', 'IMPORTED_OPERATIONAL', 'SENSOR_IOT'
);
CREATE TYPE calculation_basis AS ENUM (
  'MEASURED', 'DERIVED_BALANCE', 'MODEL_ESTIMATE', 'INTERPOLATED'
);
CREATE TYPE quality_flag AS ENUM (
  'VERIFIED', 'PROVISIONAL', 'SUSPECT', 'MISSING_INTERPOLATED', 'SIMULATED'
);
CREATE TYPE severity_level AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');
CREATE TYPE loss_cause_category AS ENUM (
  'PHYSICAL_LEAKAGE',
  'METER_INACCURACY',
  'UNBILLED_AUTHORIZED',
  'UNAUTHORIZED_USE',
  'BILLING_LAG',
  'DATA_ERROR',
  'UNCLASSIFIED'
);
CREATE TYPE anomaly_type AS ENUM (
  'NIGHT_FLOW_SPIKE',
  'MASS_BALANCE_GAP',
  'PRESSURE_DROP',
  'METER_DRIFT_SUSPECTED',
  'STEP_INCREASE',
  'DEMAND_PATTERN_SHIFT'
);
CREATE TYPE anomaly_status AS ENUM (
  'NEW',
  'UNDER_REVIEW',
  'ESCALATED_TO_INSPECTION',
  'CONFIRMED_LEAK',
  'METER_FAULT_SUSPECTED',
  'AUTHORIZED_UNMETERED',
  'FALSE_POSITIVE',
  'RESOLVED'
);
CREATE TYPE inspection_status AS ENUM (
  'OPEN',
  'ASSIGNED',
  'IN_PROGRESS',
  'CONFIRMED_LEAK',
  'REPAIR_ASSIGNED',
  'REPAIR_IN_PROGRESS',
  'REPAIR_COMPLETED',
  'PENDING_VERIFICATION',
  'VERIFIED',
  'VERIFICATION_REJECTED',
  'METER_FAULT_REFERRED',
  'AUTHORIZED_UNMETERED',
  'FALSE_POSITIVE',
  'CLOSED',
  'CANCELLED'
);
CREATE TYPE supported_locale AS ENUM ('en', 'ta');
CREATE TYPE meter_type AS ENUM (
  'BULK_INLET', 'BULK_OUTLET', 'DMA_INLET', 'DMA_OUTLET', 'CONSUMER_MASTER', 'PRESSURE_SENSOR'
);
CREATE TYPE meter_status AS ENUM ('ACTIVE', 'CALIBRATION_DUE', 'FAULTY', 'DECOMMISSIONED');
CREATE TYPE pipe_material AS ENUM ('DI', 'CI', 'HDPE', 'PVC', 'AC', 'MS', 'PSC');
CREATE TYPE asset_type AS ENUM (
  'OVERHEAD_TANK',
  'UNDERGROUND_SUMP',
  'PUMPING_STATION',
  'CONTROL_VALVE',
  'AIR_VALVE',
  'TREATMENT_PLANT',
  'BOOSTER_STATION'
);
CREATE TYPE media_scan_status AS ENUM ('PENDING', 'CLEAN', 'REJECTED');
CREATE TYPE verification_outcome AS ENUM ('PENDING', 'APPROVED', 'REJECTED_REOPEN');
CREATE TYPE audit_outcome AS ENUM ('ALLOW', 'DENY', 'ERROR');
CREATE TYPE sync_source AS ENUM ('ONLINE', 'OFFLINE_SYNC');
CREATE TYPE ai_message_role AS ENUM ('USER', 'ASSISTANT');
CREATE TYPE report_format AS ENUM ('CSV', 'JSON', 'PRINT_HTML');

-- -----------------------------------------------------------------------------
-- 2. Provenance & System Configuration
-- -----------------------------------------------------------------------------
CREATE TABLE data_provenance_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_code TEXT NOT NULL UNIQUE,
  data_origin data_origin NOT NULL,
  source_name TEXT NOT NULL,
  source_description TEXT NOT NULL,
  is_synthetic BOOLEAN NOT NULL DEFAULT TRUE,
  generator_version TEXT,
  checksum_sha256 TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_provenance_batches_origin ON data_provenance_batches (data_origin);

CREATE TABLE system_settings (
  key TEXT PRIMARY KEY,
  value_json JSONB NOT NULL,
  description TEXT NOT NULL,
  updated_by UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 3. Jurisdiction & Utilities
-- -----------------------------------------------------------------------------
CREATE TABLE utilities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name_en TEXT NOT NULL,
  name_ta TEXT NOT NULL,
  utility_type utility_type NOT NULL,
  bulk_source_note TEXT,
  is_synthetic_representation BOOLEAN NOT NULL DEFAULT TRUE,
  batch_id UUID NOT NULL REFERENCES data_provenance_batches (id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_utilities_type ON utilities (utility_type);

CREATE TABLE districts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name_en TEXT NOT NULL,
  name_ta TEXT NOT NULL,
  primary_utility_id UUID NOT NULL REFERENCES utilities (id) ON DELETE RESTRICT,
  bulk_provider_utility_id UUID REFERENCES utilities (id) ON DELETE RESTRICT,
  center_lat DOUBLE PRECISION NOT NULL,
  center_lng DOUBLE PRECISION NOT NULL,
  boundary_geojson JSONB,
  population_est INTEGER,
  data_origin data_origin NOT NULL,
  batch_id UUID NOT NULL REFERENCES data_provenance_batches (id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_districts_lat CHECK (center_lat BETWEEN 7.5 AND 14.0),
  CONSTRAINT chk_districts_lng CHECK (center_lng BETWEEN 76.0 AND 81.0),
  CONSTRAINT chk_districts_population CHECK (population_est IS NULL OR population_est >= 0)
);
CREATE INDEX idx_districts_primary_utility ON districts (primary_utility_id);

CREATE TABLE administrative_units (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  district_id UUID NOT NULL REFERENCES districts (id) ON DELETE RESTRICT,
  utility_id UUID NOT NULL REFERENCES utilities (id) ON DELETE RESTRICT,
  parent_id UUID REFERENCES administrative_units (id) ON DELETE RESTRICT,
  unit_type admin_unit_type NOT NULL,
  code TEXT NOT NULL,
  name_en TEXT NOT NULL,
  name_ta TEXT NOT NULL,
  hierarchy_path TEXT NOT NULL,
  depth SMALLINT NOT NULL,
  batch_id UUID NOT NULL REFERENCES data_provenance_batches (id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_admin_units_no_self_parent CHECK (parent_id IS DISTINCT FROM id),
  CONSTRAINT chk_admin_units_depth CHECK (depth BETWEEN 0 AND 6)
);
CREATE UNIQUE INDEX uq_admin_units_district_code ON administrative_units (district_id, code);
CREATE INDEX idx_admin_units_parent ON administrative_units (parent_id);
CREATE INDEX idx_admin_units_path ON administrative_units (hierarchy_path);

-- -----------------------------------------------------------------------------
-- 4. Infrastructure
-- -----------------------------------------------------------------------------
CREATE TABLE distribution_zones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name_en TEXT NOT NULL,
  name_ta TEXT NOT NULL,
  district_id UUID NOT NULL REFERENCES districts (id) ON DELETE RESTRICT,
  admin_unit_id UUID NOT NULL REFERENCES administrative_units (id) ON DELETE RESTRICT,
  area_sqkm NUMERIC(10, 3),
  estimated_connections INTEGER,
  metered_connections INTEGER,
  unmetered_connections INTEGER,
  estimated_population INTEGER,
  target_supply_mld NUMERIC(10, 3),
  center_lat DOUBLE PRECISION NOT NULL,
  center_lng DOUBLE PRECISION NOT NULL,
  boundary_geojson JSONB NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  data_origin data_origin NOT NULL,
  batch_id UUID NOT NULL REFERENCES data_provenance_batches (id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_zones_lat CHECK (center_lat BETWEEN 7.5 AND 14.0),
  CONSTRAINT chk_zones_lng CHECK (center_lng BETWEEN 76.0 AND 81.0),
  CONSTRAINT chk_zones_connections CHECK (
    (estimated_connections IS NULL OR estimated_connections >= 0)
    AND (metered_connections IS NULL OR metered_connections >= 0)
    AND (unmetered_connections IS NULL OR unmetered_connections >= 0)
  )
);
CREATE INDEX idx_zones_district ON distribution_zones (district_id);
CREATE INDEX idx_zones_admin_unit ON distribution_zones (admin_unit_id);

CREATE TABLE pipeline_segments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  segment_code TEXT NOT NULL UNIQUE,
  zone_id UUID NOT NULL REFERENCES distribution_zones (id) ON DELETE RESTRICT,
  name_en TEXT NOT NULL,
  name_ta TEXT NOT NULL,
  material pipe_material NOT NULL,
  diameter_mm INTEGER NOT NULL,
  length_m NUMERIC(10, 2) NOT NULL,
  installed_year INTEGER,
  nominal_pressure_bar NUMERIC(5, 2),
  condition_score NUMERIC(5, 2),
  geometry_geojson JSONB NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  data_origin data_origin NOT NULL,
  batch_id UUID NOT NULL REFERENCES data_provenance_batches (id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_pipelines_diameter CHECK (diameter_mm > 0),
  CONSTRAINT chk_pipelines_length CHECK (length_m > 0),
  CONSTRAINT chk_pipelines_condition CHECK (condition_score IS NULL OR condition_score BETWEEN 0 AND 100)
);
CREATE INDEX idx_pipelines_zone ON pipeline_segments (zone_id);

CREATE TABLE infrastructure_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_code TEXT NOT NULL UNIQUE,
  zone_id UUID NOT NULL REFERENCES distribution_zones (id) ON DELETE RESTRICT,
  asset_type asset_type NOT NULL,
  name_en TEXT NOT NULL,
  name_ta TEXT NOT NULL,
  capacity_kl NUMERIC(12, 2),
  commissioned_year INTEGER,
  operational_status TEXT NOT NULL DEFAULT 'OPERATIONAL',
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  data_origin data_origin NOT NULL,
  batch_id UUID NOT NULL REFERENCES data_provenance_batches (id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_assets_lat CHECK (lat BETWEEN 7.5 AND 14.0),
  CONSTRAINT chk_assets_lng CHECK (lng BETWEEN 76.0 AND 81.0),
  CONSTRAINT chk_assets_capacity CHECK (capacity_kl IS NULL OR capacity_kl >= 0)
);
CREATE INDEX idx_assets_zone_type ON infrastructure_assets (zone_id, asset_type);

CREATE TABLE flow_meters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  meter_code TEXT NOT NULL UNIQUE,
  zone_id UUID NOT NULL REFERENCES distribution_zones (id) ON DELETE RESTRICT,
  pipeline_segment_id UUID REFERENCES pipeline_segments (id) ON DELETE SET NULL,
  meter_type meter_type NOT NULL,
  manufacturer TEXT,
  accuracy_class TEXT,
  uncertainty_pct NUMERIC(5, 2) NOT NULL DEFAULT 2.00,
  installed_at DATE,
  last_calibrated_at DATE,
  status meter_status NOT NULL DEFAULT 'ACTIVE',
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  external_sensor_id TEXT UNIQUE,
  data_origin data_origin NOT NULL,
  batch_id UUID NOT NULL REFERENCES data_provenance_batches (id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_meters_uncertainty CHECK (uncertainty_pct BETWEEN 0 AND 30),
  CONSTRAINT chk_meters_lat CHECK (lat BETWEEN 7.5 AND 14.0),
  CONSTRAINT chk_meters_lng CHECK (lng BETWEEN 76.0 AND 81.0)
);
CREATE INDEX idx_meters_zone_type ON flow_meters (zone_id, meter_type);

-- -----------------------------------------------------------------------------
-- 5. Identity, Departments & RBAC Scopes
-- -----------------------------------------------------------------------------
CREATE TABLE departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name_en TEXT NOT NULL,
  name_ta TEXT NOT NULL,
  utility_id UUID REFERENCES utilities (id) ON DELETE RESTRICT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_departments_utility ON departments (utility_id);

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  firebase_uid TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  role user_role,
  status account_status NOT NULL DEFAULT 'PENDING_APPROVAL',
  department_id UUID REFERENCES departments (id) ON DELETE SET NULL,
  preferred_locale supported_locale NOT NULL DEFAULT 'en',
  phone TEXT,
  approved_by UUID REFERENCES users (id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_users_status_role ON users (status, role);

-- Deferred FK linking system_settings.updated_by -> users.id
ALTER TABLE system_settings
  ADD CONSTRAINT fk_system_settings_updated_by
  FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL;

CREATE TABLE user_district_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  district_id UUID NOT NULL REFERENCES districts (id) ON DELETE RESTRICT,
  assigned_by UUID REFERENCES users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX uq_user_district_assignment ON user_district_assignments (user_id, district_id);
CREATE INDEX idx_user_district_assignments_district ON user_district_assignments (district_id);

CREATE TABLE user_zone_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  zone_id UUID NOT NULL REFERENCES distribution_zones (id) ON DELETE RESTRICT,
  assigned_by UUID REFERENCES users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX uq_user_zone_assignment ON user_zone_assignments (user_id, zone_id);
CREATE INDEX idx_user_zone_assignments_zone ON user_zone_assignments (zone_id);

-- -----------------------------------------------------------------------------
-- 6. Telemetry Readings (Dual Partial Unique Indexes for Idempotency)
-- -----------------------------------------------------------------------------
CREATE TABLE telemetry_readings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  meter_id UUID NOT NULL REFERENCES flow_meters (id) ON DELETE RESTRICT,
  zone_id UUID NOT NULL REFERENCES distribution_zones (id) ON DELETE RESTRICT,
  recorded_at TIMESTAMPTZ NOT NULL,
  flow_rate_lps NUMERIC(12, 4),
  volume_kl NUMERIC(14, 4),
  pressure_bar NUMERIC(6, 3),
  reading_window_minutes INTEGER NOT NULL DEFAULT 60,
  data_origin data_origin NOT NULL,
  quality_flag quality_flag NOT NULL,
  external_event_id TEXT,
  payload_hash TEXT NOT NULL,
  batch_id UUID NOT NULL REFERENCES data_provenance_batches (id) ON DELETE RESTRICT,
  ingested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_telemetry_has_measurement CHECK (
    flow_rate_lps IS NOT NULL OR volume_kl IS NOT NULL OR pressure_bar IS NOT NULL
  ),
  CONSTRAINT chk_telemetry_non_negative CHECK (
    (flow_rate_lps IS NULL OR flow_rate_lps >= 0)
    AND (volume_kl IS NULL OR volume_kl >= 0)
    AND (pressure_bar IS NULL OR pressure_bar >= 0)
  ),
  CONSTRAINT chk_telemetry_window_positive CHECK (reading_window_minutes > 0)
);

-- Strict event-level idempotency when external_event_id is present
CREATE UNIQUE INDEX uq_telemetry_meter_ext_event
  ON telemetry_readings (meter_id, external_event_id)
  WHERE external_event_id IS NOT NULL;

-- Deterministic idempotency when external_event_id is NULL (avoids PG NULL != NULL gap)
CREATE UNIQUE INDEX uq_telemetry_meter_window_null_ext
  ON telemetry_readings (meter_id, recorded_at, reading_window_minutes, data_origin)
  WHERE external_event_id IS NULL;

CREATE INDEX idx_telemetry_zone_recorded ON telemetry_readings (zone_id, recorded_at);
CREATE INDEX idx_telemetry_meter_recorded ON telemetry_readings (meter_id, recorded_at);

-- -----------------------------------------------------------------------------
-- 7. Consumption & Water-Balance Accounting
-- -----------------------------------------------------------------------------
CREATE TABLE consumption_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  zone_id UUID NOT NULL REFERENCES distribution_zones (id) ON DELETE RESTRICT,
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  billed_metered_kl NUMERIC(14, 3) NOT NULL DEFAULT 0,
  billed_unmetered_kl NUMERIC(14, 3) NOT NULL DEFAULT 0,
  unbilled_metered_kl NUMERIC(14, 3) NOT NULL DEFAULT 0,
  unbilled_unmetered_kl NUMERIC(14, 3) NOT NULL DEFAULT 0,
  billing_lag_adjustment_kl NUMERIC(14, 3) NOT NULL DEFAULT 0,
  estimation_uncertainty_pct NUMERIC(5, 2) NOT NULL DEFAULT 5.00,
  data_origin data_origin NOT NULL,
  quality_flag quality_flag NOT NULL,
  batch_id UUID NOT NULL REFERENCES data_provenance_batches (id) ON DELETE RESTRICT,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_consumption_period_order CHECK (period_end >= period_start),
  CONSTRAINT chk_consumption_non_negative_volumes CHECK (
    billed_metered_kl >= 0
    AND billed_unmetered_kl >= 0
    AND unbilled_metered_kl >= 0
    AND unbilled_unmetered_kl >= 0
  )
);
CREATE UNIQUE INDEX uq_consumption_zone_period_origin
  ON consumption_records (zone_id, period_start, period_end, data_origin);

CREATE TABLE water_balance_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  zone_id UUID NOT NULL REFERENCES distribution_zones (id) ON DELETE RESTRICT,
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  calculation_version TEXT NOT NULL,
  calculation_basis calculation_basis NOT NULL DEFAULT 'DERIVED_BALANCE',
  siv_inflow_kl NUMERIC(14, 3) NOT NULL,
  siv_export_kl NUMERIC(14, 3) NOT NULL DEFAULT 0,
  system_input_volume_kl NUMERIC(14, 3) NOT NULL,
  billed_authorised_kl NUMERIC(14, 3) NOT NULL,
  unbilled_authorised_kl NUMERIC(14, 3) NOT NULL,
  authorised_consumption_kl NUMERIC(14, 3) NOT NULL,
  nrw_kl NUMERIC(14, 3) NOT NULL,
  nrw_pct NUMERIC(6, 2),
  ufw_kl NUMERIC(14, 3) NOT NULL,
  ufw_pct NUMERIC(6, 2),
  apparent_losses_est_kl NUMERIC(14, 3) NOT NULL,
  estimated_residual_real_loss_kl NUMERIC(14, 3) NOT NULL,
  uncertainty_margin_kl NUMERIC(14, 3) NOT NULL,
  data_completeness_pct NUMERIC(5, 2) NOT NULL,
  confidence_score NUMERIC(5, 2) NOT NULL,
  confidence_band TEXT NOT NULL,
  diagnostic_flags_json JSONB NOT NULL,
  assumptions_json JSONB NOT NULL,
  dominant_hypothesis loss_cause_category NOT NULL,
  data_origin data_origin NOT NULL,
  batch_id UUID NOT NULL REFERENCES data_provenance_batches (id) ON DELETE RESTRICT,
  computed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_balance_period_order CHECK (period_end >= period_start),
  CONSTRAINT chk_balance_confidence CHECK (confidence_score BETWEEN 0 AND 100),
  CONSTRAINT chk_balance_completeness CHECK (data_completeness_pct BETWEEN 0 AND 100)
);
CREATE UNIQUE INDEX uq_balance_zone_period_version
  ON water_balance_snapshots (zone_id, period_start, period_end, calculation_version);
CREATE INDEX idx_balance_zone_period ON water_balance_snapshots (zone_id, period_end);

-- -----------------------------------------------------------------------------
-- 8. Leakage Intelligence & Predictive Analytics
-- -----------------------------------------------------------------------------
CREATE TABLE anomaly_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  zone_id UUID NOT NULL REFERENCES distribution_zones (id) ON DELETE RESTRICT,
  pipeline_segment_id UUID REFERENCES pipeline_segments (id) ON DELETE SET NULL,
  meter_id UUID REFERENCES flow_meters (id) ON DELETE SET NULL,
  anomaly_type anomaly_type NOT NULL,
  severity severity_level NOT NULL,
  status anomaly_status NOT NULL DEFAULT 'NEW',
  detected_at TIMESTAMPTZ NOT NULL,
  window_start TIMESTAMPTZ NOT NULL,
  window_end TIMESTAMPTZ NOT NULL,
  observed_value NUMERIC(14, 4) NOT NULL,
  baseline_value NUMERIC(14, 4) NOT NULL,
  deviation_score NUMERIC(8, 4) NOT NULL,
  unit TEXT NOT NULL,
  estimated_excess_kl NUMERIC(14, 3),
  calculation_basis calculation_basis NOT NULL DEFAULT 'MODEL_ESTIMATE',
  engine_name TEXT NOT NULL,
  engine_version TEXT NOT NULL,
  explanation_factors_json JSONB NOT NULL,
  triaged_by UUID REFERENCES users (id) ON DELETE SET NULL,
  triaged_at TIMESTAMPTZ,
  triage_notes TEXT,
  data_origin data_origin NOT NULL,
  batch_id UUID NOT NULL REFERENCES data_provenance_batches (id) ON DELETE RESTRICT,
  CONSTRAINT chk_anomalies_window_order CHECK (window_end >= window_start)
);
CREATE INDEX idx_anomalies_zone_status ON anomaly_events (zone_id, status);
CREATE INDEX idx_anomalies_severity_detected ON anomaly_events (severity, detected_at);

CREATE TABLE water_loss_assessments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  anomaly_id UUID REFERENCES anomaly_events (id) ON DELETE RESTRICT,
  snapshot_id UUID REFERENCES water_balance_snapshots (id) ON DELETE RESTRICT,
  zone_id UUID NOT NULL REFERENCES distribution_zones (id) ON DELETE RESTRICT,
  cause_category loss_cause_category NOT NULL,
  probability_pct NUMERIC(5, 2) NOT NULL,
  calculation_basis calculation_basis NOT NULL DEFAULT 'MODEL_ESTIMATE',
  evidence_summary TEXT NOT NULL,
  is_field_verified BOOLEAN NOT NULL DEFAULT FALSE,
  data_origin data_origin NOT NULL,
  batch_id UUID NOT NULL REFERENCES data_provenance_batches (id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_loss_assessments_prob CHECK (probability_pct BETWEEN 0 AND 100),
  CONSTRAINT chk_loss_assessments_parent CHECK (anomaly_id IS NOT NULL OR snapshot_id IS NOT NULL)
);
CREATE INDEX idx_loss_assessments_zone ON water_loss_assessments (zone_id);

CREATE TABLE predictive_risk_scores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  zone_id UUID NOT NULL REFERENCES distribution_zones (id) ON DELETE RESTRICT,
  pipeline_segment_id UUID REFERENCES pipeline_segments (id) ON DELETE SET NULL,
  model_name TEXT NOT NULL,
  model_version TEXT NOT NULL,
  calculation_basis calculation_basis NOT NULL DEFAULT 'MODEL_ESTIMATE',
  forecast_horizon_days INTEGER NOT NULL,
  risk_score NUMERIC(5, 2) NOT NULL,
  risk_band severity_level NOT NULL,
  uncertainty_band_pct NUMERIC(5, 2) NOT NULL,
  contributing_factors_json JSONB NOT NULL,
  data_origin data_origin NOT NULL,
  batch_id UUID NOT NULL REFERENCES data_provenance_batches (id) ON DELETE RESTRICT,
  computed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_risk_score_range CHECK (risk_score BETWEEN 0 AND 100),
  CONSTRAINT chk_risk_horizon_positive CHECK (forecast_horizon_days > 0),
  CONSTRAINT chk_risk_uncertainty_range CHECK (uncertainty_band_pct BETWEEN 0 AND 100)
);
CREATE INDEX idx_risk_scores_zone_computed ON predictive_risk_scores (zone_id, computed_at);

-- -----------------------------------------------------------------------------
-- 9. Maintenance & Field Operations
-- -----------------------------------------------------------------------------
CREATE TABLE inspections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_order_code TEXT NOT NULL UNIQUE,
  zone_id UUID NOT NULL REFERENCES distribution_zones (id) ON DELETE RESTRICT,
  pipeline_segment_id UUID REFERENCES pipeline_segments (id) ON DELETE SET NULL,
  anomaly_id UUID REFERENCES anomaly_events (id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT,
  priority severity_level NOT NULL,
  status inspection_status NOT NULL DEFAULT 'OPEN',
  created_by UUID REFERENCES users (id) ON DELETE SET NULL,
  assigned_to UUID REFERENCES users (id) ON DELETE SET NULL,
  due_at TIMESTAMPTZ,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  client_submission_id UUID UNIQUE,
  row_version INTEGER NOT NULL DEFAULT 1,
  data_origin data_origin NOT NULL,
  batch_id UUID NOT NULL REFERENCES data_provenance_batches (id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_inspections_row_version CHECK (row_version >= 1)
);
CREATE INDEX idx_inspections_zone_status ON inspections (zone_id, status);
CREATE INDEX idx_inspections_assigned_status ON inspections (assigned_to, status);

CREATE TABLE inspection_observations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  inspection_id UUID NOT NULL REFERENCES inspections (id) ON DELETE RESTRICT,
  submitted_by UUID REFERENCES users (id) ON DELETE SET NULL,
  observed_cause loss_cause_category NOT NULL,
  estimated_leak_lps NUMERIC(10, 3),
  meter_condition_note TEXT,
  notes TEXT NOT NULL,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  client_submission_id UUID UNIQUE,
  client_recorded_at TIMESTAMPTZ,
  server_received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sync_source sync_source NOT NULL DEFAULT 'ONLINE',
  CONSTRAINT chk_observations_leak_non_negative CHECK (
    estimated_leak_lps IS NULL OR estimated_leak_lps >= 0
  )
);
CREATE INDEX idx_observations_inspection ON inspection_observations (inspection_id);

CREATE TABLE inspection_media (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  inspection_id UUID NOT NULL REFERENCES inspections (id) ON DELETE RESTRICT,
  observation_id UUID REFERENCES inspection_observations (id) ON DELETE SET NULL,
  uploaded_by UUID REFERENCES users (id) ON DELETE SET NULL,
  storage_provider TEXT NOT NULL,
  object_key TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  sha256_checksum TEXT NOT NULL,
  caption TEXT,
  scan_status media_scan_status NOT NULL DEFAULT 'PENDING',
  client_submission_id UUID UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_media_size_bounds CHECK (size_bytes > 0 AND size_bytes <= 10485760)
);
CREATE INDEX idx_media_inspection ON inspection_media (inspection_id);

CREATE TABLE repair_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  inspection_id UUID NOT NULL REFERENCES inspections (id) ON DELETE RESTRICT,
  performed_by UUID REFERENCES users (id) ON DELETE SET NULL,
  action_taken TEXT NOT NULL,
  materials_used TEXT,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  estimated_loss_saved_kl_day NUMERIC(12, 3),
  status TEXT NOT NULL,
  client_submission_id UUID UNIQUE,
  row_version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_repairs_row_version CHECK (row_version >= 1),
  CONSTRAINT chk_repairs_saved_non_negative CHECK (
    estimated_loss_saved_kl_day IS NULL OR estimated_loss_saved_kl_day >= 0
  )
);
CREATE INDEX idx_repairs_inspection ON repair_records (inspection_id);

CREATE TABLE repair_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  inspection_id UUID NOT NULL REFERENCES inspections (id) ON DELETE RESTRICT,
  repair_record_id UUID NOT NULL REFERENCES repair_records (id) ON DELETE RESTRICT,
  submitted_by UUID REFERENCES users (id) ON DELETE SET NULL,
  reviewed_by UUID REFERENCES users (id) ON DELETE SET NULL,
  post_repair_flow_note TEXT,
  outcome verification_outcome NOT NULL DEFAULT 'PENDING',
  review_notes TEXT,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at TIMESTAMPTZ,
  client_submission_id UUID UNIQUE,
  CONSTRAINT chk_verification_distinct_reviewer CHECK (
    reviewed_by IS NULL OR reviewed_by IS DISTINCT FROM submitted_by
  )
);
CREATE INDEX idx_verifications_inspection ON repair_verifications (inspection_id);

-- -----------------------------------------------------------------------------
-- 10. AI Governance (Read-Only Assistant Records)
-- -----------------------------------------------------------------------------
CREATE TABLE ai_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  scope_context_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_ai_conversations_user ON ai_conversations (user_id, created_at);

CREATE TABLE ai_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES ai_conversations (id) ON DELETE CASCADE,
  role ai_message_role NOT NULL,
  content TEXT NOT NULL,
  model_name TEXT,
  disclaimer_shown BOOLEAN NOT NULL DEFAULT TRUE,
  contains_synthetic_data BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_ai_messages_conversation ON ai_messages (conversation_id, created_at);

CREATE TABLE ai_citations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id UUID NOT NULL REFERENCES ai_messages (id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL,
  entity_id UUID NOT NULL,
  metric_snapshot_json JSONB NOT NULL
);
CREATE INDEX idx_ai_citations_message ON ai_citations (message_id);

-- -----------------------------------------------------------------------------
-- 11. Reporting & Immutable Audit Logs
-- -----------------------------------------------------------------------------
CREATE TABLE report_exports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requested_by UUID REFERENCES users (id) ON DELETE SET NULL,
  report_type TEXT NOT NULL,
  format report_format NOT NULL,
  filters_json JSONB NOT NULL,
  data_origin_summary TEXT NOT NULL,
  row_count INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_report_exports_row_count CHECK (row_count >= 0)
);
CREATE INDEX idx_report_exports_requester ON report_exports (requested_by, created_at);

CREATE TABLE audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES users (id) ON DELETE SET NULL,
  actor_role_snapshot TEXT,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT,
  outcome audit_outcome NOT NULL,
  request_id TEXT,
  ip_address TEXT,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  prev_hash TEXT,
  entry_hash TEXT NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_audit_logs_occurred_at ON audit_logs (occurred_at);
CREATE INDEX idx_audit_logs_actor_time ON audit_logs (actor_user_id, occurred_at);
CREATE INDEX idx_audit_logs_resource ON audit_logs (resource_type, resource_id);
CREATE INDEX idx_audit_logs_action ON audit_logs (action);
