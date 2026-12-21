import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  assetTypeEnum,
  dataOriginEnum,
  meterStatusEnum,
  meterTypeEnum,
  pipeMaterialEnum,
} from './enums.ts';
import { administrativeUnits, districts } from './jurisdiction.ts';
import { dataProvenanceBatches } from './provenance.ts';

/**
 * District Metered Areas (DMAs) — primary operational accounting unit.
 * GeoJSON is stored alongside optional PostGIS `geom` columns added in 0001_postgis_optional.sql.
 */
export const distributionZones = pgTable(
  'distribution_zones',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    code: text('code').notNull().unique(),
    nameEn: text('name_en').notNull(),
    nameTa: text('name_ta').notNull(),
    districtId: uuid('district_id')
      .notNull()
      .references(() => districts.id, { onDelete: 'restrict' }),
    adminUnitId: uuid('admin_unit_id')
      .notNull()
      .references(() => administrativeUnits.id, { onDelete: 'restrict' }),
    areaSqkm: numeric('area_sqkm', { precision: 10, scale: 3 }),
    estimatedConnections: integer('estimated_connections'),
    meteredConnections: integer('metered_connections'),
    unmeteredConnections: integer('unmetered_connections'),
    estimatedPopulation: integer('estimated_population'),
    targetSupplyMld: numeric('target_supply_mld', { precision: 10, scale: 3 }),
    centerLat: doublePrecision('center_lat').notNull(),
    centerLng: doublePrecision('center_lng').notNull(),
    boundaryGeojson: jsonb('boundary_geojson').$type<Record<string, unknown>>().notNull(),
    isActive: boolean('is_active').notNull().default(true),
    dataOrigin: dataOriginEnum('data_origin').notNull(),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => dataProvenanceBatches.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_zones_district').on(table.districtId),
    index('idx_zones_admin_unit').on(table.adminUnitId),
    check('chk_zones_lat', sql`${table.centerLat} BETWEEN 7.5 AND 14.0`),
    check('chk_zones_lng', sql`${table.centerLng} BETWEEN 76.0 AND 81.0`),
    check(
      'chk_zones_connections',
      sql`(${table.estimatedConnections} IS NULL OR ${table.estimatedConnections} >= 0) AND (${table.meteredConnections} IS NULL OR ${table.meteredConnections} >= 0) AND (${table.unmeteredConnections} IS NULL OR ${table.unmeteredConnections} >= 0)`,
    ),
  ],
);

export const pipelineSegments = pgTable(
  'pipeline_segments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    segmentCode: text('segment_code').notNull().unique(),
    zoneId: uuid('zone_id')
      .notNull()
      .references(() => distributionZones.id, { onDelete: 'restrict' }),
    nameEn: text('name_en').notNull(),
    nameTa: text('name_ta').notNull(),
    material: pipeMaterialEnum('material').notNull(),
    diameterMm: integer('diameter_mm').notNull(),
    lengthM: numeric('length_m', { precision: 10, scale: 2 }).notNull(),
    installedYear: integer('installed_year'),
    nominalPressureBar: numeric('nominal_pressure_bar', { precision: 5, scale: 2 }),
    conditionScore: numeric('condition_score', { precision: 5, scale: 2 }),
    geometryGeojson: jsonb('geometry_geojson').$type<Record<string, unknown>>().notNull(),
    isActive: boolean('is_active').notNull().default(true),
    dataOrigin: dataOriginEnum('data_origin').notNull(),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => dataProvenanceBatches.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_pipelines_zone').on(table.zoneId),
    check('chk_pipelines_diameter', sql`${table.diameterMm} > 0`),
    check('chk_pipelines_length', sql`${table.lengthM} > 0`),
    check(
      'chk_pipelines_condition',
      sql`${table.conditionScore} IS NULL OR (${table.conditionScore} BETWEEN 0 AND 100)`,
    ),
  ],
);

/**
 * Physical point assets supporting distribution (overhead tanks, sumps, valves, pumping stations).
 * Added explicitly to Stage 3 schema & docs/DATABASE.md (29 total tables).
 */
export const infrastructureAssets = pgTable(
  'infrastructure_assets',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    assetCode: text('asset_code').notNull().unique(),
    zoneId: uuid('zone_id')
      .notNull()
      .references(() => distributionZones.id, { onDelete: 'restrict' }),
    assetType: assetTypeEnum('asset_type').notNull(),
    nameEn: text('name_en').notNull(),
    nameTa: text('name_ta').notNull(),
    capacityKl: numeric('capacity_kl', { precision: 12, scale: 2 }),
    commissionedYear: integer('commissioned_year'),
    operationalStatus: text('operational_status').notNull().default('OPERATIONAL'),
    lat: doublePrecision('lat').notNull(),
    lng: doublePrecision('lng').notNull(),
    dataOrigin: dataOriginEnum('data_origin').notNull(),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => dataProvenanceBatches.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_assets_zone_type').on(table.zoneId, table.assetType),
    check('chk_assets_lat', sql`${table.lat} BETWEEN 7.5 AND 14.0`),
    check('chk_assets_lng', sql`${table.lng} BETWEEN 76.0 AND 81.0`),
    check('chk_assets_capacity', sql`${table.capacityKl} IS NULL OR ${table.capacityKl} >= 0`),
  ],
);

export const flowMeters = pgTable(
  'flow_meters',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    meterCode: text('meter_code').notNull().unique(),
    zoneId: uuid('zone_id')
      .notNull()
      .references(() => distributionZones.id, { onDelete: 'restrict' }),
    pipelineSegmentId: uuid('pipeline_segment_id').references(() => pipelineSegments.id, {
      onDelete: 'set null',
    }),
    meterType: meterTypeEnum('meter_type').notNull(),
    manufacturer: text('manufacturer'),
    accuracyClass: text('accuracy_class'),
    uncertaintyPct: numeric('uncertainty_pct', { precision: 5, scale: 2 }).notNull().default('2.00'),
    installedAt: date('installed_at'),
    lastCalibratedAt: date('last_calibrated_at'),
    decommissionedAt: timestamp('decommissioned_at', { withTimezone: true }),
    status: meterStatusEnum('status').notNull().default('ACTIVE'),
    lat: doublePrecision('lat').notNull(),
    lng: doublePrecision('lng').notNull(),
    externalSensorId: text('external_sensor_id').unique(),
    dataOrigin: dataOriginEnum('data_origin').notNull(),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => dataProvenanceBatches.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_meters_zone_type').on(table.zoneId, table.meterType),
    check('chk_meters_uncertainty', sql`${table.uncertaintyPct} BETWEEN 0 AND 30`),
    check('chk_meters_lat', sql`${table.lat} BETWEEN 7.5 AND 14.0`),
    check('chk_meters_lng', sql`${table.lng} BETWEEN 76.0 AND 81.0`),
  ],
);

/**
 * Historical reading-window schedule per flow meter supporting interval transitions
 * (e.g., 1440-minute daily reporting migrating to 60-minute hourly SCADA telemetry).
 * Overlap exclusion (btree_gist tstzrange) is applied conditionally in migration 0004.
 */
export const meterWindowSchedules = pgTable(
  'meter_window_schedules',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    meterId: uuid('meter_id')
      .notNull()
      .references(() => flowMeters.id, { onDelete: 'restrict' }),
    readingWindowMinutes: integer('reading_window_minutes').notNull(),
    effectiveFrom: timestamp('effective_from', { withTimezone: true }).notNull(),
    effectiveTo: timestamp('effective_to', { withTimezone: true }),
    reason: text('reason'),
    dataOrigin: dataOriginEnum('data_origin').notNull(),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => dataProvenanceBatches.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_meter_window_schedule_meter_from').on(table.meterId, table.effectiveFrom),
    check('chk_meter_window_positive', sql`${table.readingWindowMinutes} > 0`),
    check(
      'chk_meter_window_range_order',
      sql`${table.effectiveTo} IS NULL OR ${table.effectiveTo} > ${table.effectiveFrom}`,
    ),
  ],
);
