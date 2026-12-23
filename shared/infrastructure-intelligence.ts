import { z } from 'zod';
import {
  OBSERVATION_METHODS,
  UNIFIED_DATA_ORIGINS,
  VERIFICATION_STATUSES,
  type ObservationMethod,
  type UserRole,
  type VerificationStatus,
} from './enums.ts';

import {
  type ResourceCompletenessDto,
  type WaterPublicationStatus,
  type WaterResourceObservationDto,
  type WaterResourcePublicationEventDto,
} from './water-resources.ts';

/**
 * Stage 13 Water Infrastructure Intelligence shared contracts, validation schemas,
 * and deterministic helpers. Extended additively in Phase 5 for Tamil Nadu water
 * resource management across all 38 districts. Zero external AI or fabricated SCADA claims.
 */

export const INFRASTRUCTURE_CATEGORIES = [
  'RESERVOIR',
  'TREATMENT_PLANT',
  'STORAGE_TANK',
  'PUMPING_STATION',
  'PIPELINE',
  'SUPPLY_CONNECTION',
  'MONITORING_STATION',
  'DISTRIBUTION_FACILITY',
  'LAKE',
  'TANK_POND',
  'RIVER_STATION',
  'GROUNDWATER_STATION',
] as const;

export type InfrastructureCategory = (typeof INFRASTRUCTURE_CATEGORIES)[number];

export const INFRASTRUCTURE_HEALTH_STATUSES = [
  'GOOD',
  'NEEDS_INSPECTION',
  'MAINTENANCE_REQUIRED',
  'CRITICAL',
  'UNDER_MAINTENANCE',
  'DECOMMISSIONED',
] as const;

export type InfrastructureHealthStatus = (typeof INFRASTRUCTURE_HEALTH_STATUSES)[number];

export const INFRASTRUCTURE_OPERATIONAL_STATUSES = [
  'OPERATIONAL',
  'DEGRADED',
  'OFFLINE',
  'UNDER_MAINTENANCE',
  'DECOMMISSIONED',
] as const;

export type InfrastructureOperationalStatus = (typeof INFRASTRUCTURE_OPERATIONAL_STATUSES)[number];

export const INFRASTRUCTURE_MAINTENANCE_STATUSES = [
  'UP_TO_DATE',
  'SCHEDULED',
  'IN_PROGRESS',
  'OVERDUE',
  'COMPLETED',
] as const;

export type InfrastructureMaintenanceStatus = (typeof INFRASTRUCTURE_MAINTENANCE_STATUSES)[number];

export const INFRASTRUCTURE_DATA_SOURCES = UNIFIED_DATA_ORIGINS;

export type InfrastructureDataSource = (typeof INFRASTRUCTURE_DATA_SOURCES)[number];

export const RESERVOIR_DATA_QUALITIES = [
  'MEASURED',
  'PROVISIONAL',
  'ESTIMATED',
  'SIMULATED',
] as const;

export type ReservoirDataQuality = (typeof RESERVOIR_DATA_QUALITIES)[number];

export const INCIDENT_LINK_TYPES = ['COMPLAINT', 'LEAKAGE'] as const;
export type IncidentLinkType = (typeof INCIDENT_LINK_TYPES)[number];

export const CAPACITY_UNITS = ['MCM', 'MLD', 'KL', 'LPS', 'M'] as const;
export type CapacityUnit = (typeof CAPACITY_UNITS)[number];

// Tamil Nadu bounding box matching existing schema CHECK constraints
export const TN_COORD_BOUNDS = {
  minLat: 7.5,
  maxLat: 14.0,
  minLng: 76.0,
  maxLng: 81.0,
} as const;

export interface InfrastructureTechnicalSpecs {
  // Reservoir
  fullReservoirLevelM?: number | null;
  deadStorageMcm?: number | null;
  // Treatment plant
  treatmentProcess?: string | null;
  designFlowMld?: number | null;
  // Pumping station
  pumpCountTotal?: number | null;
  pumpCountAvailable?: number | null;
  operatingHoursDaily?: number | null;
  ratedHeadM?: number | null;
  // Pipeline
  material?: string | null;
  diameterMm?: number | null;
  lengthM?: number | null;
  nominalPressureBar?: number | null;
  // Connections / Monitoring / Distribution
  connectionCount?: number | null;
  sensorType?: string | null;
  serviceAreaDescription?: string | null;
}

const technicalSpecsSchema = z
  .object({
    fullReservoirLevelM: z.number().finite().positive().max(5000).nullable().optional(),
    deadStorageMcm: z.number().finite().nonnegative().max(10000).nullable().optional(),
    treatmentProcess: z.string().trim().max(120).nullable().optional(),
    designFlowMld: z.number().finite().positive().max(5000).nullable().optional(),
    pumpCountTotal: z.number().int().positive().max(100).nullable().optional(),
    pumpCountAvailable: z.number().int().nonnegative().max(100).nullable().optional(),
    operatingHoursDaily: z.number().finite().min(0).max(24).nullable().optional(),
    ratedHeadM: z.number().finite().positive().max(1000).nullable().optional(),
    material: z.string().trim().max(40).nullable().optional(),
    diameterMm: z.number().int().positive().max(5000).nullable().optional(),
    lengthM: z.number().finite().positive().max(500000).nullable().optional(),
    nominalPressureBar: z.number().finite().positive().max(50).nullable().optional(),
    connectionCount: z.number().int().nonnegative().max(1000000).nullable().optional(),
    sensorType: z.string().trim().max(100).nullable().optional(),
    serviceAreaDescription: z.string().trim().max(240).nullable().optional(),
  })
  .strict();

function validateCategorySpecificFields(
  data: {
    category?: InfrastructureCategory;
    lat?: number | null;
    lng?: number | null;
    capacityValue?: number | null;
    capacityUnit?: CapacityUnit | null;
    technicalSpecs?: InfrastructureTechnicalSpecs | null;
  },
  ctx: z.RefinementCtx,
): void {
  const hasLat = data.lat !== undefined && data.lat !== null;
  const hasLng = data.lng !== undefined && data.lng !== null;
  if (hasLat !== hasLng) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [hasLat ? 'lng' : 'lat'],
      message: 'Latitude and longitude must both be provided together.',
    });
  }

  if (
    data.technicalSpecs?.pumpCountTotal != null &&
    data.technicalSpecs?.pumpCountAvailable != null &&
    data.technicalSpecs.pumpCountAvailable > data.technicalSpecs.pumpCountTotal
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['technicalSpecs', 'pumpCountAvailable'],
      message: 'Available pumps cannot exceed total installed pumps.',
    });
  }

  if (data.capacityValue != null && !data.capacityUnit) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['capacityUnit'],
      message: 'Select a capacity unit when providing a capacity value.',
    });
  }

  if (data.category === 'RESERVOIR' && data.capacityValue != null && data.capacityUnit === 'M') {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['capacityUnit'],
      message: 'Reservoir capacity must use volumetric units (MCM, MLD, or KL).',
    });
  }

  if (data.category === 'PIPELINE' && data.technicalSpecs?.diameterMm != null) {
    if (data.technicalSpecs.diameterMm < 15) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['technicalSpecs', 'diameterMm'],
        message: 'Pipeline diameter must be at least 15 mm.',
      });
    }
  }
}

export const createInfrastructureAssetSchema = z
  .object({
    assetRef: z.string().trim().min(3).max(40).regex(/^[A-Z0-9-]+$/i, {
      message: 'Asset reference may only contain letters, numbers, and hyphens.',
    }),
    nameEn: z.string().trim().min(3).max(160),
    nameTa: z.string().trim().min(2).max(200),
    category: z.enum(INFRASTRUCTURE_CATEGORIES),
    districtCode: z.string().trim().min(2).max(24),
    adminJurisdiction: z.string().trim().min(2).max(160),
    lat: z
      .number()
      .finite()
      .min(TN_COORD_BOUNDS.minLat)
      .max(TN_COORD_BOUNDS.maxLat)
      .nullable()
      .optional(),
    lng: z
      .number()
      .finite()
      .min(TN_COORD_BOUNDS.minLng)
      .max(TN_COORD_BOUNDS.maxLng)
      .nullable()
      .optional(),
    operationalStatus: z.enum(INFRASTRUCTURE_OPERATIONAL_STATUSES).default('OPERATIONAL'),
    conditionStatus: z.enum(INFRASTRUCTURE_HEALTH_STATUSES).default('GOOD'),
    maintenanceStatus: z.enum(INFRASTRUCTURE_MAINTENANCE_STATUSES).default('UP_TO_DATE'),
    installationDate: z.string().trim().max(20).nullable().optional(),
    capacityValue: z.number().finite().positive().max(10000000).nullable().optional(),
    capacityUnit: z.enum(CAPACITY_UNITS).nullable().optional(),
    dataSource: z.enum(INFRASTRUCTURE_DATA_SOURCES).default('IMPORTED_UNVERIFIED'),
    sourceProvider: z.string().trim().min(2).max(160).nullable().optional(),
    sourceReference: z.string().trim().min(2).max(200).nullable().optional(),
    technicalSpecs: technicalSpecsSchema.nullable().optional(),
  })
  .superRefine(validateCategorySpecificFields);

export type CreateInfrastructureAssetInput = z.infer<typeof createInfrastructureAssetSchema>;

export const updateInfrastructureAssetSchema = z
  .object({
    nameEn: z.string().trim().min(3).max(160).optional(),
    nameTa: z.string().trim().min(2).max(200).optional(),
    adminJurisdiction: z.string().trim().min(2).max(160).optional(),
    lat: z
      .number()
      .finite()
      .min(TN_COORD_BOUNDS.minLat)
      .max(TN_COORD_BOUNDS.maxLat)
      .nullable()
      .optional(),
    lng: z
      .number()
      .finite()
      .min(TN_COORD_BOUNDS.minLng)
      .max(TN_COORD_BOUNDS.maxLng)
      .nullable()
      .optional(),
    installationDate: z.string().trim().max(20).nullable().optional(),
    capacityValue: z.number().finite().positive().max(10000000).nullable().optional(),
    capacityUnit: z.enum(CAPACITY_UNITS).nullable().optional(),
    maintenanceStatus: z.enum(INFRASTRUCTURE_MAINTENANCE_STATUSES).optional(),
    dataSource: z.enum(INFRASTRUCTURE_DATA_SOURCES).optional(),
    sourceProvider: z.string().trim().min(2).max(160).nullable().optional(),
    sourceReference: z.string().trim().min(2).max(200).nullable().optional(),
    technicalSpecs: technicalSpecsSchema.nullable().optional(),
    expectedVersion: z.number().int().positive(),
  })
  .superRefine(validateCategorySpecificFields);

export type UpdateInfrastructureAssetInput = z.infer<typeof updateInfrastructureAssetSchema>;

export const updateInfrastructureStatusSchema = z.object({
  operationalStatus: z.enum(INFRASTRUCTURE_OPERATIONAL_STATUSES),
  conditionStatus: z.enum(INFRASTRUCTURE_HEALTH_STATUSES),
  maintenanceStatus: z.enum(INFRASTRUCTURE_MAINTENANCE_STATUSES).optional(),
  reason: z.string().trim().min(5).max(500),
  expectedVersion: z.number().int().positive(),
});

export type UpdateInfrastructureStatusInput = z.infer<typeof updateInfrastructureStatusSchema>;

export const recordInfrastructureInspectionSchema = z.object({
  inspectionDate: z.string().trim().min(8).max(40),
  conditionObserved: z.enum(INFRASTRUCTURE_HEALTH_STATUSES),
  findings: z.string().trim().min(10).max(1500),
  recommendedAction: z.string().trim().min(5).max(800),
  dataSource: z.enum(INFRASTRUCTURE_DATA_SOURCES).optional(),
});

export type RecordInfrastructureInspectionInput = z.infer<
  typeof recordInfrastructureInspectionSchema
>;

export const recordInfrastructureMaintenanceSchema = z.object({
  maintenanceType: z.enum(['PREVENTIVE', 'CORRECTIVE', 'EMERGENCY', 'CALIBRATION', 'REHABILITATION']),
  description: z.string().trim().min(8).max(1200),
  maintenanceStatus: z.enum(INFRASTRUCTURE_MAINTENANCE_STATUSES),
  scheduledDate: z.string().trim().min(8).max(40),
  completedDate: z.string().trim().max(40).nullable().optional(),
  remarks: z.string().trim().max(800).nullable().optional(),
});

export type RecordInfrastructureMaintenanceInput = z.infer<
  typeof recordInfrastructureMaintenanceSchema
>;

export const recordReservoirObservationSchema = z.object({
  recordedAt: z.string().trim().min(8).max(40),
  storedVolumeMcm: z.number().finite().nonnegative().max(100000),
  waterLevelM: z.number().finite().nonnegative().max(5000).nullable().optional(),
  inflowMld: z.number().finite().nonnegative().max(100000).nullable().optional(),
  outflowMld: z.number().finite().nonnegative().max(100000).nullable().optional(),
  dataQuality: z.enum(RESERVOIR_DATA_QUALITIES),
  dataSource: z.enum(INFRASTRUCTURE_DATA_SOURCES).optional(),
  sourceId: z.string().trim().max(80).nullable().optional(),
  sourceName: z.string().trim().max(160).nullable().optional(),
  observationMethod: z.enum(OBSERVATION_METHODS).optional(),
  verificationStatus: z.enum(VERIFICATION_STATUSES).optional(),
});

export type RecordReservoirObservationInput = z.infer<typeof recordReservoirObservationSchema>;

export const linkIncidentAssetSchema = z.object({
  incidentType: z.enum(INCIDENT_LINK_TYPES),
  incidentRef: z.string().trim().min(3).max(64),
  note: z.string().trim().max(300).nullable().optional(),
});

export type LinkIncidentAssetInput = z.infer<typeof linkIncidentAssetSchema>;

export const infrastructureFilterQuerySchema = z
  .object({
    search: z.string().trim().max(80).optional(),
    category: z.enum(INFRASTRUCTURE_CATEGORIES).optional(),
    districtCode: z.string().trim().max(24).optional(),
    conditionStatus: z.enum(INFRASTRUCTURE_HEALTH_STATUSES).optional(),
    operationalStatus: z.enum(INFRASTRUCTURE_OPERATIONAL_STATUSES).optional(),
    dataSource: z.enum(INFRASTRUCTURE_DATA_SOURCES).optional(),
    isActive: z
      .enum(['true', 'false'])
      .transform((v) => v === 'true')
      .optional(),
    verificationStatus: z.enum(VERIFICATION_STATUSES).optional(),
    publicationStatus: z.enum(['DRAFT', 'PUBLISHED', 'UNPUBLISHED']).optional(),
    minLat: z.coerce.number().finite().min(TN_COORD_BOUNDS.minLat).max(TN_COORD_BOUNDS.maxLat).optional(),
    maxLat: z.coerce.number().finite().min(TN_COORD_BOUNDS.minLat).max(TN_COORD_BOUNDS.maxLat).optional(),
    minLng: z.coerce.number().finite().min(TN_COORD_BOUNDS.minLng).max(TN_COORD_BOUNDS.maxLng).optional(),
    maxLng: z.coerce.number().finite().min(TN_COORD_BOUNDS.minLng).max(TN_COORD_BOUNDS.maxLng).optional(),
  })
  .strict();

export type InfrastructureFilterQuery = z.infer<typeof infrastructureFilterQuerySchema>;

// --- DTOs ---

export interface InfrastructureInspectionDto {
  id: string;
  inspectionDate: string;
  conditionObserved: InfrastructureHealthStatus;
  findings: string;
  recommendedAction: string;
  recordedByUserId: string;
  recordedByRole: UserRole;
  dataSource: InfrastructureDataSource;
  recordedAt: string;
}

export interface InfrastructureMaintenanceDto {
  id: string;
  maintenanceType: 'PREVENTIVE' | 'CORRECTIVE' | 'EMERGENCY' | 'CALIBRATION' | 'REHABILITATION';
  description: string;
  maintenanceStatus: InfrastructureMaintenanceStatus;
  scheduledDate: string;
  completedDate: string | null;
  remarks: string | null;
  recordedByUserId: string;
  recordedByRole: UserRole;
  recordedAt: string;
}

export interface ReservoirObservationDto {
  id: string;
  recordedAt: string;
  storageCapacityMcm: number | null;
  storedVolumeMcm: number;
  storagePct: number | null;
  waterLevelM: number | null;
  inflowMld: number | null;
  outflowMld: number | null;
  dataQuality: ReservoirDataQuality;
  dataSource: InfrastructureDataSource;
  recordedByUserId: string;
  sourceId?: string | null;
  sourceName?: string | null;
  observationMethod?: ObservationMethod;
  ingestedAt?: string;
  verificationStatus?: VerificationStatus;
}

export interface InfrastructureStatusHistoryDto {
  id: string;
  previousOperationalStatus: InfrastructureOperationalStatus | null;
  newOperationalStatus: InfrastructureOperationalStatus;
  previousConditionStatus: InfrastructureHealthStatus | null;
  newConditionStatus: InfrastructureHealthStatus;
  reason: string;
  actorUserId: string;
  actorRole: UserRole | 'SYSTEM';
  changedAt: string;
}

export interface InfrastructureIncidentLinkDto {
  id: string;
  incidentType: IncidentLinkType;
  incidentRef: string;
  note: string | null;
  linkedByUserId: string;
  linkedByRole: UserRole;
  linkedAt: string;
}

export interface InfrastructureAssetDto {
  id: string;
  assetRef: string;
  nameEn: string;
  nameTa: string;
  category: InfrastructureCategory;
  districtId: string;
  districtCode: string;
  districtNameEn: string;
  districtNameTa: string;
  adminJurisdiction: string;
  lat: number | null;
  lng: number | null;
  coordinateStatus: 'MAPPED' | 'UNMAPPED';
  operationalStatus: InfrastructureOperationalStatus;
  conditionStatus: InfrastructureHealthStatus;
  maintenanceStatus: InfrastructureMaintenanceStatus;
  installationDate: string | null;
  capacityValue: number | null;
  capacityUnit: CapacityUnit | null;
  lastInspectionAt: string | null;
  dataSource: InfrastructureDataSource;
  sourceProvider?: string | null;
  sourceReference?: string | null;
  registeredByUserId?: string | null;
  isActive?: boolean;
  verificationStatus?: VerificationStatus;
  verifiedByUserId?: string | null;
  verifiedAt?: string | null;
  verificationNote?: string | null;
  publicationStatus?: WaterPublicationStatus;
  publishedByUserId?: string | null;
  publishedAt?: string | null;
  unpublishedByUserId?: string | null;
  unpublishedAt?: string | null;
  publicationNote?: string | null;
  completeness?: ResourceCompletenessDto;
  technicalSpecs: InfrastructureTechnicalSpecs;
  rowVersion: number;
  createdAt: string;
  updatedAt: string;
  inspections: readonly InfrastructureInspectionDto[];
  maintenanceRecords: readonly InfrastructureMaintenanceDto[];
  reservoirObservations: readonly ReservoirObservationDto[];
  waterObservations?: readonly WaterResourceObservationDto[];
  publicationHistory?: readonly WaterResourcePublicationEventDto[];
  statusHistory: readonly InfrastructureStatusHistoryDto[];
  incidentLinks: readonly InfrastructureIncidentLinkDto[];
}

export interface InfrastructureMapFeatureDto {
  assetRef: string;
  nameEn: string;
  nameTa: string;
  category: InfrastructureCategory;
  districtCode: string;
  districtNameEn: string;
  districtNameTa: string;
  adminJurisdiction: string;
  lat: number | null;
  lng: number | null;
  coordinateStatus: 'MAPPED' | 'UNMAPPED';
  operationalStatus: InfrastructureOperationalStatus;
  conditionStatus: InfrastructureHealthStatus;
  maintenanceStatus: InfrastructureMaintenanceStatus;
  capacityValue: number | null;
  capacityUnit: CapacityUnit | null;
  dataSource: InfrastructureDataSource;
  linkedComplaintCount: number;
  linkedLeakageCount: number;
}

export interface InfrastructureOverviewDto {
  totalAssets: number;
  mappedAssets: number;
  unmappedAssets: number;
  byCategory: Record<InfrastructureCategory, number>;
  byCondition: Record<InfrastructureHealthStatus, number>;
  byDataSource: Record<InfrastructureDataSource, number>;
  healthyCount: number;
  needsAttentionCount: number;
  criticalCount: number;
  underMaintenanceCount: number;
  decommissionedCount: number;
  reservoirCount: number;
  totalReservoirCapacityMcm: number | null;
  totalReservoirStoredMcm: number | null;
  averageReservoirStoragePct: number | null;
  treatmentPlantCount: number;
  pumpingStationCount: number;
  linkedComplaintsCount: number;
  linkedLeakageCount: number;
  hasSyntheticData: boolean;
  persistenceMode: 'POSTGRES' | 'IN_MEMORY_DEMO' | 'UNCONFIGURED';
  lastUpdatedAt: string;
}

export interface ReservoirSummaryDto {
  assetRef: string;
  nameEn: string;
  nameTa: string;
  districtCode: string;
  districtNameEn: string;
  districtNameTa: string;
  storageCapacityMcm: number | null;
  latestObservation: ReservoirObservationDto | null;
  trend: readonly ReservoirObservationDto[];
  dataSource: InfrastructureDataSource;
}

export interface FacilityMonitoringDto {
  treatmentPlants: readonly InfrastructureAssetDto[];
  pumpingStations: readonly InfrastructureAssetDto[];
  scadaIntegrationStatus: 'NOT_CONNECTED';
  hasSyntheticData: boolean;
}

export function computeStoragePct(
  storedVolumeMcm: number,
  capacityMcm: number | null | undefined,
): number | null {
  if (capacityMcm == null || !Number.isFinite(capacityMcm) || capacityMcm <= 0) {
    return null;
  }
  const pct = (storedVolumeMcm / capacityMcm) * 100;
  return Math.round(Math.min(100, Math.max(0, pct)) * 10) / 10;
}

export function defaultCapacityUnitForCategory(category: InfrastructureCategory): CapacityUnit | null {
  switch (category) {
    case 'RESERVOIR':
    case 'LAKE':
    case 'TANK_POND':
      return 'MCM';
    case 'TREATMENT_PLANT':
      return 'MLD';
    case 'STORAGE_TANK':
      return 'KL';
    case 'PUMPING_STATION':
      return 'LPS';
    case 'PIPELINE':
      return 'M';
    default:
      return null;
  }
}
