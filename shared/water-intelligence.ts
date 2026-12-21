import { z } from 'zod';
import {
  ANOMALY_STATUSES,
  ANOMALY_TYPES,
  DATA_ORIGINS,
  SEVERITY_LEVELS,
  type AnomalyStatus,
  type AnomalyType,
  type CalculationBasis,
  type DataOrigin,
  type LossCauseCategory,
  type QualityFlag,
  type SeverityLevel,
} from './enums.ts';
import { WATER_BALANCE_VERSION, type ConfidenceBand } from './water-balance.ts';

export const WATER_INTELLIGENCE_VERSION = 'WI-1.0.0' as const;
export const ALLOWED_CALCULATION_VERSIONS = [WATER_BALANCE_VERSION] as const;
export const MAX_RECOMPUTE_PERIOD_DAYS = 366 as const;

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function isValidIsoCalendarDate(value: string): boolean {
  if (!ISO_DATE_REGEX.test(value)) {
    return false;
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export const waterIntelligenceQuerySchema = z
  .strictObject({
    startDate: z
      .string()
      .refine(isValidIsoCalendarDate, 'Expected valid calendar date (YYYY-MM-DD)')
      .optional(),
    endDate: z
      .string()
      .refine(isValidIsoCalendarDate, 'Expected valid calendar date (YYYY-MM-DD)')
      .optional(),
    districtId: z.string().uuid('Invalid district identifier').optional(),
    zoneId: z.string().uuid('Invalid zone identifier').optional(),
    dataOrigin: z.enum(DATA_ORIGINS).optional(),
    calculationVersion: z.enum(ALLOWED_CALCULATION_VERSIONS).optional(),
  })
  .refine(
    (data) => {
      if (data.startDate && data.endDate) {
        return data.endDate >= data.startDate;
      }
      return true;
    },
    { message: 'endDate must be on or after startDate', path: ['endDate'] },
  );

export type WaterIntelligenceQuery = z.infer<typeof waterIntelligenceQuerySchema>;

export const recomputeWaterBalanceSchema = z
  .strictObject({
    zoneIds: z.array(z.string().uuid('Invalid zone identifier')).min(1).max(25),
    periodStart: z
      .string()
      .refine(isValidIsoCalendarDate, 'Expected valid calendar date (YYYY-MM-DD)'),
    periodEnd: z
      .string()
      .refine(isValidIsoCalendarDate, 'Expected valid calendar date (YYYY-MM-DD)'),
    dataOrigin: z.enum(DATA_ORIGINS).optional(),
    meterUnderRegistrationPct: z.number().finite().min(0).max(40).optional(),
    estimatedUnauthorisedKl: z.number().finite().min(0).optional(),
    dataHandlingErrorKl: z.number().finite().min(0).optional(),
  })
  .refine((data) => data.periodEnd >= data.periodStart, {
    message: 'periodEnd must be on or after periodStart',
    path: ['periodEnd'],
  })
  .refine(
    (data) => {
      const startMs = Date.parse(`${data.periodStart}T00:00:00.000Z`);
      const endMs = Date.parse(`${data.periodEnd}T00:00:00.000Z`);
      const inclusiveDays = Math.round((endMs - startMs) / 86_400_000) + 1;
      return inclusiveDays <= MAX_RECOMPUTE_PERIOD_DAYS;
    },
    {
      message: `Recompute period must not exceed ${MAX_RECOMPUTE_PERIOD_DAYS} days`,
      path: ['periodEnd'],
    },
  );

export type RecomputeWaterBalanceInput = z.infer<typeof recomputeWaterBalanceSchema>;

export const anomalyQuerySchema = waterIntelligenceQuerySchema.safeExtend({
  severity: z.enum(SEVERITY_LEVELS).optional(),
  status: z.enum(ANOMALY_STATUSES).optional(),
  anomalyType: z.enum(ANOMALY_TYPES).optional(),
});

export type AnomalyQuery = z.infer<typeof anomalyQuerySchema>;

/**
 * Orthogonal provenance presentation derived cleanly from persisted DB columns
 * (`dataOrigin`, `calculationBasis`, `qualityFlag`) without altering DB enums.
 */
export type MeasurementBasis =
  | 'DIRECT_SENSOR'
  | 'MANUAL_READ'
  | 'OPERATIONAL_IMPORT'
  | 'SYNTHETIC_MODEL'
  | 'DERIVED_ACCOUNTING';

export type QualityStatus =
  | 'VERIFIED'
  | 'PROVISIONAL'
  | 'DEGRADED'
  | 'INTERPOLATED'
  | 'SIMULATED_DEMO';

export interface ProvenanceViewDto {
  dataOrigin: DataOrigin | 'MIXED' | 'NONE';
  measurementBasis: MeasurementBasis;
  calculationBasis: CalculationBasis;
  qualityStatus: QualityStatus;
  originsPresent: readonly DataOrigin[];
  hasSyntheticData: boolean;
  syntheticWarning: string | null;
}

export function deriveProvenanceView(params: {
  origins: readonly DataOrigin[];
  calculationBasis: CalculationBasis;
  qualityFlags?: readonly QualityFlag[];
}): ProvenanceViewDto {
  const uniqueOrigins = [...new Set(params.origins)];
  const hasSyntheticData = uniqueOrigins.includes('SYNTHETIC_DEMO');
  const dataOrigin: DataOrigin | 'MIXED' | 'NONE' =
    uniqueOrigins.length === 0
      ? 'NONE'
      : uniqueOrigins.length === 1
        ? uniqueOrigins[0]
        : 'MIXED';

  let measurementBasis: MeasurementBasis = 'DERIVED_ACCOUNTING';
  if (hasSyntheticData && uniqueOrigins.length === 1) {
    measurementBasis = 'SYNTHETIC_MODEL';
  } else if (params.calculationBasis === 'DERIVED_BALANCE' || params.calculationBasis === 'MODEL_ESTIMATE') {
    measurementBasis = 'DERIVED_ACCOUNTING';
  } else if (dataOrigin === 'SENSOR_IOT') {
    measurementBasis = 'DIRECT_SENSOR';
  } else if (dataOrigin === 'IMPORTED_OPERATIONAL') {
    measurementBasis = 'OPERATIONAL_IMPORT';
  } else if (dataOrigin === 'MANUAL_ENTRY') {
    measurementBasis = 'MANUAL_READ';
  }

  const flags = new Set(params.qualityFlags ?? []);
  let qualityStatus: QualityStatus = 'PROVISIONAL';
  if (hasSyntheticData) {
    qualityStatus = 'SIMULATED_DEMO';
  } else if (flags.has('SUSPECT')) {
    qualityStatus = 'DEGRADED';
  } else if (flags.has('MISSING_INTERPOLATED')) {
    qualityStatus = 'INTERPOLATED';
  } else if (flags.has('VERIFIED')) {
    qualityStatus = 'VERIFIED';
  }

  return {
    dataOrigin,
    measurementBasis,
    calculationBasis: params.calculationBasis,
    qualityStatus,
    originsPresent: uniqueOrigins,
    hasSyntheticData,
    syntheticWarning: hasSyntheticData
      ? 'Includes SYNTHETIC_DEMO records generated for development and validation. Not verified field measurements.'
      : null,
  };
}

export type SivStatus =
  | 'VALID_POSITIVE'
  | 'ZERO_SIV_MEASURED'
  | 'MISSING_SIV_INPUT'
  | 'INVALID_SIV'
  | 'NEGATIVE_SIV_MEASURED';

export interface OverlapResolutionMetaDto {
  calculationVersion: string;
  overlapDetected: boolean;
  excludedSnapshotIds: readonly string[];
  diagnosticFlags: readonly string[];
}

export interface ZoneFilterOptionDto {
  id: string;
  code: string;
  nameEn: string;
  nameTa: string;
  districtId: string;
  districtCode: string;
  districtNameEn: string;
  districtNameTa: string;
}

export interface DistributionZoneRowDto {
  zoneId: string;
  zoneCode: string;
  zoneNameEn: string;
  zoneNameTa: string;
  districtId: string;
  districtCode: string;
  districtNameEn: string;
  districtNameTa: string;
  periodStart: string | null;
  periodEnd: string | null;
  coveredDays: number;
  sivKl: number | null;
  sivMld: number | null;
  sivStatus: SivStatus;
  estimatedPopulation: number | null;
  grossDmaSupplyLpcd: number | null;
  targetSupplyMld: number | null;
  targetSupplyAttainmentPct: number | null;
  estimatedConnections: number | null;
  meteredConnections: number | null;
  connectionMeteringCoveragePct: number | null;
  dataCompletenessPct: number | null;
  dataOrigin: DataOrigin | 'MIXED' | 'NONE';
}

export interface DistributionTrendPointDto {
  periodStart: string;
  periodEnd: string;
  label: string;
  coveredDays: number;
  sivKl: number;
  sivMld: number | null;
  grossDmaSupplyLpcd: number | null;
  targetSupplyAttainmentPct: number | null;
}

export interface DistributionAnalysisDto {
  calculationBasis: 'DERIVED_BALANCE';
  grossSupplyDisclaimer: string;
  provenance: ProvenanceViewDto;
  overlap: OverlapResolutionMetaDto;
  summary: {
    zoneCount: number;
    coveredDays: number;
    netDailySupplyMld: number | null;
    grossDmaSupplyLpcd: number | null;
    targetSupplyMld: number | null;
    targetSupplyAttainmentPct: number | null;
    connectionMeteringCoveragePct: number | null;
    avgDataCompletenessPct: number | null;
  };
  trends: readonly DistributionTrendPointDto[];
  zones: readonly DistributionZoneRowDto[];
}

export interface ConsumptionZoneRowDto {
  zoneId: string;
  zoneCode: string;
  zoneNameEn: string;
  zoneNameTa: string;
  districtCode: string;
  coveredDays: number;
  billedMeteredKl: number;
  billedUnmeteredKl: number;
  unbilledMeteredKl: number;
  unbilledUnmeteredKl: number;
  billingLagAdjustmentKl: number;
  billedAuthorisedKl: number;
  unbilledAuthorisedKl: number;
  authorisedConsumptionKl: number;
  dailyConsumptionKl: number | null;
  dailyBilledAuthorisedKl: number | null;
  dailyUnbilledAuthorisedKl: number | null;
  dailyBilledMeteredKl: number | null;
  dailyBilledUnmeteredKl: number | null;
  dailyUnbilledMeteredKl: number | null;
  dailyUnbilledUnmeteredKl: number | null;
  dailyBillingLagAdjustmentKl: number | null;
  billingLagSharePct: number | null;
  dataOrigin: DataOrigin | 'MIXED' | 'NONE';
}

export interface ConsumptionTrendPointDto {
  periodStart: string;
  periodEnd: string;
  label: string;
  coveredDays: number;
  billedAuthorisedKl: number;
  unbilledAuthorisedKl: number;
  authorisedConsumptionKl: number;
  billingLagAdjustmentKl: number;
  dailyConsumptionKl: number | null;
  billingLagSharePct: number | null;
  periodOverPeriodDeltaPct: number | null;
}

export interface ConsumptionIntelligenceDto {
  calculationBasis: 'DERIVED_BALANCE';
  billingLagAppliedOnce: true;
  noCustomerCategoryNote: string;
  provenance: ProvenanceViewDto;
  overlap: OverlapResolutionMetaDto;
  summary: {
    coveredDays: number;
    billedAuthorisedKl: number;
    unbilledAuthorisedKl: number;
    authorisedConsumptionKl: number;
    billingLagAdjustmentKl: number;
    dailyConsumptionKl: number | null;
    dailyBilledAuthorisedKl: number | null;
    dailyUnbilledAuthorisedKl: number | null;
    dailyBilledMeteredKl: number | null;
    dailyBilledUnmeteredKl: number | null;
    dailyUnbilledMeteredKl: number | null;
    dailyUnbilledUnmeteredKl: number | null;
    dailyBillingLagAdjustmentKl: number | null;
    billingLagSharePct: number | null;
  };
  trends: readonly ConsumptionTrendPointDto[];
  zones: readonly ConsumptionZoneRowDto[];
}

export interface NrwZoneRowDto {
  zoneId: string;
  zoneCode: string;
  zoneNameEn: string;
  zoneNameTa: string;
  districtCode: string;
  coveredDays: number;
  sivKl: number | null;
  sivStatus: SivStatus;
  authorisedConsumptionKl: number;
  nrwKl: number;
  nrwPct: number | null;
  ufwKl: number;
  ufwPct: number | null;
  apparentLossesEstKl: number;
  estimatedResidualRealLossKl: number;
  estimatedResidualRealLossPct: number | null;
  uncertaintyMarginKl: number;
  dataCompletenessPct: number | null;
  confidenceScore: number;
  confidenceBand: ConfidenceBand;
  dominantHypothesis: LossCauseCategory | 'MIXED';
  hasOverAccountedAnomaly: boolean;
  diagnosticFlags: readonly string[];
  dataOrigin: DataOrigin | 'MIXED' | 'NONE';
}

export interface NrwTrendPointDto {
  periodStart: string;
  periodEnd: string;
  label: string;
  sivKl: number;
  authorisedConsumptionKl: number;
  nrwKl: number;
  nrwPct: number | null;
  ufwKl: number;
  apparentLossesEstKl: number;
  estimatedResidualRealLossKl: number;
}

export interface NrwIntelligenceDto {
  calculationBasis: 'DERIVED_BALANCE';
  isMeasuredLeakage: false;
  residualDisclaimer: string;
  provenance: ProvenanceViewDto;
  overlap: OverlapResolutionMetaDto;
  summary: {
    sivKl: number | null;
    sivInflowKl: number;
    sivExportKl: number;
    authorisedConsumptionKl: number;
    nrwKl: number;
    nrwPct: number | null;
    ufwKl: number;
    ufwPct: number | null;
    apparentLossesEstKl: number;
    estimatedResidualRealLossKl: number;
    estimatedResidualRealLossPct: number | null;
    uncertaintyMarginKl: number;
    confidenceScore: number;
    confidenceBand: ConfidenceBand;
    hasOverAccountedAnomaly: boolean;
  };
  trends: readonly NrwTrendPointDto[];
  zones: readonly NrwZoneRowDto[];
}

export interface SupplyDemandZoneRowDto {
  zoneId: string;
  zoneCode: string;
  zoneNameEn: string;
  zoneNameTa: string;
  districtCode: string;
  coveredDays: number;
  sivMld: number | null;
  dailyConsumptionMld: number | null;
  targetSupplyMld: number | null;
  recordedSupplyDemandRatioPct: number | null;
  supplyVarianceVsTargetMld: number | null;
  supplyVarianceVsTargetPct: number | null;
  imbalanceSignal: 'BALANCED' | 'SUPPLY_SURPLUS_GAP' | 'OVER_ACCOUNTED' | 'BELOW_TARGET' | 'INSUFFICIENT_DATA';
}

export interface SupplyDemandTrendPointDto {
  periodStart: string;
  periodEnd: string;
  label: string;
  sivMld: number | null;
  dailyConsumptionMld: number | null;
  targetSupplyMld: number | null;
  recordedSupplyDemandRatioPct: number | null;
  supplyVarianceVsTargetPct: number | null;
}

export interface SupplyDemandDto {
  calculationBasis: 'DERIVED_BALANCE';
  targetVsDemandDisclaimer: string;
  forecastAvailable: false;
  forecastNote: string;
  provenance: ProvenanceViewDto;
  overlap: OverlapResolutionMetaDto;
  summary: {
    sivMld: number | null;
    dailyConsumptionMld: number | null;
    targetSupplyMld: number | null;
    recordedSupplyDemandRatioPct: number | null;
    supplyVarianceVsTargetMld: number | null;
    supplyVarianceVsTargetPct: number | null;
  };
  trends: readonly SupplyDemandTrendPointDto[];
  zones: readonly SupplyDemandZoneRowDto[];
}

export interface DetectedAnomalySignalDto {
  dedupKey: string;
  zoneId: string;
  zoneCode: string;
  meterId: string | null;
  meterCode: string | null;
  ruleType: AnomalyType | 'FLOW_DECREASE' | 'CONSUMPTION_DEVIATION';
  persistedAnomalyType: AnomalyType | null;
  severity: SeverityLevel;
  confidenceScore: number;
  confidenceBand: ConfidenceBand;
  status: AnomalyStatus;
  isConfirmedLeak: false;
  observationWindowStart: string;
  observationWindowEnd: string;
  baselineWindowStart: string | null;
  baselineWindowEnd: string | null;
  observedValue: number;
  baselineValue: number;
  deltaPct: number | null;
  zScore: number | null;
  unit: string;
  engineName: string;
  engineVersion: string;
  corroboratedSignals: readonly string[];
  sensorCalibrationWarning: boolean;
  diagnosticNotes: readonly string[];
  calculationBasis: CalculationBasis;
  dataOrigin: DataOrigin;
}

export interface PersistedAnomalyEventDto {
  id: string;
  zoneId: string;
  zoneCode: string;
  meterId: string | null;
  meterCode: string | null;
  anomalyType: AnomalyType;
  severity: SeverityLevel;
  status: AnomalyStatus;
  isConfirmedLeak: boolean;
  detectedAt: string;
  windowStart: string;
  windowEnd: string;
  observedValue: number;
  baselineValue: number;
  deviationScore: number;
  unit: string;
  estimatedExcessKl: number | null;
  engineName: string;
  engineVersion: string;
  calculationBasis: CalculationBasis;
  dataOrigin: DataOrigin;
  explanationFactors: Record<string, unknown>;
}

export interface AnomalyIntelligenceDto {
  provenance: ProvenanceViewDto;
  ruleEngineVersion: string;
  suspectedOnlyPolicyNote: string;
  persistedEvents: readonly PersistedAnomalyEventDto[];
  evaluatedSignals: readonly DetectedAnomalySignalDto[];
  contextWarnings: readonly {
    zoneCode: string;
    meterCode: string | null;
    code: string;
    message: string;
  }[];
  summary: {
    persistedTotal: number;
    evaluatedTotal: number;
    confirmedLeakCount: number;
    byRule: Record<string, number>;
    bySeverity: Record<SeverityLevel, number>;
  };
}

export interface MeterQualityRowDto {
  meterId: string;
  meterCode: string;
  meterType: string;
  status: 'ACTIVE' | 'CALIBRATION_DUE' | 'FAULTY' | 'DECOMMISSIONED';
  zoneId: string;
  zoneCode: string;
  installedAt: string | null;
  decommissionedAt: string | null;
  lastCalibratedAt: string | null;
  expectedSlots: number;
  observedValidSlots: number;
  interpolatedSlotCount: number;
  suspectSlotCount: number;
  duplicateSlotCount: number;
  windowMismatchCount: number;
  boundaryPartialSlotCount: number;
  outOfLifecycleSlotCount: number;
  extraSlots: number;
  completenessPct: number | null;
  includedInTotal: boolean;
  includedInActive: boolean;
  warnings: readonly string[];
}

export interface BillingTelemetryMismatchDto {
  zoneId: string;
  zoneCode: string;
  billingPeriodStart: string;
  billingPeriodEnd: string;
  telemetryStart: string | null;
  telemetryEnd: string | null;
  missingDaysCount: number;
  invalidObservationCount?: number;
  invalidOnlyDayCount?: number;
  noDataDayCount?: number;
  mismatchType: 'NO_TELEMETRY' | 'PARTIAL_COVERAGE' | 'INVALID_ONLY';
}

export interface ScheduleQualityIssueDto {
  code:
    | 'SCHEDULE_OVERLAP_CONFLICT'
    | 'INVALID_SCHEDULE_RANGE'
    | 'INVALID_SCHEDULE_WINDOW'
    | 'SCHEDULE_GAP_DETECTED'
    | 'MISSING_SCHEDULE';
  meterId: string;
  startIso: string;
  endIso: string;
  message: string;
}

export interface DataQualityDto {
  provenance: ProvenanceViewDto;
  summary: {
    totalExpectedSlots: number;
    activeExpectedSlots: number;
    totalObservedValidSlots: number;
    activeObservedValidSlots: number;
    totalCompletenessPct: number | null;
    activeMeterCompletenessPct: number | null;
    interpolatedSlotCount: number;
    suspectSlotCount: number;
    duplicateSlotCount: number;
    windowMismatchCount: number;
    boundaryPartialSlotCount: number;
    outOfLifecycleSlotCount: number;
    extraSlots: number;
    notYetInstalledMeterCount: number;
    faultyMeterCount: number;
    calibrationDueMeterCount: number;
    decommissionedMeterCount: number;
    missingMeasurementPeriods: number;
  };
  meters: readonly MeterQualityRowDto[];
  billingTelemetryMismatches: readonly BillingTelemetryMismatchDto[];
  scheduleIssues?: readonly ScheduleQualityIssueDto[];
}

export interface WaterIntelligenceOverviewDto {
  filters: {
    startDate: string | null;
    endDate: string | null;
    districtId: string | null;
    zoneId: string | null;
    dataOrigin: DataOrigin | null;
    calculationVersion: string;
  };
  availableZones: readonly ZoneFilterOptionDto[];
  distribution: DistributionAnalysisDto;
  consumption: ConsumptionIntelligenceDto;
  nrw: NrwIntelligenceDto;
  supplyDemand: SupplyDemandDto;
  anomalies: AnomalyIntelligenceDto;
  dataQuality: DataQualityDto;
}

export interface RecomputeZoneOutcomeDto {
  zoneId: string;
  zoneCode: string;
  status: 'RECOMPUTED' | 'UNCHANGED' | 'SKIPPED_MISSING_DATA' | 'CONFLICT';
  snapshotId: string | null;
  periodStart: string;
  periodEnd: string;
  calculationVersion: string;
  diagnosticFlags: readonly string[];
  message: string;
}

export interface RecomputeWaterBalanceResponseDto {
  calculationVersion: string;
  outcomes: readonly RecomputeZoneOutcomeDto[];
}
