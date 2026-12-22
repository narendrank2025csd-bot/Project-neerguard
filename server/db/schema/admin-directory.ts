import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  doublePrecision,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import {
  ADMIN_RECORD_VERIFICATION_STATUSES,
  LOCAL_BODY_TYPES,
  URBAN_RURAL_CLASSIFICATIONS,
} from '../../../shared/tn-admin-directory.ts';

export const adminLocalBodyTypeEnum = pgEnum('admin_local_body_type', LOCAL_BODY_TYPES);
export const urbanRuralClassificationEnum = pgEnum(
  'urban_rural_classification',
  URBAN_RURAL_CLASSIFICATIONS,
);
export const adminVerificationStatusEnum = pgEnum(
  'admin_verification_status',
  ADMIN_RECORD_VERIFICATION_STATUSES,
);

/**
 * Reference directory of all 38 current Tamil Nadu revenue districts.
 * Additive to legacy GIS `districts` table so zero synthetic coordinates or
 * placeholder utilities are ever fabricated.
 */
export const tnAdminDistricts = pgTable(
  'tn_admin_districts',
  {
    id: text('id').primaryKey(), // Stable ID, e.g. 'TN-CHE'
    stateCode: text('state_code').notNull().default('TN'),
    code: text('code').notNull(),
    nameEn: text('name_en').notNull(),
    nameTa: text('name_ta').notNull(),
    alternateNamesJson: text('alternate_names_json').notNull().default('[]'),
    active: boolean('active').notNull().default(true),
    effectiveFrom: date('effective_from').notNull(),
    effectiveTo: date('effective_to'),
    sourceId: text('source_id').notNull(),
    verificationStatus: adminVerificationStatusEnum('verification_status')
      .notNull()
      .default('VERIFIED_OFFICIAL'),
    centerLat: doublePrecision('center_lat'),
    centerLng: doublePrecision('center_lng'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_tn_admin_districts_code').on(table.code),
    check('chk_tn_admin_districts_state', sql`${table.stateCode} = 'TN'`),
  ],
);

/**
 * Taluks and revenue subdivisions belonging to a district (stable ID FK).
 */
export const tnAdminSubdivisions = pgTable(
  'tn_admin_subdivisions',
  {
    id: text('id').primaryKey(),
    stateCode: text('state_code').notNull().default('TN'),
    districtCode: text('district_code')
      .notNull()
      .references(() => tnAdminDistricts.code, { onDelete: 'restrict' }),
    subdivisionType: text('subdivision_type').notNull().default('TALUK'),
    nameEn: text('name_en').notNull(),
    nameTa: text('name_ta'),
    active: boolean('active').notNull().default(true),
    effectiveFrom: date('effective_from').notNull(),
    effectiveTo: date('effective_to'),
    sourceId: text('source_id').notNull(),
    verificationStatus: adminVerificationStatusEnum('verification_status')
      .notNull()
      .default('PENDING_OFFICIAL_SYNC'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_tn_admin_subdivisions_district').on(table.districtCode, table.active),
    check(
      'chk_tn_admin_subdivisions_type',
      sql`${table.subdivisionType} IN ('TALUK', 'REVENUE_DIVISION')`,
    ),
  ],
);

/**
 * Urban & rural local bodies across Tamil Nadu linked by stable `district_code` FK.
 */
export const tnLocalBodies = pgTable(
  'tn_local_bodies',
  {
    id: text('id').primaryKey(), // Stable ID, e.g. 'TN-CORP-CHE', 'TN-DP-CBE'
    stateCode: text('state_code').notNull().default('TN'),
    districtCode: text('district_code')
      .notNull()
      .references(() => tnAdminDistricts.code, { onDelete: 'restrict' }),
    subdivisionId: text('subdivision_id').references(() => tnAdminSubdivisions.id, {
      onDelete: 'restrict',
    }),
    parentLocalBodyId: text('parent_local_body_id'),
    nameEn: text('name_en').notNull(),
    nameTa: text('name_ta').notNull(),
    localBodyType: adminLocalBodyTypeEnum('local_body_type').notNull(),
    urbanRural: urbanRuralClassificationEnum('urban_rural').notNull(),
    active: boolean('active').notNull().default(true),
    effectiveFrom: date('effective_from').notNull(),
    effectiveTo: date('effective_to'),
    sourceId: text('source_id').notNull(),
    verificationStatus: adminVerificationStatusEnum('verification_status')
      .notNull()
      .default('VERIFIED_OFFICIAL'),
    centerLat: doublePrecision('center_lat'),
    centerLng: doublePrecision('center_lng'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_tn_local_bodies_district_type').on(
      table.districtCode,
      table.urbanRural,
      table.localBodyType,
      table.active,
    ),
    check(
      'chk_tn_local_bodies_urban_rural_type',
      sql`(
        (${table.urbanRural} = 'URBAN' AND ${table.localBodyType} IN ('MUNICIPAL_CORPORATION', 'MUNICIPALITY', 'TOWN_PANCHAYAT'))
        OR
        (${table.urbanRural} = 'RURAL' AND ${table.localBodyType} IN ('DISTRICT_PANCHAYAT', 'BLOCK_PANCHAYAT', 'VILLAGE_PANCHAYAT'))
      )`,
    ),
  ],
);

/**
 * Optional verified wards linked to a local body by stable ID.
 */
export const tnAdminWards = pgTable(
  'tn_admin_wards',
  {
    id: text('id').primaryKey(),
    districtCode: text('district_code')
      .notNull()
      .references(() => tnAdminDistricts.code, { onDelete: 'restrict' }),
    localBodyId: text('local_body_id')
      .notNull()
      .references(() => tnLocalBodies.id, { onDelete: 'restrict' }),
    wardNumber: text('ward_number').notNull(),
    nameEn: text('name_en').notNull(),
    nameTa: text('name_ta'),
    active: boolean('active').notNull().default(true),
    effectiveFrom: date('effective_from').notNull(),
    effectiveTo: date('effective_to'),
    sourceId: text('source_id').notNull(),
    verificationStatus: adminVerificationStatusEnum('verification_status')
      .notNull()
      .default('PENDING_OFFICIAL_SYNC'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_tn_admin_wards_local_body').on(table.localBodyId, table.active),
    uniqueIndex('uq_tn_admin_wards_body_number').on(table.localBodyId, table.wardNumber),
  ],
);

/**
 * Optional verified towns, villages, and localities linked by stable IDs.
 */
export const tnAdminLocalities = pgTable(
  'tn_admin_localities',
  {
    id: text('id').primaryKey(),
    districtCode: text('district_code')
      .notNull()
      .references(() => tnAdminDistricts.code, { onDelete: 'restrict' }),
    subdivisionId: text('subdivision_id').references(() => tnAdminSubdivisions.id, {
      onDelete: 'restrict',
    }),
    localBodyId: text('local_body_id').references(() => tnLocalBodies.id, {
      onDelete: 'restrict',
    }),
    localityType: text('locality_type').notNull().default('LOCALITY'),
    nameEn: text('name_en').notNull(),
    nameTa: text('name_ta'),
    active: boolean('active').notNull().default(true),
    effectiveFrom: date('effective_from').notNull(),
    effectiveTo: date('effective_to'),
    sourceId: text('source_id').notNull(),
    verificationStatus: adminVerificationStatusEnum('verification_status')
      .notNull()
      .default('PENDING_OFFICIAL_SYNC'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_tn_admin_localities_district').on(table.districtCode, table.localBodyId, table.active),
    check(
      'chk_tn_admin_localities_type',
      sql`${table.localityType} IN ('TOWN', 'VILLAGE', 'LOCALITY')`,
    ),
  ],
);
