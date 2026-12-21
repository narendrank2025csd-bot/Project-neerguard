import { z } from 'zod';
import {
  DATA_ORIGINS,
  type AnomalyStatus,
  type CalculationBasis,
  type DataOrigin,
  type InspectionStatus,
  type SeverityLevel,
} from './enums.ts';
import type { ConfidenceBand } from './water-balance.ts';

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isValidIsoCalendarDate(value: string): boolean {
  if (!ISO_DATE_REGEX.test(value)) {
    return false;
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export const commandCentreQuerySchema = z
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
    dataOrigin: z.enum(DATA_ORIGINS).optional(),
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

export type CommandCentreQuery = z.infer<typeof commandCentreQuerySchema>;

export interface CommandCentreDistrictOptionDto {
  id: string;
  code: string;
  nameEn: string;
  nameTa: string;
  dataOrigin: DataOrigin;
}

export interface WaterBalanceSummaryDto {
  calculationBasis: CalculationBasis;
  isMeasuredLeakage: false;
  unit: 'kL';
  snapshotCount: number;
  zoneCountCovered: number;
  sivInflowKl: number;
  sivExportKl: number;
  sivKl: number;
  sivMld: number;
  billedAuthorisedKl: number;
  unbilledAuthorisedKl: number;
  authorisedConsumptionKl: number;
  nrwKl: number;
  nrwPct: number | null;
  ufwKl: number;
  ufwPct: number | null;
  apparentLossesEstKl: number;
  estimatedResidualRealLossKl: number;
  estimatedResidualRealLossPct: number | null;
  uncertaintyMarginKl: number;
  avgDataCompletenessPct: number;
  avgConfidenceScore: number;
  confidenceBand: ConfidenceBand;
  hasOverAccountedAnomaly: boolean;
  residualNote: string;
}

export interface DistrictComparisonRowDto {
  districtId: string;
  code: string;
  nameEn: string;
  nameTa: string;
  zoneCount: number;
  snapshotCount: number;
  sivKl: number;
  nrwKl: number;
  nrwPct: number | null;
  ufwKl: number;
  ufwPct: number | null;
  apparentLossesEstKl: number;
  estimatedResidualRealLossKl: number;
  dataCompletenessPct: number;
  confidenceScore: number;
  confidenceBand: ConfidenceBand;
  openAnomaliesCount: number;
  confirmedLeakAnomaliesCount: number;
  activeInspectionsCount: number;
  dataOrigin: DataOrigin | 'MIXED';
}

export interface SupplyTrendPointDto {
  periodStart: string;
  periodEnd: string;
  label: string;
  sivKl: number;
  billedAuthorisedKl: number;
  unbilledAuthorisedKl: number;
  nrwKl: number;
  ufwKl: number;
  apparentLossesEstKl: number;
  estimatedResidualRealLossKl: number;
}

export interface AnomalySummaryDto {
  total: number;
  openCount: number;
  suspectedCount: number;
  confirmedLeakCount: number;
  resolvedCount: number;
  bySeverity: Readonly<Record<SeverityLevel, number>>;
  byStatus: Partial<Record<AnomalyStatus, number>>;
}

export interface InspectionSummaryDto {
  total: number;
  activeCount: number;
  pendingVerificationCount: number;
  closedCount: number;
  overdueCount: number;
  byStatus: Partial<Record<InspectionStatus, number>>;
}

export interface ProvenanceSummaryDto {
  originsPresent: readonly DataOrigin[];
  hasSyntheticData: boolean;
  dominantOrigin: DataOrigin | 'MIXED' | 'NONE';
}

export interface CommandCentreOverviewDto {
  filters: {
    startDate: string | null;
    endDate: string | null;
    districtId: string | null;
    dataOrigin: DataOrigin | null;
  };
  scope: {
    hasStatewideRead: boolean;
    authorizedDistrictCount: number;
    authorizedZoneCount: number;
  };
  provenance: ProvenanceSummaryDto;
  waterBalance: WaterBalanceSummaryDto;
  districtComparisons: readonly DistrictComparisonRowDto[];
  supplyTrends: readonly SupplyTrendPointDto[];
  anomalies: AnomalySummaryDto;
  inspections: InspectionSummaryDto;
}
