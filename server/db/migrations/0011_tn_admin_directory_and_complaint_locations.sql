-- =============================================================================
-- Migration 0011: Tamil Nadu Administrative Directory & Structured Complaint Locations
-- =============================================================================
-- Forward-only, additive migration (Stage 15B).
-- Never modifies migrations 0000-0010 or existing rows in `districts` / `citizen_complaints`.
-- Leaves coordinates NULL where authoritative spatial boundaries are not yet verified.
-- =============================================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'admin_local_body_type') THEN
    CREATE TYPE admin_local_body_type AS ENUM (
      'MUNICIPAL_CORPORATION',
      'MUNICIPALITY',
      'TOWN_PANCHAYAT',
      'DISTRICT_PANCHAYAT',
      'BLOCK_PANCHAYAT',
      'VILLAGE_PANCHAYAT'
    );
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'urban_rural_classification') THEN
    CREATE TYPE urban_rural_classification AS ENUM ('URBAN', 'RURAL');
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'admin_verification_status') THEN
    CREATE TYPE admin_verification_status AS ENUM (
      'VERIFIED_OFFICIAL',
      'PENDING_OFFICIAL_SYNC',
      'PENDING_BULK_IMPORT'
    );
  END IF;
END $$;

-- 1. All 38 Tamil Nadu revenue districts (administrative reference only; nullable coords)
CREATE TABLE IF NOT EXISTS tn_admin_districts (
  id TEXT PRIMARY KEY,
  state_code TEXT NOT NULL DEFAULT 'TN',
  code TEXT NOT NULL,
  name_en TEXT NOT NULL,
  name_ta TEXT NOT NULL,
  alternate_names_json TEXT NOT NULL DEFAULT '[]',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  effective_from DATE NOT NULL,
  effective_to DATE,
  source_id TEXT NOT NULL,
  verification_status admin_verification_status NOT NULL DEFAULT 'VERIFIED_OFFICIAL',
  center_lat DOUBLE PRECISION,
  center_lng DOUBLE PRECISION,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_tn_admin_districts_state CHECK (state_code = 'TN')
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_tn_admin_districts_code
  ON tn_admin_districts (code);

-- 2. Taluks / revenue subdivisions
CREATE TABLE IF NOT EXISTS tn_admin_subdivisions (
  id TEXT PRIMARY KEY,
  state_code TEXT NOT NULL DEFAULT 'TN',
  district_code TEXT NOT NULL REFERENCES tn_admin_districts (code) ON DELETE RESTRICT,
  subdivision_type TEXT NOT NULL DEFAULT 'TALUK',
  name_en TEXT NOT NULL,
  name_ta TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  effective_from DATE NOT NULL,
  effective_to DATE,
  source_id TEXT NOT NULL,
  verification_status admin_verification_status NOT NULL DEFAULT 'PENDING_OFFICIAL_SYNC',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_tn_admin_subdivisions_type
    CHECK (subdivision_type IN ('TALUK', 'REVENUE_DIVISION'))
);

CREATE INDEX IF NOT EXISTS idx_tn_admin_subdivisions_district
  ON tn_admin_subdivisions (district_code, active);

-- 3. Urban & rural local bodies linked by stable district code
CREATE TABLE IF NOT EXISTS tn_local_bodies (
  id TEXT PRIMARY KEY,
  state_code TEXT NOT NULL DEFAULT 'TN',
  district_code TEXT NOT NULL REFERENCES tn_admin_districts (code) ON DELETE RESTRICT,
  subdivision_id TEXT REFERENCES tn_admin_subdivisions (id) ON DELETE RESTRICT,
  parent_local_body_id TEXT,
  name_en TEXT NOT NULL,
  name_ta TEXT NOT NULL,
  local_body_type admin_local_body_type NOT NULL,
  urban_rural urban_rural_classification NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  effective_from DATE NOT NULL,
  effective_to DATE,
  source_id TEXT NOT NULL,
  verification_status admin_verification_status NOT NULL DEFAULT 'VERIFIED_OFFICIAL',
  center_lat DOUBLE PRECISION,
  center_lng DOUBLE PRECISION,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_tn_local_bodies_urban_rural_type CHECK (
    (urban_rural = 'URBAN' AND local_body_type IN ('MUNICIPAL_CORPORATION', 'MUNICIPALITY', 'TOWN_PANCHAYAT'))
    OR
    (urban_rural = 'RURAL' AND local_body_type IN ('DISTRICT_PANCHAYAT', 'BLOCK_PANCHAYAT', 'VILLAGE_PANCHAYAT'))
  )
);

CREATE INDEX IF NOT EXISTS idx_tn_local_bodies_district_type
  ON tn_local_bodies (district_code, urban_rural, local_body_type, active);

-- 4. Optional verified wards
CREATE TABLE IF NOT EXISTS tn_admin_wards (
  id TEXT PRIMARY KEY,
  district_code TEXT NOT NULL REFERENCES tn_admin_districts (code) ON DELETE RESTRICT,
  local_body_id TEXT NOT NULL REFERENCES tn_local_bodies (id) ON DELETE RESTRICT,
  ward_number TEXT NOT NULL,
  name_en TEXT NOT NULL,
  name_ta TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  effective_from DATE NOT NULL,
  effective_to DATE,
  source_id TEXT NOT NULL,
  verification_status admin_verification_status NOT NULL DEFAULT 'PENDING_OFFICIAL_SYNC',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tn_admin_wards_local_body
  ON tn_admin_wards (local_body_id, active);

CREATE UNIQUE INDEX IF NOT EXISTS uq_tn_admin_wards_body_number
  ON tn_admin_wards (local_body_id, ward_number);

-- 5. Optional verified towns / villages / localities
CREATE TABLE IF NOT EXISTS tn_admin_localities (
  id TEXT PRIMARY KEY,
  district_code TEXT NOT NULL REFERENCES tn_admin_districts (code) ON DELETE RESTRICT,
  subdivision_id TEXT REFERENCES tn_admin_subdivisions (id) ON DELETE RESTRICT,
  local_body_id TEXT REFERENCES tn_local_bodies (id) ON DELETE RESTRICT,
  locality_type TEXT NOT NULL DEFAULT 'LOCALITY',
  name_en TEXT NOT NULL,
  name_ta TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  effective_from DATE NOT NULL,
  effective_to DATE,
  source_id TEXT NOT NULL,
  verification_status admin_verification_status NOT NULL DEFAULT 'PENDING_OFFICIAL_SYNC',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_tn_admin_localities_type
    CHECK (locality_type IN ('TOWN', 'VILLAGE', 'LOCALITY'))
);

CREATE INDEX IF NOT EXISTS idx_tn_admin_localities_district
  ON tn_admin_localities (district_code, local_body_id, active);

-- 6. Backward-compatible nullable location hierarchy columns on citizen_complaints
-- Preserves all existing rows and does not alter `district_id` FK from migration 0007.
ALTER TABLE citizen_complaints
  ADD COLUMN IF NOT EXISTS state_code TEXT NOT NULL DEFAULT 'TN',
  ADD COLUMN IF NOT EXISTS subdivision_id TEXT,
  ADD COLUMN IF NOT EXISTS local_body_id TEXT,
  ADD COLUMN IF NOT EXISTS local_body_type TEXT,
  ADD COLUMN IF NOT EXISTS urban_rural TEXT,
  ADD COLUMN IF NOT EXISTS ward_id TEXT,
  ADD COLUMN IF NOT EXISTS ward_label TEXT,
  ADD COLUMN IF NOT EXISTS locality_id TEXT,
  ADD COLUMN IF NOT EXISTS manual_locality TEXT,
  ADD COLUMN IF NOT EXISTS address_landmark TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_citizen_complaints_urban_rural'
  ) THEN
    ALTER TABLE citizen_complaints
      ADD CONSTRAINT chk_citizen_complaints_urban_rural
      CHECK (urban_rural IS NULL OR urban_rural IN ('URBAN', 'RURAL'));
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_citizen_complaints_local_body_type'
  ) THEN
    ALTER TABLE citizen_complaints
      ADD CONSTRAINT chk_citizen_complaints_local_body_type
      CHECK (
        local_body_type IS NULL OR local_body_type IN (
          'MUNICIPAL_CORPORATION',
          'MUNICIPALITY',
          'TOWN_PANCHAYAT',
          'DISTRICT_PANCHAYAT',
          'BLOCK_PANCHAYAT',
          'VILLAGE_PANCHAYAT'
        )
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_citizen_complaints_local_body_status
  ON citizen_complaints (local_body_id, status);

-- 7. Least-privilege runtime grants for `neerguard_app` when role exists
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'neerguard_app') THEN
    GRANT SELECT ON
      tn_admin_districts,
      tn_admin_subdivisions,
      tn_local_bodies,
      tn_admin_wards,
      tn_admin_localities
    TO neerguard_app;
  END IF;
END $$;
