-- =============================================================================
-- PROJECT NEERGUARD — Migration 0001: Optional PostGIS Geometry Columns (SRID 4326)
--
-- Checks whether PostGIS is available on the target PostgreSQL instance.
-- If available: enables PostGIS, adds spatial geometry columns, backfills
-- points from lat/lng, and creates GIST spatial indexes.
-- If unavailable: emits a NOTICE and exits cleanly so local dev continues on
-- authoritative numeric lat/lng and GeoJSON columns.
-- =============================================================================

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'postgis') THEN
    CREATE EXTENSION IF NOT EXISTS postgis;

    ALTER TABLE districts
      ADD COLUMN IF NOT EXISTS geom geometry(MultiPolygon, 4326);
    ALTER TABLE distribution_zones
      ADD COLUMN IF NOT EXISTS geom geometry(Polygon, 4326);
    ALTER TABLE pipeline_segments
      ADD COLUMN IF NOT EXISTS geom geometry(LineString, 4326);
    ALTER TABLE infrastructure_assets
      ADD COLUMN IF NOT EXISTS geom geometry(Point, 4326);
    ALTER TABLE flow_meters
      ADD COLUMN IF NOT EXISTS geom geometry(Point, 4326);

    UPDATE infrastructure_assets
      SET geom = ST_SetSRID(ST_MakePoint(lng, lat), 4326)
      WHERE geom IS NULL;
    UPDATE flow_meters
      SET geom = ST_SetSRID(ST_MakePoint(lng, lat), 4326)
      WHERE geom IS NULL;

    CREATE INDEX IF NOT EXISTS idx_districts_geom ON districts USING GIST (geom);
    CREATE INDEX IF NOT EXISTS idx_zones_geom ON distribution_zones USING GIST (geom);
    CREATE INDEX IF NOT EXISTS idx_pipelines_geom ON pipeline_segments USING GIST (geom);
    CREATE INDEX IF NOT EXISTS idx_assets_geom ON infrastructure_assets USING GIST (geom);
    CREATE INDEX IF NOT EXISTS idx_meters_geom ON flow_meters USING GIST (geom);
  ELSE
    RAISE NOTICE 'PostGIS extension is not installed on this PostgreSQL server. Continuing with lat/lng + GeoJSON columns.';
  END IF;
END $$;
