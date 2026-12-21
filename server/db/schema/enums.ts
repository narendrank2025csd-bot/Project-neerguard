import { pgEnum } from 'drizzle-orm/pg-core';
import {
  ACCOUNT_STATUSES,
  ADMIN_UNIT_TYPES,
  ANOMALY_STATUSES,
  ANOMALY_TYPES,
  CALCULATION_BASES,
  DATA_ORIGINS,
  INSPECTION_STATUSES,
  LOSS_CAUSE_CATEGORIES,
  QUALITY_FLAGS,
  SEVERITY_LEVELS,
  SUPPORTED_LOCALES,
  USER_ROLES,
  UTILITY_TYPES,
} from '../../../shared/enums.ts';

/**
 * Single source of truth: every PostgreSQL enum derives directly from shared/enums.ts
 * so TypeScript, Zod validation, API envelopes, and DB constraints cannot drift apart.
 */
export const userRoleEnum = pgEnum('user_role', USER_ROLES);
export const accountStatusEnum = pgEnum('account_status', ACCOUNT_STATUSES);
export const utilityTypeEnum = pgEnum('utility_type', UTILITY_TYPES);
export const adminUnitTypeEnum = pgEnum('admin_unit_type', ADMIN_UNIT_TYPES);
export const dataOriginEnum = pgEnum('data_origin', DATA_ORIGINS);
export const calculationBasisEnum = pgEnum('calculation_basis', CALCULATION_BASES);
export const qualityFlagEnum = pgEnum('quality_flag', QUALITY_FLAGS);
export const severityLevelEnum = pgEnum('severity_level', SEVERITY_LEVELS);
export const lossCauseCategoryEnum = pgEnum('loss_cause_category', LOSS_CAUSE_CATEGORIES);
export const anomalyTypeEnum = pgEnum('anomaly_type', ANOMALY_TYPES);
export const anomalyStatusEnum = pgEnum('anomaly_status', ANOMALY_STATUSES);
export const inspectionStatusEnum = pgEnum('inspection_status', INSPECTION_STATUSES);
export const supportedLocaleEnum = pgEnum('supported_locale', SUPPORTED_LOCALES);

export const meterTypeEnum = pgEnum('meter_type', [
  'BULK_INLET',
  'BULK_OUTLET',
  'DMA_INLET',
  'DMA_OUTLET',
  'CONSUMER_MASTER',
  'PRESSURE_SENSOR',
]);

export const meterStatusEnum = pgEnum('meter_status', [
  'ACTIVE',
  'CALIBRATION_DUE',
  'FAULTY',
  'DECOMMISSIONED',
]);

export const pipeMaterialEnum = pgEnum('pipe_material', [
  'DI',
  'CI',
  'HDPE',
  'PVC',
  'AC',
  'MS',
  'PSC',
]);

export const assetTypeEnum = pgEnum('asset_type', [
  'OVERHEAD_TANK',
  'UNDERGROUND_SUMP',
  'PUMPING_STATION',
  'CONTROL_VALVE',
  'AIR_VALVE',
  'TREATMENT_PLANT',
  'BOOSTER_STATION',
]);

export const mediaScanStatusEnum = pgEnum('media_scan_status', [
  'PENDING',
  'CLEAN',
  'REJECTED',
]);

export const verificationOutcomeEnum = pgEnum('verification_outcome', [
  'PENDING',
  'APPROVED',
  'REJECTED_REOPEN',
]);

export const auditOutcomeEnum = pgEnum('audit_outcome', [
  'ALLOW',
  'DENY',
  'ERROR',
]);

export const syncSourceEnum = pgEnum('sync_source', [
  'ONLINE',
  'OFFLINE_SYNC',
]);

export const aiMessageRoleEnum = pgEnum('ai_message_role', [
  'USER',
  'ASSISTANT',
]);

export const reportFormatEnum = pgEnum('report_format', [
  'CSV',
  'JSON',
  'PRINT_HTML',
]);
