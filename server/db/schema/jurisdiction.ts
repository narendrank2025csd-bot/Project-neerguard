import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { adminUnitTypeEnum, dataOriginEnum, utilityTypeEnum } from './enums.ts';
import { dataProvenanceBatches } from './provenance.ts';

/**
 * Models real institutional diversity across Tamil Nadu:
 * - CMWSSB (Chennai Metropolitan statutory board)
 * - Municipal Corporations (Coimbatore, Madurai, Tiruchirappalli)
 * - TWAD Board (bulk state water transmission / rural schemes)
 */
export const utilities = pgTable(
  'utilities',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    code: text('code').notNull().unique(),
    nameEn: text('name_en').notNull(),
    nameTa: text('name_ta').notNull(),
    utilityType: utilityTypeEnum('utility_type').notNull(),
    bulkSourceNote: text('bulk_source_note'),
    isSyntheticRepresentation: boolean('is_synthetic_representation').notNull().default(true),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => dataProvenanceBatches.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_utilities_type').on(table.utilityType)],
);

export const districts = pgTable(
  'districts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    code: text('code').notNull().unique(),
    nameEn: text('name_en').notNull(),
    nameTa: text('name_ta').notNull(),
    primaryUtilityId: uuid('primary_utility_id')
      .notNull()
      .references(() => utilities.id, { onDelete: 'restrict' }),
    bulkProviderUtilityId: uuid('bulk_provider_utility_id').references(() => utilities.id, {
      onDelete: 'restrict',
    }),
    centerLat: doublePrecision('center_lat').notNull(),
    centerLng: doublePrecision('center_lng').notNull(),
    boundaryGeojson: jsonb('boundary_geojson').$type<Record<string, unknown>>(),
    populationEst: integer('population_est'),
    dataOrigin: dataOriginEnum('data_origin').notNull(),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => dataProvenanceBatches.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('chk_districts_lat', sql`${table.centerLat} BETWEEN 7.5 AND 14.0`),
    check('chk_districts_lng', sql`${table.centerLng} BETWEEN 76.0 AND 81.0`),
    check(
      'chk_districts_population',
      sql`${table.populationEst} IS NULL OR ${table.populationEst} >= 0`,
    ),
    index('idx_districts_primary_utility').on(table.primaryUtilityId),
  ],
);

/**
 * Self-referencing administrative tree supporting CMWSSB (Board -> Area -> Depot)
 * alongside Municipal Corporations (Corporation -> Zone -> Ward / Division).
 * Materialized `hierarchy_path` enables fast prefix queries without recursive CTE overhead.
 */
export const administrativeUnits = pgTable(
  'administrative_units',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    districtId: uuid('district_id')
      .notNull()
      .references(() => districts.id, { onDelete: 'restrict' }),
    utilityId: uuid('utility_id')
      .notNull()
      .references(() => utilities.id, { onDelete: 'restrict' }),
    parentId: uuid('parent_id'),
    unitType: adminUnitTypeEnum('unit_type').notNull(),
    code: text('code').notNull(),
    nameEn: text('name_en').notNull(),
    nameTa: text('name_ta').notNull(),
    hierarchyPath: text('hierarchy_path').notNull(),
    depth: smallint('depth').notNull(),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => dataProvenanceBatches.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_admin_units_district_code').on(table.districtId, table.code),
    index('idx_admin_units_parent').on(table.parentId),
    index('idx_admin_units_path').on(table.hierarchyPath),
    check('chk_admin_units_no_self_parent', sql`${table.parentId} IS DISTINCT FROM ${table.id}`),
    check('chk_admin_units_depth', sql`${table.depth} BETWEEN 0 AND 6`),
  ],
);
