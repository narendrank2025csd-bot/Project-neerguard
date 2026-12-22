-- =============================================================================
-- PROJECT NEERGUARD — Late-PostGIS Enablement & Idempotent Geometry Backfill
--
-- Standalone operational SQL executed automatically by `migrate.ts` when
-- PostGIS becomes available AFTER migrations 0000-0006 were already applied,
-- or manually via `npm run db:postgis:enable`.
--
-- SAFETY GUARANTEES:
--   - Does NOT modify or require re-running checksummed migrations 0000-0006.
--   - Preserves ALL existing relational rows, GeoJSON columns, and lat/lng data.
--   - Never drops, truncates, or overwrites non-NULL geometries.
--   - Exits cleanly with a NOTICE when PostGIS is unavailable on the server.
--   - Gracefully reports insufficient_privilege if role cannot CREATE EXTENSION.
--   - Warns (without destroying data) if an existing `geom` column has a non-4326
--     SRID or unexpected geometry type.
--   - Isolates per-row GeoJSON parse/validity errors via EXCEPTION blocks so
--     malformed records stay NULL and are surfaced by /geographic/data-quality.
-- =============================================================================

DO $$
DECLARE
  rec RECORD;
  parsed_geom geometry;
  existing_srid INTEGER;
  existing_type TEXT;
  districts_filled INTEGER := 0;
  districts_skipped INTEGER := 0;
  zones_filled INTEGER := 0;
  zones_skipped INTEGER := 0;
  pipelines_filled INTEGER := 0;
  pipelines_skipped INTEGER := 0;
  assets_filled INTEGER := 0;
  meters_filled INTEGER := 0;
  postgis_present BOOLEAN := FALSE;
BEGIN
  SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'postgis') INTO postgis_present;

  IF NOT postgis_present THEN
    IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'postgis') THEN
      BEGIN
        CREATE EXTENSION IF NOT EXISTS postgis;
        postgis_present := TRUE;
      EXCEPTION WHEN insufficient_privilege THEN
        RAISE NOTICE 'Late-PostGIS reconciliation skipped: insufficient privileges to CREATE EXTENSION postgis. Ask a database superuser to run CREATE EXTENSION postgis, then re-run npm run db:postgis:enable.';
        RETURN;
      END;
    ELSE
      RAISE NOTICE 'Late-PostGIS reconciliation skipped: PostGIS extension is not installed on this PostgreSQL server. Fallback lat/lng + GeoJSON mode remains active.';
      RETURN;
    END IF;
  END IF;

  -- Verify existing geom column definitions (warn only; never drop or alter destructively)
  FOR rec IN
    SELECT * FROM (VALUES
      ('districts', 'MULTIPOLYGON'),
      ('distribution_zones', 'POLYGON'),
      ('pipeline_segments', 'LINESTRING'),
      ('infrastructure_assets', 'POINT'),
      ('flow_meters', 'POINT')
    ) AS expected(tbl, expected_type)
  LOOP
    SELECT gc.srid, UPPER(gc.type)
      INTO existing_srid, existing_type
      FROM geometry_columns gc
      WHERE gc.f_table_schema = 'public'
        AND gc.f_table_name = rec.tbl
        AND gc.f_geometry_column = 'geom'
      LIMIT 1;

    IF FOUND AND (existing_srid <> 4326 OR existing_type <> rec.expected_type) THEN
      RAISE WARNING 'Existing %.geom has type=% SRID=% (expected % SRID=4326). Leaving column untouched to preserve data; manual DBA review required.',
        rec.tbl, existing_type, existing_srid, rec.expected_type;
    END IF;
  END LOOP;

  -- Idempotently ensure SRID 4326 geometry columns exist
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

  -- Backfill districts.geom strictly from valid Polygon/MultiPolygon boundary_geojson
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

  -- Backfill NULL point geometries strictly from valid WGS84 numeric lat/lng
  UPDATE infrastructure_assets
    SET geom = ST_SetSRID(ST_MakePoint(lng, lat), 4326)
    WHERE geom IS NULL
      AND lat BETWEEN -90 AND 90
      AND lng BETWEEN -180 AND 180;
  GET DIAGNOSTICS assets_filled = ROW_COUNT;

  UPDATE flow_meters
    SET geom = ST_SetSRID(ST_MakePoint(lng, lat), 4326)
    WHERE geom IS NULL
      AND lat BETWEEN -90 AND 90
      AND lng BETWEEN -180 AND 180;
  GET DIAGNOSTICS meters_filled = ROW_COUNT;

  -- Idempotently ensure GIST spatial indexes exist
  CREATE INDEX IF NOT EXISTS idx_districts_geom ON districts USING GIST (geom);
  CREATE INDEX IF NOT EXISTS idx_zones_geom ON distribution_zones USING GIST (geom);
  CREATE INDEX IF NOT EXISTS idx_pipelines_geom ON pipeline_segments USING GIST (geom);
  CREATE INDEX IF NOT EXISTS idx_assets_geom ON infrastructure_assets USING GIST (geom);
  CREATE INDEX IF NOT EXISTS idx_meters_geom ON flow_meters USING GIST (geom);

  RAISE NOTICE 'Late-PostGIS reconciliation complete: districts(filled=%, skipped=%), zones(filled=%, skipped=%), pipelines(filled=%, skipped=%), assets(filled=%), meters(filled=%).',
    districts_filled, districts_skipped, zones_filled, zones_skipped, pipelines_filled, pipelines_skipped, assets_filled, meters_filled;
END $$;
