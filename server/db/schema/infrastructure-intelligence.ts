import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import {
  INCIDENT_LINK_TYPES,
  INFRASTRUCTURE_CATEGORIES,
  INFRASTRUCTURE_DATA_SOURCES,
  INFRASTRUCTURE_HEALTH_STATUSES,
  INFRASTRUCTURE_MAINTENANCE_STATUSES,
  INFRASTRUCTURE_OPERATIONAL_STATUSES,
  RESERVOIR_DATA_QUALITIES,
  type InfrastructureTechnicalSpecs,
} from '../../../shared/infrastructure-intelligence.ts';
import {
  OBSERVATION_METHODS,
  VERIFICATION_STATUSES,
} from '../../../shared/enums.ts';
import {
  WATER_MEASUREMENT_TYPES,
  WATER_PUBLICATION_STATUSES,
  WATER_WORKFLOW_ACTIONS,
} from '../../../shared/water-resources.ts';
import { userRoleEnum } from './enums.ts';
import { infrastructureAssets } from './infrastructure.ts';
import { districts } from './jurisdiction.ts';

export const infraCategoryEnum = pgEnum('infra_category', INFRASTRUCTURE_CATEGORIES);
export const infraHealthStatusEnum = pgEnum('infra_health_status', INFRASTRUCTURE_HEALTH_STATUSES);
export const infraOperationalStatusEnum = pgEnum(
  'infra_operational_status',
  INFRASTRUCTURE_OPERATIONAL_STATUSES,
);
export const infraMaintenanceStatusEnum = pgEnum(
  'infra_maintenance_status',
  INFRASTRUCTURE_MAINTENANCE_STATUSES,
);
export const infraMaintenanceTypeEnum = pgEnum('infra_maintenance_type', [
  'PREVENTIVE',
  'CORRECTIVE',
  'EMERGENCY',
  'CALIBRATION',
  'REHABILITATION',
]);
export const infraDataSourceEnum = pgEnum('infra_data_source', INFRASTRUCTURE_DATA_SOURCES);
export const reservoirDataQualityEnum = pgEnum('reservoir_data_quality', RESERVOIR_DATA_QUALITIES);
export const infraIncidentLinkTypeEnum = pgEnum('infra_incident_link_type', INCIDENT_LINK_TYPES);
export const verificationStatusEnum = pgEnum('verification_status', VERIFICATION_STATUSES);
export const observationMethodEnum = pgEnum('observation_method', OBSERVATION_METHODS);
export const waterPublicationStatusEnum = pgEnum(
  'water_publication_status',
  WATER_PUBLICATION_STATUSES,
);
export const waterMeasurementTypeEnum = pgEnum('water_measurement_type', WATER_MEASUREMENT_TYPES);
export const waterWorkflowActionEnum = pgEnum('water_workflow_action', WATER_WORKFLOW_ACTIONS);

export const infrastructureRegistryAssets = pgTable(
  'infrastructure_registry_assets',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    assetRef: text('asset_ref').notNull().unique(),
    nameEn: text('name_en').notNull(),
    nameTa: text('name_ta').notNull(),
    category: infraCategoryEnum('category').notNull(),
    districtId: uuid('district_id')
      .notNull()
      .references(() => districts.id, { onDelete: 'restrict' }),
    districtCode: text('district_code').notNull(),
    districtNameEn: text('district_name_en').notNull(),
    districtNameTa: text('district_name_ta').notNull(),
    adminJurisdiction: text('admin_jurisdiction').notNull(),
    legacyAssetId: uuid('legacy_asset_id').references(() => infrastructureAssets.id, {
      onDelete: 'set null',
    }),
    lat: doublePrecision('lat'),
    lng: doublePrecision('lng'),
    operationalStatus: infraOperationalStatusEnum('operational_status')
      .notNull()
      .default('OPERATIONAL'),
    conditionStatus: infraHealthStatusEnum('condition_status').notNull().default('GOOD'),
    maintenanceStatus: infraMaintenanceStatusEnum('maintenance_status')
      .notNull()
      .default('UP_TO_DATE'),
    installationDate: text('installation_date'),
    capacityValue: numeric('capacity_value', { precision: 14, scale: 3 }),
    capacityUnit: text('capacity_unit'),
    lastInspectionAt: timestamp('last_inspection_at', { withTimezone: true }),
    dataSource: infraDataSourceEnum('data_source').notNull().default('VERIFIED_IMPORT'),
    isActive: boolean('is_active').notNull().default(true),
    sourceProvider: text('source_provider'),
    sourceReference: text('source_reference'),
    registeredByUserId: text('registered_by_user_id'),
    verificationStatus: verificationStatusEnum('verification_status')
      .notNull()
      .default('UNVERIFIED'),
    verifiedByUserId: text('verified_by_user_id'),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    verificationNote: text('verification_note'),
    publicationStatus: waterPublicationStatusEnum('publication_status')
      .notNull()
      .default('DRAFT'),
    publishedByUserId: text('published_by_user_id'),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    unpublishedByUserId: text('unpublished_by_user_id'),
    unpublishedAt: timestamp('unpublished_at', { withTimezone: true }),
    publicationNote: text('publication_note'),
    technicalSpecs: jsonb('technical_specs')
      .$type<InfrastructureTechnicalSpecs>()
      .notNull()
      .default({}),
    rowVersion: integer('row_version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_infra_registry_district_category').on(table.districtCode, table.category),
    index('idx_infra_registry_condition').on(table.conditionStatus, table.operationalStatus),
    index('idx_infra_registry_data_source').on(table.dataSource),
    index('idx_infra_registry_active_pub').on(
      table.isActive,
      table.verificationStatus,
      table.publicationStatus,
      table.districtCode,
    ),
    check('chk_infra_registry_row_version', sql`${table.rowVersion} >= 1`),
    check('chk_infra_registry_coords_pair', sql`(${table.lat} IS NULL) = (${table.lng} IS NULL)`),
    check(
      'chk_infra_registry_lat',
      sql`${table.lat} IS NULL OR (${table.lat} BETWEEN 7.5 AND 14.0)`,
    ),
    check(
      'chk_infra_registry_lng',
      sql`${table.lng} IS NULL OR (${table.lng} BETWEEN 76.0 AND 81.0)`,
    ),
    check(
      'chk_infra_registry_capacity',
      sql`${table.capacityValue} IS NULL OR ${table.capacityValue} > 0`,
    ),
    check(
      'chk_infra_registry_no_verified_synthetic',
      sql`NOT (${table.dataSource} = 'SYNTHETIC_DEMO' AND ${table.verificationStatus} = 'VERIFIED')`,
    ),
    check(
      'chk_infra_registry_no_published_synthetic',
      sql`NOT (${table.dataSource} = 'SYNTHETIC_DEMO' AND ${table.publicationStatus} = 'PUBLISHED')`,
    ),
    check(
      'chk_infra_registry_published_requires_verified',
      sql`NOT (${table.publicationStatus} = 'PUBLISHED' AND ${table.verificationStatus} <> 'VERIFIED')`,
    ),
    check(
      'chk_infra_registry_sod_verify',
      sql`${table.verifiedByUserId} IS NULL OR ${table.registeredByUserId} IS NULL OR ${table.verifiedByUserId} <> ${table.registeredByUserId}`,
    ),
    check(
      'chk_infra_registry_sod_publish',
      sql`${table.publishedByUserId} IS NULL OR ${table.registeredByUserId} IS NULL OR ${table.publishedByUserId} <> ${table.registeredByUserId}`,
    ),
  ],
);

export const infrastructureInspections = pgTable(
  'infrastructure_inspections',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    assetId: uuid('asset_id')
      .notNull()
      .references(() => infrastructureRegistryAssets.id, { onDelete: 'restrict' }),
    inspectionDate: text('inspection_date').notNull(),
    conditionObserved: infraHealthStatusEnum('condition_observed').notNull(),
    findings: text('findings').notNull(),
    recommendedAction: text('recommended_action').notNull(),
    recordedByUserId: text('recorded_by_user_id').notNull(),
    recordedByRole: userRoleEnum('recorded_by_role').notNull(),
    dataSource: infraDataSourceEnum('data_source').notNull().default('VERIFIED_IMPORT'),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_infra_inspections_asset').on(table.assetId, table.recordedAt)],
);

export const infrastructureMaintenanceRecords = pgTable(
  'infrastructure_maintenance_records',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    assetId: uuid('asset_id')
      .notNull()
      .references(() => infrastructureRegistryAssets.id, { onDelete: 'restrict' }),
    maintenanceType: infraMaintenanceTypeEnum('maintenance_type').notNull(),
    description: text('description').notNull(),
    maintenanceStatus: infraMaintenanceStatusEnum('maintenance_status').notNull(),
    scheduledDate: text('scheduled_date').notNull(),
    completedDate: text('completed_date'),
    remarks: text('remarks'),
    recordedByUserId: text('recorded_by_user_id').notNull(),
    recordedByRole: userRoleEnum('recorded_by_role').notNull(),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_infra_maintenance_asset').on(table.assetId, table.recordedAt)],
);

export const reservoirObservations = pgTable(
  'reservoir_observations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    assetId: uuid('asset_id')
      .notNull()
      .references(() => infrastructureRegistryAssets.id, { onDelete: 'restrict' }),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull(),
    storageCapacityMcm: numeric('storage_capacity_mcm', { precision: 14, scale: 3 }),
    storedVolumeMcm: numeric('stored_volume_mcm', { precision: 14, scale: 3 }).notNull(),
    storagePct: numeric('storage_pct', { precision: 5, scale: 2 }),
    waterLevelM: numeric('water_level_m', { precision: 10, scale: 3 }),
    inflowMld: numeric('inflow_mld', { precision: 12, scale: 3 }),
    outflowMld: numeric('outflow_mld', { precision: 12, scale: 3 }),
    dataQuality: reservoirDataQualityEnum('data_quality').notNull(),
    dataSource: infraDataSourceEnum('data_source').notNull().default('IMPORTED_UNVERIFIED'),
    recordedByUserId: text('recorded_by_user_id').notNull(),
    sourceId: text('source_id'),
    sourceName: text('source_name'),
    observationMethod: observationMethodEnum('observation_method').notNull().default('UNKNOWN'),
    ingestedAt: timestamp('ingested_at', { withTimezone: true }).notNull().defaultNow(),
    verificationStatus: verificationStatusEnum('verification_status')
      .notNull()
      .default('UNVERIFIED'),
  },
  (table) => [
    index('idx_reservoir_obs_asset_time').on(table.assetId, table.recordedAt),
    index('idx_reservoir_obs_verification').on(table.verificationStatus, table.dataSource),
    check('chk_reservoir_obs_volume_nonneg', sql`${table.storedVolumeMcm} >= 0`),
    check(
      'chk_reservoir_obs_pct_bounds',
      sql`${table.storagePct} IS NULL OR (${table.storagePct} BETWEEN 0 AND 100)`,
    ),
    check(
      'chk_reservoir_obs_level_nonneg',
      sql`${table.waterLevelM} IS NULL OR ${table.waterLevelM} >= 0`,
    ),
    check(
      'chk_reservoir_obs_inflow_nonneg',
      sql`${table.inflowMld} IS NULL OR ${table.inflowMld} >= 0`,
    ),
    check(
      'chk_reservoir_obs_outflow_nonneg',
      sql`${table.outflowMld} IS NULL OR ${table.outflowMld} >= 0`,
    ),
  ],
);

export const infrastructureStatusHistory = pgTable(
  'infrastructure_status_history',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    assetId: uuid('asset_id')
      .notNull()
      .references(() => infrastructureRegistryAssets.id, { onDelete: 'restrict' }),
    previousOperationalStatus: infraOperationalStatusEnum('previous_operational_status'),
    newOperationalStatus: infraOperationalStatusEnum('new_operational_status').notNull(),
    previousConditionStatus: infraHealthStatusEnum('previous_condition_status'),
    newConditionStatus: infraHealthStatusEnum('new_condition_status').notNull(),
    reason: text('reason').notNull(),
    actorUserId: text('actor_user_id').notNull(),
    actorRole: text('actor_role').notNull(),
    changedAt: timestamp('changed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_infra_status_history_asset').on(table.assetId, table.changedAt)],
);

export const infrastructureIncidentLinks = pgTable(
  'infrastructure_incident_links',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    assetId: uuid('asset_id')
      .notNull()
      .references(() => infrastructureRegistryAssets.id, { onDelete: 'restrict' }),
    incidentType: infraIncidentLinkTypeEnum('incident_type').notNull(),
    incidentRef: text('incident_ref').notNull(),
    note: text('note'),
    linkedByUserId: text('linked_by_user_id').notNull(),
    linkedByRole: userRoleEnum('linked_by_role').notNull(),
    linkedAt: timestamp('linked_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_infra_incident_link').on(table.assetId, table.incidentType, table.incidentRef),
    index('idx_infra_incident_links_asset').on(table.assetId, table.incidentType),
    index('idx_infra_incident_links_ref').on(table.incidentType, table.incidentRef),
  ],
);

export const waterResourceObservations = pgTable(
  'water_resource_observations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    assetId: uuid('asset_id')
      .notNull()
      .references(() => infrastructureRegistryAssets.id, { onDelete: 'restrict' }),
    measurementType: waterMeasurementTypeEnum('measurement_type').notNull(),
    value: numeric('value', { precision: 16, scale: 4 }).notNull(),
    unit: text('unit').notNull(),
    observedAt: timestamp('observed_at', { withTimezone: true }).notNull(),
    dataOrigin: infraDataSourceEnum('data_origin').notNull().default('MANUAL_ENTRY'),
    sourceProvider: text('source_provider'),
    sourceReference: text('source_reference'),
    collectionMethod: observationMethodEnum('collection_method').notNull().default('MANUAL_ENTRY'),
    recordedByUserId: text('recorded_by_user_id').notNull(),
    recordedByRole: userRoleEnum('recorded_by_role').notNull(),
    importBatchRef: text('import_batch_ref'),
    verificationStatus: verificationStatusEnum('verification_status')
      .notNull()
      .default('PENDING_VERIFICATION'),
    verifiedByUserId: text('verified_by_user_id'),
    verifiedByRole: userRoleEnum('verified_by_role'),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    verificationNote: text('verification_note'),
    publicationStatus: waterPublicationStatusEnum('publication_status')
      .notNull()
      .default('DRAFT'),
    publishedByUserId: text('published_by_user_id'),
    publishedByRole: userRoleEnum('published_by_role'),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    unpublishedByUserId: text('unpublished_by_user_id'),
    unpublishedAt: timestamp('unpublished_at', { withTimezone: true }),
    publicationNote: text('publication_note'),
    supersedesObservationId: uuid('supersedes_observation_id').references(
      (): AnyPgColumn => waterResourceObservations.id,
      { onDelete: 'restrict' },
    ),
    correctionReason: text('correction_reason'),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_wro_asset_observed').on(table.assetId, table.observedAt),
    index('idx_wro_workflow_queue').on(
      table.verificationStatus,
      table.publicationStatus,
      table.recordedAt,
    ),
    index('idx_wro_duplicate_guard').on(
      table.assetId,
      table.measurementType,
      table.observedAt,
      table.value,
      table.unit,
    ),
    check(
      'chk_wro_no_verified_synthetic',
      sql`NOT (${table.dataOrigin} = 'SYNTHETIC_DEMO' AND ${table.verificationStatus} = 'VERIFIED')`,
    ),
    check(
      'chk_wro_no_published_synthetic',
      sql`NOT (${table.dataOrigin} = 'SYNTHETIC_DEMO' AND ${table.publicationStatus} = 'PUBLISHED')`,
    ),
    check(
      'chk_wro_published_requires_verified',
      sql`NOT (${table.publicationStatus} = 'PUBLISHED' AND ${table.verificationStatus} <> 'VERIFIED')`,
    ),
    check(
      'chk_wro_sod_verify',
      sql`${table.verifiedByUserId} IS NULL OR ${table.verifiedByUserId} <> ${table.recordedByUserId}`,
    ),
    check(
      'chk_wro_sod_publish',
      sql`${table.publishedByUserId} IS NULL OR ${table.publishedByUserId} <> ${table.recordedByUserId}`,
    ),
    check(
      'chk_wro_correction_reason',
      sql`${table.supersedesObservationId} IS NULL OR ${table.correctionReason} IS NOT NULL`,
    ),
  ],
);

export const waterResourcePublicationHistory = pgTable(
  'water_resource_publication_history',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    assetId: uuid('asset_id')
      .notNull()
      .references(() => infrastructureRegistryAssets.id, { onDelete: 'restrict' }),
    assetRef: text('asset_ref').notNull(),
    action: waterWorkflowActionEnum('action').notNull(),
    previousVerificationStatus: verificationStatusEnum('previous_verification_status'),
    newVerificationStatus: verificationStatusEnum('new_verification_status'),
    previousPublicationStatus: waterPublicationStatusEnum('previous_publication_status'),
    newPublicationStatus: waterPublicationStatusEnum('new_publication_status'),
    note: text('note'),
    actorUserId: text('actor_user_id').notNull(),
    actorRole: text('actor_role').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_wrph_asset_created').on(table.assetId, table.createdAt),
    index('idx_wrph_entity').on(table.entityType, table.entityId, table.createdAt),
  ],
);
