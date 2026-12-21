-- =============================================================================
-- PROJECT NEERGUARD — Migration 0006: Stage 9 Geographic Geometry Backfill
--
-- Additive, non-destructive, idempotent migration (does NOT modify 0000-0005):
--   1. Checks whether PostGIS is installed/available on this PostgreSQL server.
--      If unavailable, raises a non-fatal NOTICE and exits cleanly so the app
--      continues using authoritative lat/lng and GeoJSON columns.
--   2. Ensures SRID 4326 geometry columns and GIST spatial indexes exist on all
--      five geographic tables (handles instances where PostGIS was enabled
--      after migration 0001 ran).
--   3. Safely backfills NULL geometries strictly from existing valid GeoJSON
--      and numeric lat/lng columns without fabricating coordinates:
--        - districts.geom           (MultiPolygon, 4326) — wraps Polygon via ST_Multi
--        - distribution_zones.geom  (Polygon, 4326)
--        - pipeline_segments.geom   (LineString, 4326)
--        - infrastructure_assets.geom (Point, 4326)
--        - flow_meters.geom         (Point, 4326)
--   4. Skips malformed, invalid, or wrong-type GeoJSON safely via per-row
--      exception handling and emits a NOTICE count; invalid records remain NULL
--      and are surfaced by GET /api/v1/geographic/data-quality.
--
-- ROLLBACK / REVERSAL (manual dev reversal only; preserves authoritative GeoJSON/lat/lng):
--   -- Optionally clear backfilled geometries without dropping columns or historical data:
--   -- UPDATE districts SET geom = NULL;
--   -- UPDATE distribution_zones SET geom = NULL;
--   -- UPDATE pipeline_segments SET geom = NULL;
-- =============================================================================

DO $$
DECLARE
  rec RECORD;
  parsed_geom geometry;
  districts_filled INTEGER := 0;
  districts_skipped INTEGER := 0;
  zones_filled INTEGER := 0;
  zones_skipped INTEGER := 0;
  pipelines_filled INTEGER := 0;
  pipelines_skipped INTEGER := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'postgis') THEN
    IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'postgis') THEN
      CREATE EXTENSION IF NOT EXISTS postgis;
    ELSE
      RAISE NOTICE 'PostGIS extension is not installed on this PostgreSQL server. Skipping Stage 9 geometry backfill; fallback lat/lng + GeoJSON mode remains active.';
      RETURN;
    END IF;
  END IF;

  -- Idempotently ensure SRID 4326 geometry columns exist (covers late PostGIS enablement)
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

  -- Backfill districts.geom strictly from non-null Polygon/MultiPolygon boundary_geojson
  FOR rec IN
    SELECT id, boundary_geojson
    FROM districts
    WHERE geom IS NULL
      AND boundary_geojson IS NOT NULL
      AND (boundary_geojson->>'type') IN ('Polygon', 'MultiPolygon')
      AND NOT (boundary_geojson ? 'crs')
  LOOP
    BEGIN
      parsed_geom := ST_SetSRID(ST_GeomFromGeoJSON(rec.boundary_geojson::text), 4326);
      IF parsed_geom IS NOT NULL AND NOT ST_IsEmpty(parsed_geom) AND ST_IsValid(parsed_geom) THEN
        IF GeometryType(parsed_geom) = 'POLYGON' THEN
          parsed_geom := ST_Multi(parsed_geom);
        END IF;
        IF GeometryType(parsed_geom) = 'MULTIPOLYGON' THEN
          UPDATE districts SET geom = parsed_geom WHERE id = rec.id AND geom IS NULL;
          districts_filled := districts_filled + 1;
        ELSE
          districts_skipped := districts_skipped + 1;
        END IF;
      ELSE
        districts_skipped := districts_skipped + 1;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      districts_skipped := districts_skipped + 1;
      RAISE NOTICE 'Skipped invalid districts.boundary_geojson for id=%: %', rec.id, SQLERRM;
    END;
  END LOOP;

  -- Backfill distribution_zones.geom strictly from valid Polygon boundary_geojson
  FOR rec IN
    SELECT id, boundary_geojson
    FROM distribution_zones
    WHERE geom IS NULL
      AND boundary_geojson IS NOT NULL
      AND (boundary_geojson->>'type') = 'Polygon'
      AND NOT (boundary_geojson ? 'crs')
  LOOP
    BEGIN
      parsed_geom := ST_SetSRID(ST_GeomFromGeoJSON(rec.boundary_geojson::text), 4326);
      IF parsed_geom IS NOT NULL
         AND NOT ST_IsEmpty(parsed_geom)
         AND ST_IsValid(parsed_geom)
         AND GeometryType(parsed_geom) = 'POLYGON' THEN
        UPDATE distribution_zones SET geom = parsed_geom WHERE id = rec.id AND geom IS NULL;
        zones_filled := zones_filled + 1;
      ELSE
        zones_skipped := zones_skipped + 1;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      zones_skipped := zones_skipped + 1;
      RAISE NOTICE 'Skipped invalid distribution_zones.boundary_geojson for id=%: %', rec.id, SQLERRM;
    END;
  END LOOP;

  -- Backfill pipeline_segments.geom strictly from valid LineString geometry_geojson
  FOR rec IN
    SELECT id, geometry_geojson
    FROM pipeline_segments
    WHERE geom IS NULL
      AND geometry_geojson IS NOT NULL
      AND (geometry_geojson->>'type') = 'LineString'
      AND NOT (geometry_geojson ? 'crs')
  LOOP
    BEGIN
      parsed_geom := ST_SetSRID(ST_GeomFromGeoJSON(rec.geometry_geojson::text), 4326);
      IF parsed_geom IS NOT NULL
         AND NOT ST_IsEmpty(parsed_geom)
         AND ST_IsValid(parsed_geom)
         AND GeometryType(parsed_geom) = 'LINESTRING' THEN
        UPDATE pipeline_segments SET geom = parsed_geom WHERE id = rec.id AND geom IS NULL;
        pipelines_filled := pipelines_filled + 1;
      ELSE
        pipelines_skipped := pipelines_skipped + 1;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      pipelines_skipped := pipelines_skipped + 1;
      RAISE NOTICE 'Skipped invalid pipeline_segments.geometry_geojson for id=%: %', rec.id, SQLERRM;
    END;
  END LOOP;

  -- Backfill any remaining NULL point geometries from authoritative numeric lat/lng
  UPDATE infrastructure_assets
    SET geom = ST_SetSRID(ST_MakePoint(lng, lat), 4326)
    WHERE geom IS NULL
      AND lat BETWEEN -90 AND 90
      AND lng BETWEEN -180 AND 180;

  UPDATE flow_meters
    SET geom = ST_SetSRID(ST_MakePoint(lng, lat), 4326)
    WHERE geom IS NULL
      AND lat BETWEEN -90 AND 90
      AND lng BETWEEN -180 AND 180;

  -- Ensure GIST spatial indexes exist
  CREATE INDEX IF NOT EXISTS idx_districts_geom ON districts USING GIST (geom);
  CREATE INDEX IF NOT EXISTS idx_zones_geom ON distribution_zones USING GIST (geom);
  CREATE INDEX IF NOT EXISTS idx_pipelines_geom ON pipeline_segments USING GIST (geom);
  CREATE INDEX IF NOT EXISTS idx_assets_geom ON infrastructure_assets USING GIST (geom);
  CREATE INDEX IF NOT EXISTS idx_meters_geom ON flow_meters USING GIST (geom);

  RAISE NOTICE 'Stage 9 geometry backfill complete: districts(filled=%, skipped=%), zones(filled=%, skipped=%), pipelines(filled=%, skipped=%).',
    districts_filled, districts_skipped, zones_filled, zones_skipped, pipelines_filled, pipelines_skipped;
END $$;
