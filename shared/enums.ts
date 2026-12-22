/**
 * Canonical NEERGUARD domain enums shared across client, server, and tests.
 */

export const USER_ROLES = [
  'GOV_ADMIN',
  'ENGINEER',
  'FIELD_OFFICER',
  'SYSTEM_ADMIN',
] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const ACCOUNT_STATUSES = [
  'PENDING_APPROVAL',
  'APPROVED',
  'REJECTED',
  'SUSPENDED',
] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export const UTILITY_TYPES = [
  'METRO_BOARD',
  'MUNICIPAL_CORP',
  'BULK_STATE_BOARD',
] as const;
export type UtilityType = (typeof UTILITY_TYPES)[number];

export const ADMIN_UNIT_TYPES = [
  'STATE',
  'BOARD',
  'CORPORATION',
  'REGION',
  'CIRCLE',
  'ZONE',
  'AREA',
  'DIVISION',
  'DEPOT',
  'WARD',
] as const;
export type AdminUnitType = (typeof ADMIN_UNIT_TYPES)[number];

/**
 * Orthogonal provenance taxonomy:
 * - UNIFIED_DATA_ORIGINS is the canonical Stage 15A classification of WHERE a record came from.
 * - LEGACY_DATA_ORIGINS tracks retired identifiers retained strictly for backward compatibility.
 * - DATA_ORIGINS retains the Stage 0-9 PostgreSQL `data_origin` enum values for existing queries.
 * - VERIFICATION_STATUSES captures whether a record has passed authorised verification.
 * - CONNECTIVITY_STATUSES captures live feed/telemetry connectivity separately from origin.
 * - CALCULATION_BASES captures HOW a value was produced.
 */
export const UNIFIED_DATA_ORIGINS = [
  'SYNTHETIC_DEMO',
  'MANUAL_ENTRY',
  'IMPORTED_UNVERIFIED',
  'VERIFIED_IMPORT',
  'LIVE_OPERATIONAL',
  'SENSOR_IOT',
] as const;
export type UnifiedDataOrigin = (typeof UNIFIED_DATA_ORIGINS)[number];

export const LEGACY_DATA_ORIGINS = ['IMPORTED_OPERATIONAL'] as const;
export type LegacyDataOrigin = (typeof LEGACY_DATA_ORIGINS)[number];

export const DATA_ORIGINS = [
  'SYNTHETIC_DEMO',
  'MANUAL_ENTRY',
  'IMPORTED_OPERATIONAL',
  'SENSOR_IOT',
] as const;
export type DataOrigin = (typeof DATA_ORIGINS)[number];

export const VERIFICATION_STATUSES = [
  'UNVERIFIED',
  'PENDING_VERIFICATION',
  'VERIFIED',
  'REJECTED',
] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

export const CONNECTIVITY_STATUSES = [
  'CONNECTED',
  'DISCONNECTED',
  'UNKNOWN',
  'NOT_CONNECTED',
] as const;
export type ConnectivityStatus = (typeof CONNECTIVITY_STATUSES)[number];

export const OBSERVATION_METHODS = [
  'SYNTHETIC_GENERATOR',
  'MANUAL_STAFF_GAUGE',
  'MANUAL_ENTRY',
  'CSV_BATCH_IMPORT',
  'AUTOMATED_TELEMETRY',
  'API_SYNC',
  'UNKNOWN',
] as const;
export type ObservationMethod = (typeof OBSERVATION_METHODS)[number];

export const CALCULATION_BASES = [
  'MEASURED',
  'DERIVED_BALANCE',
  'MODEL_ESTIMATE',
  'INTERPOLATED',
] as const;
export type CalculationBasis = (typeof CALCULATION_BASES)[number];

export const QUALITY_FLAGS = [
  'VERIFIED',
  'PROVISIONAL',
  'SUSPECT',
  'MISSING_INTERPOLATED',
  'SIMULATED',
] as const;
export type QualityFlag = (typeof QUALITY_FLAGS)[number];

export const SEVERITY_LEVELS = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export type SeverityLevel = (typeof SEVERITY_LEVELS)[number];

export const LOSS_CAUSE_CATEGORIES = [
  'PHYSICAL_LEAKAGE',
  'METER_INACCURACY',
  'UNBILLED_AUTHORIZED',
  'UNAUTHORIZED_USE',
  'BILLING_LAG',
  'DATA_ERROR',
  'UNCLASSIFIED',
] as const;
export type LossCauseCategory = (typeof LOSS_CAUSE_CATEGORIES)[number];

export const ANOMALY_TYPES = [
  'NIGHT_FLOW_SPIKE',
  'MASS_BALANCE_GAP',
  'PRESSURE_DROP',
  'METER_DRIFT_SUSPECTED',
  'STEP_INCREASE',
  'DEMAND_PATTERN_SHIFT',
] as const;
export type AnomalyType = (typeof ANOMALY_TYPES)[number];

export const ANOMALY_STATUSES = [
  'NEW',
  'UNDER_REVIEW',
  'ESCALATED_TO_INSPECTION',
  'CONFIRMED_LEAK',
  'METER_FAULT_SUSPECTED',
  'AUTHORIZED_UNMETERED',
  'FALSE_POSITIVE',
  'RESOLVED',
] as const;
export type AnomalyStatus = (typeof ANOMALY_STATUSES)[number];

export const INSPECTION_STATUSES = [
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
  'CANCELLED',
] as const;
export type InspectionStatus = (typeof INSPECTION_STATUSES)[number];

export const SUPPORTED_LOCALES = ['en', 'ta'] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

export const DEVELOPMENT_STAGES = [
  { number: 1, key: 'architecture', status: 'COMPLETED' },
  { number: 2, key: 'foundation', status: 'COMPLETED' },
  { number: 3, key: 'database_seed', status: 'COMPLETED' },
  { number: 4, key: 'auth_rbac', status: 'COMPLETED' },
  { number: 5, key: 'app_shell', status: 'COMPLETED' },
  { number: 6, key: 'command_centre', status: 'COMPLETED' },
  { number: 7, key: 'water_intelligence', status: 'IN_PROGRESS' },
  { number: 8, key: 'leakage_intelligence', status: 'IN_PROGRESS' },
  { number: 9, key: 'geographic_intelligence', status: 'IN_PROGRESS' },
  { number: 10, key: 'maintenance', status: 'PLANNED' },
  { number: 11, key: 'predictive_analytics', status: 'PLANNED' },
  { number: 12, key: 'ai_assistant', status: 'PLANNED' },
  { number: 13, key: 'reports', status: 'PLANNED' },
  { number: 14, key: 'system_admin', status: 'PLANNED' },
  { number: 15, key: 'testing_security', status: 'PLANNED' },
] as const;
