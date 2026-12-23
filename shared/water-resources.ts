import { z } from 'zod';
import {
  OBSERVATION_METHODS,
  UNIFIED_DATA_ORIGINS,
  VERIFICATION_STATUSES,
  type ObservationMethod,
  type UnifiedDataOrigin,
  type UserRole,
  type VerificationStatus,
} from './enums.ts';

/**
 * Phase 5 Water Resource Management & Government Data Administration contracts.
 * Enforces:
 * - Five canonical water resource categories across all 38 Tamil Nadu districts
 * - Strict metric-to-unit compatibility (never mix incompatible units)
 * - Append-only observations with correction lineage (supersedesObservationId)
 * - 3-stage workflow: Data Collection -> Verification -> Publication
 * - Separation of duties & zero synthetic-as-verified/published exposure
 */

export const WATER_RESOURCE_CATEGORIES = [
  'RESERVOIR',
  'LAKE',
  'TANK_POND',
  'RIVER_STATION',
  'GROUNDWATER_STATION',
] as const;

export type WaterResourceCategory = (typeof WATER_RESOURCE_CATEGORIES)[number];

export const WATER_PUBLICATION_STATUSES = [
  'DRAFT',
  'PUBLISHED',
  'UNPUBLISHED',
] as const;

export type WaterPublicationStatus = (typeof WATER_PUBLICATION_STATUSES)[number];

export const WATER_MEASUREMENT_TYPES = [
  'WATER_LEVEL',
  'STORAGE_VOLUME',
  'STORAGE_PERCENT',
  'INFLOW_RATE',
  'OUTFLOW_RATE',
  'RIVER_DISCHARGE',
  'GROUNDWATER_DEPTH',
  'GROUNDWATER_ELEVATION',
  'WATER_QUALITY_PH',
  'WATER_QUALITY_TDS',
] as const;

export type WaterMeasurementType = (typeof WATER_MEASUREMENT_TYPES)[number];

export const WATER_WORKFLOW_ACTIONS = [
  'SUBMITTED',
  'CORRECTION_SUBMITTED',
  'VERIFIED',
  'REJECTED',
  'PUBLISHED',
  'UNPUBLISHED',
  'RESOURCE_VERIFIED',
  'RESOURCE_REJECTED',
  'RESOURCE_PUBLISHED',
  'RESOURCE_UNPUBLISHED',
  'ACTIVATED',
  'DEACTIVATED',
] as const;

export type WaterWorkflowAction = (typeof WATER_WORKFLOW_ACTIONS)[number];

export interface MetricUnitRule {
  readonly allowedUnits: readonly string[];
  readonly defaultUnit: string;
  readonly min: number;
  readonly max: number;
  readonly labelEn: string;
  readonly labelTa: string;
  readonly applicableCategories: readonly WaterResourceCategory[];
}

export const METRIC_UNIT_RULES: Readonly<Record<WaterMeasurementType, MetricUnitRule>> = {
  WATER_LEVEL: {
    allowedUnits: ['m', 'ft'],
    defaultUnit: 'm',
    min: 0,
    max: 5000,
    labelEn: 'Water Level',
    labelTa: 'நீர் மட்டம்',
    applicableCategories: ['RESERVOIR', 'LAKE', 'TANK_POND', 'RIVER_STATION'],
  },
  STORAGE_VOLUME: {
    allowedUnits: ['MCM', 'TMC', 'ML', 'KL'],
    defaultUnit: 'MCM',
    min: 0,
    max: 1000000,
    labelEn: 'Storage Volume',
    labelTa: 'சேமிப்புக் கொள்ளளவு',
    applicableCategories: ['RESERVOIR', 'LAKE', 'TANK_POND'],
  },
  STORAGE_PERCENT: {
    allowedUnits: ['%'],
    defaultUnit: '%',
    min: 0,
    max: 100,
    labelEn: 'Storage Percentage',
    labelTa: 'சேமிப்பு சதவீதம்',
    applicableCategories: ['RESERVOIR', 'LAKE', 'TANK_POND'],
  },
  INFLOW_RATE: {
    allowedUnits: ['m3/s', 'cusecs', 'MLD', 'LPS'],
    defaultUnit: 'm3/s',
    min: 0,
    max: 500000,
    labelEn: 'Inflow Rate',
    labelTa: 'நீர்வரத்து விகிதம்',
    applicableCategories: ['RESERVOIR', 'LAKE', 'TANK_POND'],
  },
  OUTFLOW_RATE: {
    allowedUnits: ['m3/s', 'cusecs', 'MLD', 'LPS'],
    defaultUnit: 'm3/s',
    min: 0,
    max: 500000,
    labelEn: 'Outflow Rate',
    labelTa: 'நீர் வெளியேற்ற விகிதம்',
    applicableCategories: ['RESERVOIR', 'LAKE', 'TANK_POND'],
  },
  RIVER_DISCHARGE: {
    allowedUnits: ['m3/s', 'cusecs'],
    defaultUnit: 'm3/s',
    min: 0,
    max: 500000,
    labelEn: 'River Discharge',
    labelTa: 'ஆற்று நீர் வெளியேற்றம்',
    applicableCategories: ['RIVER_STATION'],
  },
  GROUNDWATER_DEPTH: {
    allowedUnits: ['m bgl', 'm', 'ft'],
    defaultUnit: 'm bgl',
    min: 0,
    max: 1000,
    labelEn: 'Groundwater Depth (below ground)',
    labelTa: 'நிலத்தடி நீர் ஆழம்',
    applicableCategories: ['GROUNDWATER_STATION'],
  },
  GROUNDWATER_ELEVATION: {
    allowedUnits: ['m amsl', 'm'],
    defaultUnit: 'm amsl',
    min: -100,
    max: 4000,
    labelEn: 'Groundwater Elevation',
    labelTa: 'நிலத்தடி நீர் உயரம்',
    applicableCategories: ['GROUNDWATER_STATION'],
  },
  WATER_QUALITY_PH: {
    allowedUnits: ['pH'],
    defaultUnit: 'pH',
    min: 0,
    max: 14,
    labelEn: 'Water Quality (pH)',
    labelTa: 'நீர்த் தரம் (pH)',
    applicableCategories: [
      'RESERVOIR',
      'LAKE',
      'TANK_POND',
      'RIVER_STATION',
      'GROUNDWATER_STATION',
    ],
  },
  WATER_QUALITY_TDS: {
    allowedUnits: ['mg/L', 'ppm'],
    defaultUnit: 'mg/L',
    min: 0,
    max: 50000,
    labelEn: 'Total Dissolved Solids (TDS)',
    labelTa: 'மொத்த கரைந்த திடப்பொருள் (TDS)',
    applicableCategories: [
      'RESERVOIR',
      'LAKE',
      'TANK_POND',
      'RIVER_STATION',
      'GROUNDWATER_STATION',
    ],
  },
};

export const ALL_MEASUREMENT_UNITS = [
  ...new Set(Object.values(METRIC_UNIT_RULES).flatMap((r) => r.allowedUnits)),
] as readonly string[];

export function isWaterResourceCategory(category: string): category is WaterResourceCategory {
  return (WATER_RESOURCE_CATEGORIES as readonly string[]).includes(category);
}

export function validateMeasurementCompatibility(
  measurementType: WaterMeasurementType,
  value: number,
  unit: string,
): { ok: true } | { ok: false; code: 'INCOMPATIBLE_MEASUREMENT_UNIT' | 'MEASUREMENT_OUT_OF_RANGE'; message: string } {
  const rule = METRIC_UNIT_RULES[measurementType];
  if (!rule.allowedUnits.includes(unit)) {
    return {
      ok: false,
      code: 'INCOMPATIBLE_MEASUREMENT_UNIT',
      message: `Unit "${unit}" is incompatible with ${measurementType}. Allowed units: ${rule.allowedUnits.join(', ')}.`,
    };
  }
  if (!Number.isFinite(value) || value < rule.min || value > rule.max) {
    return {
      ok: false,
      code: 'MEASUREMENT_OUT_OF_RANGE',
      message: `Value ${value} ${unit} is outside the valid range (${rule.min} to ${rule.max}) for ${measurementType}.`,
    };
  }
  return { ok: true };
}

export const recordWaterMeasurementSchema = z
  .object({
    measurementType: z.enum(WATER_MEASUREMENT_TYPES),
    value: z.number().finite(),
    unit: z.string().trim().min(1).max(16),
    observedAt: z
      .string()
      .trim()
      .min(8)
      .max(40)
      .refine((v) => !Number.isNaN(new Date(v).getTime()), {
        message: 'Provide a valid ISO observation date and time.',
      }),
    dataOrigin: z.enum(UNIFIED_DATA_ORIGINS).default('MANUAL_ENTRY'),
    sourceProvider: z.string().trim().min(2).max(160).nullable().optional(),
    sourceReference: z.string().trim().min(2).max(200).nullable().optional(),
    collectionMethod: z.enum(OBSERVATION_METHODS).optional(),
    importBatchRef: z.string().trim().max(80).nullable().optional(),
    supersedesObservationId: z.string().trim().min(1).max(80).nullable().optional(),
    correctionReason: z.string().trim().min(5).max(500).nullable().optional(),
  })
  .superRefine((data, ctx) => {
    const check = validateMeasurementCompatibility(data.measurementType, data.value, data.unit);
    if (!check.ok) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [check.code === 'INCOMPATIBLE_MEASUREMENT_UNIT' ? 'unit' : 'value'],
        message: check.message,
      });
    }
    if (data.supersedesObservationId && !data.correctionReason) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['correctionReason'],
        message: 'Provide a correction reason when superseding an earlier observation.',
      });
    }
  });

export type RecordWaterMeasurementInput = z.infer<typeof recordWaterMeasurementSchema>;

export const verifyRecordSchema = z
  .object({
    decision: z.enum(['VERIFIED', 'REJECTED']),
    note: z.string().trim().max(500).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.decision === 'REJECTED' && (!data.note || data.note.trim().length < 5)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['note'],
        message: 'A clear rejection reason (at least 5 characters) is required.',
      });
    }
  });

export type VerifyRecordInput = z.infer<typeof verifyRecordSchema>;

export const publishRecordSchema = z.object({
  note: z.string().trim().max(500).optional(),
});

export type PublishRecordInput = z.infer<typeof publishRecordSchema>;

export const unpublishRecordSchema = z.object({
  note: z.string().trim().min(5, 'Provide a reason for unpublishing (at least 5 characters).').max(500),
});

export type UnpublishRecordInput = z.infer<typeof unpublishRecordSchema>;

export const toggleResourceActiveSchema = z.object({
  isActive: z.boolean(),
  reason: z.string().trim().min(5, 'Provide a reason (at least 5 characters).').max(500),
  expectedVersion: z.number().int().positive(),
});

export type ToggleResourceActiveInput = z.infer<typeof toggleResourceActiveSchema>;

export const publicWaterResourcesQuerySchema = z
  .object({
    districtCode: z.string().trim().max(24).optional(),
    category: z.enum(WATER_RESOURCE_CATEGORIES).optional(),
    search: z.string().trim().max(80).optional(),
    page: z.coerce.number().int().min(1).max(1000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

export type PublicWaterResourcesQuery = z.infer<typeof publicWaterResourcesQuerySchema>;

export const publicWaterObservationsQuerySchema = z
  .object({
    measurementType: z.enum(WATER_MEASUREMENT_TYPES).optional(),
    from: z.string().trim().max(40).optional(),
    to: z.string().trim().max(40).optional(),
    page: z.coerce.number().int().min(1).max(1000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();

export type PublicWaterObservationsQuery = z.infer<typeof publicWaterObservationsQuerySchema>;

// --- DTOs ---

export interface WaterResourceObservationDto {
  id: string;
  assetId: string;
  assetRef: string;
  measurementType: WaterMeasurementType;
  value: number;
  unit: string;
  observedAt: string;
  dataOrigin: UnifiedDataOrigin;
  sourceProvider: string | null;
  sourceReference: string | null;
  collectionMethod: ObservationMethod;
  recordedByUserId: string;
  recordedByRole: UserRole;
  importBatchRef: string | null;
  verificationStatus: VerificationStatus;
  verifiedByUserId: string | null;
  verifiedByRole: UserRole | null;
  verifiedAt: string | null;
  verificationNote: string | null;
  publicationStatus: WaterPublicationStatus;
  publishedByUserId: string | null;
  publishedByRole: UserRole | null;
  publishedAt: string | null;
  unpublishedAt: string | null;
  unpublishedByUserId: string | null;
  publicationNote: string | null;
  supersedesObservationId: string | null;
  correctionReason: string | null;
  recordedAt: string;
  updatedAt: string;
}

export interface WaterResourcePublicationEventDto {
  id: string;
  entityType: 'RESOURCE' | 'OBSERVATION';
  entityId: string;
  assetRef: string;
  action: WaterWorkflowAction;
  previousVerificationStatus: VerificationStatus | null;
  newVerificationStatus: VerificationStatus | null;
  previousPublicationStatus: WaterPublicationStatus | null;
  newPublicationStatus: WaterPublicationStatus | null;
  note: string | null;
  actorUserId: string;
  actorRole: UserRole | 'SYSTEM';
  createdAt: string;
}

export interface ResourceCompletenessDto {
  scorePct: number;
  isComplete: boolean;
  missingFields: readonly (
    | 'COORDINATES'
    | 'CAPACITY'
    | 'SOURCE_PROVIDER'
    | 'SOURCE_REFERENCE'
    | 'BILINGUAL_NAME'
    | 'INSTALLATION_DATE'
    | 'OBSERVATIONS'
  )[];
}

export interface DistrictWaterResourceSummaryDto {
  districtCode: string;
  districtNameEn: string;
  districtNameTa: string;
  totalResources: number;
  activeResources: number;
  inactiveResources: number;
  verifiedResources: number;
  publishedResources: number;
  incompleteResources: number;
  byCategory: Record<WaterResourceCategory, number>;
  observationCount: number;
  pendingVerificationCount: number;
  hasSyntheticData: boolean;
}

export interface VerificationQueueItemDto {
  entityType: 'RESOURCE' | 'OBSERVATION';
  id: string;
  assetRef: string;
  assetNameEn: string;
  assetNameTa: string;
  category: string;
  districtCode: string;
  districtNameEn: string;
  dataOrigin: UnifiedDataOrigin;
  verificationStatus: VerificationStatus;
  publicationStatus: WaterPublicationStatus;
  submittedByUserId: string | null;
  submittedAt: string;
  sourceProvider: string | null;
  sourceReference: string | null;
  measurementSummary: {
    measurementType: WaterMeasurementType;
    value: number;
    unit: string;
    observedAt: string;
    collectionMethod: ObservationMethod;
    supersedesObservationId: string | null;
    correctionReason: string | null;
  } | null;
  isDuplicateWarning: boolean;
}

export interface PublicationOverviewDto {
  readyToPublishResources: number;
  publishedResources: number;
  unpublishedResources: number;
  readyToPublishObservations: number;
  publishedObservations: number;
  unpublishedObservations: number;
  items: readonly VerificationQueueItemDto[];
  history: readonly WaterResourcePublicationEventDto[];
}

/**
 * Strict citizen-facing DTOs. Zero internal officer identifiers,
 * approval notes, rowVersion, or internal database UUIDs exposed.
 */
export interface PublicWaterObservationDto {
  measurementType: WaterMeasurementType;
  value: number;
  unit: string;
  observedAt: string;
  dataOrigin: UnifiedDataOrigin;
  sourceProvider: string | null;
  sourceReference: string | null;
  collectionMethod: ObservationMethod;
  verifiedAt: string;
  publishedAt: string;
}

export interface PublicWaterResourceDto {
  assetRef: string;
  nameEn: string;
  nameTa: string;
  category: WaterResourceCategory;
  districtCode: string;
  districtNameEn: string;
  districtNameTa: string;
  adminJurisdiction: string;
  lat: number | null;
  lng: number | null;
  coordinateStatus: 'MAPPED' | 'UNMAPPED';
  capacityValue: number | null;
  capacityUnit: string | null;
  dataOrigin: UnifiedDataOrigin;
  sourceProvider: string | null;
  sourceReference: string | null;
  verifiedAt: string;
  publishedAt: string;
  latestObservation: PublicWaterObservationDto | null;
}

export function computeResourceCompleteness(resource: {
  nameEn: string;
  nameTa: string;
  lat: number | null;
  lng: number | null;
  capacityValue: number | null;
  sourceProvider?: string | null;
  sourceReference?: string | null;
  installationDate: string | null;
  observationCount: number;
}): ResourceCompletenessDto {
  const missing: ResourceCompletenessDto['missingFields'][number][] = [];
  if (!resource.nameEn.trim() || !resource.nameTa.trim()) missing.push('BILINGUAL_NAME');
  if (resource.lat === null || resource.lng === null) missing.push('COORDINATES');
  if (resource.capacityValue === null) missing.push('CAPACITY');
  if (!resource.sourceProvider || !resource.sourceProvider.trim()) missing.push('SOURCE_PROVIDER');
  if (!resource.sourceReference || !resource.sourceReference.trim()) missing.push('SOURCE_REFERENCE');
  if (!resource.installationDate) missing.push('INSTALLATION_DATE');
  if (resource.observationCount === 0) missing.push('OBSERVATIONS');

  const totalChecks = 7;
  const completed = totalChecks - missing.length;
  return {
    scorePct: Math.round((completed / totalChecks) * 100),
    isComplete: missing.length === 0,
    missingFields: missing,
  };
}

export function isEligibleForPublicExposure(record: {
  isActive?: boolean;
  dataOrigin: UnifiedDataOrigin;
  verificationStatus: VerificationStatus;
  publicationStatus: WaterPublicationStatus;
}): boolean {
  if (record.isActive === false) return false;
  if (record.dataOrigin === 'SYNTHETIC_DEMO') return false;
  if (record.verificationStatus !== 'VERIFIED') return false;
  if (record.publicationStatus !== 'PUBLISHED') return false;
  return true;
}

export function isVerificationStatusValidForPublication(
  dataOrigin: UnifiedDataOrigin,
  verificationStatus: VerificationStatus,
): boolean {
  if (dataOrigin === 'SYNTHETIC_DEMO') return false;
  return verificationStatus === 'VERIFIED';
}
