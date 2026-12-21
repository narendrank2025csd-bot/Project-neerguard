import type {
  AnomalySummaryDto,
  CommandCentreDistrictOptionDto,
  CommandCentreOverviewDto,
  CommandCentreQuery,
  DistrictComparisonRowDto,
  InspectionSummaryDto,
  ProvenanceSummaryDto,
  SupplyTrendPointDto,
  WaterBalanceSummaryDto,
} from '../../shared/command-centre.ts';
import type {
  AnomalyStatus,
  DataOrigin,
  InspectionStatus,
  SeverityLevel,
} from '../../shared/enums.ts';
import type { AccessScope } from '../../shared/permissions.ts';
import {
  classifyConfidenceBand,
  round2,
  round3,
} from '../../shared/water-balance.ts';
import type {
  CommandCentreAnomalyRow,
  CommandCentreDistrictRow,
  CommandCentreInspectionRow,
  CommandCentreSnapshotRow,
  CommandCentreStore,
} from '../db/repositories/command-centre.repository.ts';
import { AppError } from '../middleware/error-handler.ts';

const MS_PER_DAY = 86_400_000;
const RESIDUAL_CLASSIFICATION_NOTE =
  'Estimated residual real loss is derived from water-balance accounting (UFW − Apparent Losses) and is NOT directly measured leakage. On-site field inspection is required to confirm physical leakage.';

const OPEN_ANOMALY_STATUSES = new Set<AnomalyStatus>([
  'NEW',
  'UNDER_REVIEW',
  'ESCALATED_TO_INSPECTION',
]);
const SUSPECTED_ANOMALY_STATUSES = new Set<AnomalyStatus>([
  'NEW',
  'UNDER_REVIEW',
  'ESCALATED_TO_INSPECTION',
  'METER_FAULT_SUSPECTED',
]);
const CLOSED_INSPECTION_STATUSES = new Set<InspectionStatus>(['CLOSED', 'CANCELLED']);
const PENDING_VERIFICATION_STATUSES = new Set<InspectionStatus>([
  'REPAIR_COMPLETED',
  'PENDING_VERIFICATION',
]);

/**
 * Counts distinct UTC calendar days covered across snapshots so gapped periods
 * (e.g. January and June without Feb–May) do not artificially dilute MLD.
 */
function countCoveredPeriodDays(snapshots: readonly CommandCentreSnapshotRow[]): number {
  if (snapshots.length === 0) {
    return 1;
  }
  const coveredDays = new Set<number>();
  for (const snap of snapshots) {
    const startMs = Date.parse(`${snap.periodStart}T00:00:00.000Z`);
    const endMs = Date.parse(`${snap.periodEnd}T00:00:00.000Z`);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) {
      continue;
    }
    const startDay = Math.floor(startMs / MS_PER_DAY);
    const endDay = Math.floor(endMs / MS_PER_DAY);
    // Safety cap per snapshot (max 366 days, matching waterBalanceInputSchema)
    const boundedEnd = Math.min(endDay, startDay + 365);
    for (let day = startDay; day <= boundedEnd; day += 1) {
      coveredDays.add(day);
    }
  }
  return Math.max(1, coveredDays.size);
}

function aggregateWaterBalance(
  snapshots: readonly CommandCentreSnapshotRow[],
): WaterBalanceSummaryDto {
  const uniqueZones = new Set<string>();
  let sivInflowKl = 0;
  let sivExportKl = 0;
  let sivKl = 0;
  let billedAuthorisedKl = 0;
  let unbilledAuthorisedKl = 0;
  let authorisedConsumptionKl = 0;
  let nrwKl = 0;
  let ufwKl = 0;
  let apparentLossesEstKl = 0;
  let estimatedResidualRealLossKl = 0;
  let uncertaintySquaresSum = 0;
  let completenessSum = 0;
  let confidenceSum = 0;
  let hasOverAccountedAnomaly = false;

  for (const snap of snapshots) {
    uniqueZones.add(snap.zoneId);
    sivInflowKl += snap.sivInflowKl;
    sivExportKl += snap.sivExportKl;
    sivKl += snap.systemInputVolumeKl;
    billedAuthorisedKl += snap.billedAuthorisedKl;
    unbilledAuthorisedKl += snap.unbilledAuthorisedKl;
    authorisedConsumptionKl += snap.authorisedConsumptionKl;
    nrwKl += snap.nrwKl;
    ufwKl += snap.ufwKl;
    apparentLossesEstKl += snap.apparentLossesEstKl;
    // Residual is intentionally signed and never silently clamped to zero
    estimatedResidualRealLossKl += snap.estimatedResidualRealLossKl;
    if (snap.estimatedResidualRealLossKl < 0) {
      hasOverAccountedAnomaly = true;
    }
    // Root-sum-of-squares propagation across independent zone/period uncertainties
    uncertaintySquaresSum += snap.uncertaintyMarginKl ** 2;
    completenessSum += snap.dataCompletenessPct;
    confidenceSum += snap.confidenceScore;
  }

  const count = snapshots.length;
  const periodDays = countCoveredPeriodDays(snapshots);
  const roundedSiv = round3(sivKl);
  const roundedNrw = round3(nrwKl);
  const roundedUfw = round3(ufwKl);
  const roundedResidual = round3(estimatedResidualRealLossKl);
  if (roundedResidual < 0) {
    hasOverAccountedAnomaly = true;
  }
  const avgDataCompletenessPct = count > 0 ? round2(completenessSum / count) : 0;
  const rawAvgConfidence = count > 0 ? round2(confidenceSum / count) : 0;
  const classified =
    count === 0
      ? { confidenceScore: 0, confidenceBand: 'INSUFFICIENT_DATA' as const }
      : classifyConfidenceBand({
          sivKl: roundedSiv,
          dataCompletenessPct: avgDataCompletenessPct,
          confidenceScore: rawAvgConfidence,
          hasOverAccountedAnomaly,
        });

  return {
    calculationBasis: 'DERIVED_BALANCE',
    isMeasuredLeakage: false,
    unit: 'kL',
    snapshotCount: count,
    zoneCountCovered: uniqueZones.size,
    sivInflowKl: round3(sivInflowKl),
    sivExportKl: round3(sivExportKl),
    sivKl: roundedSiv,
    sivMld: count > 0 ? round3(roundedSiv / 1000 / periodDays) : 0,
    billedAuthorisedKl: round3(billedAuthorisedKl),
    unbilledAuthorisedKl: round3(unbilledAuthorisedKl),
    authorisedConsumptionKl: round3(authorisedConsumptionKl),
    nrwKl: roundedNrw,
    nrwPct: roundedSiv > 0 ? round2((roundedNrw / roundedSiv) * 100) : null,
    ufwKl: roundedUfw,
    ufwPct: roundedSiv > 0 ? round2((roundedUfw / roundedSiv) * 100) : null,
    apparentLossesEstKl: round3(apparentLossesEstKl),
    estimatedResidualRealLossKl: roundedResidual,
    estimatedResidualRealLossPct:
      roundedSiv > 0 ? round2((roundedResidual / roundedSiv) * 100) : null,
    uncertaintyMarginKl: round3(Math.sqrt(uncertaintySquaresSum)),
    avgDataCompletenessPct,
    avgConfidenceScore: classified.confidenceScore,
    confidenceBand: classified.confidenceBand,
    hasOverAccountedAnomaly,
    residualNote: RESIDUAL_CLASSIFICATION_NOTE,
  };
}

function summarizeAnomalies(rows: readonly CommandCentreAnomalyRow[]): AnomalySummaryDto {
  const bySeverity: Record<SeverityLevel, number> = {
    LOW: 0,
    MEDIUM: 0,
    HIGH: 0,
    CRITICAL: 0,
  };
  const byStatus: Partial<Record<AnomalyStatus, number>> = {};
  let openCount = 0;
  let suspectedCount = 0;
  let confirmedLeakCount = 0;
  let resolvedCount = 0;

  for (const row of rows) {
    bySeverity[row.severity] += 1;
    byStatus[row.status] = (byStatus[row.status] ?? 0) + 1;
    if (OPEN_ANOMALY_STATUSES.has(row.status)) {
      openCount += 1;
    }
    if (SUSPECTED_ANOMALY_STATUSES.has(row.status)) {
      suspectedCount += 1;
    }
    if (row.status === 'CONFIRMED_LEAK') {
      confirmedLeakCount += 1;
    }
    if (row.status === 'RESOLVED') {
      resolvedCount += 1;
    }
  }

  return {
    total: rows.length,
    openCount,
    suspectedCount,
    confirmedLeakCount,
    resolvedCount,
    bySeverity,
    byStatus,
  };
}

function summarizeInspections(
  rows: readonly CommandCentreInspectionRow[],
  nowIso: string,
): InspectionSummaryDto {
  const nowMs = Date.parse(nowIso);
  const byStatus: Partial<Record<InspectionStatus, number>> = {};
  let activeCount = 0;
  let pendingVerificationCount = 0;
  let closedCount = 0;
  let overdueCount = 0;

  for (const row of rows) {
    byStatus[row.status] = (byStatus[row.status] ?? 0) + 1;
    const isClosed = CLOSED_INSPECTION_STATUSES.has(row.status);
    if (isClosed) {
      closedCount += 1;
    } else {
      activeCount += 1;
      if (row.dueAt && Date.parse(row.dueAt) < nowMs) {
        overdueCount += 1;
      }
    }
    if (PENDING_VERIFICATION_STATUSES.has(row.status)) {
      pendingVerificationCount += 1;
    }
  }

  return {
    total: rows.length,
    activeCount,
    pendingVerificationCount,
    closedCount,
    overdueCount,
    byStatus,
  };
}

function resolveOriginSummary(origins: readonly DataOrigin[]): ProvenanceSummaryDto {
  const unique = [...new Set(origins)];
  const hasSyntheticData = unique.includes('SYNTHETIC_DEMO');
  const dominantOrigin: DataOrigin | 'MIXED' | 'NONE' =
    unique.length === 0 ? 'NONE' : unique.length === 1 ? unique[0] : 'MIXED';
  return {
    originsPresent: unique,
    hasSyntheticData,
    dominantOrigin,
  };
}

function buildDistrictComparisons(
  districtRows: readonly CommandCentreDistrictRow[],
  zones: readonly { id: string; districtId: string }[],
  snapshots: readonly CommandCentreSnapshotRow[],
  anomalies: readonly CommandCentreAnomalyRow[],
  inspections: readonly CommandCentreInspectionRow[],
): readonly DistrictComparisonRowDto[] {
  return districtRows.map((district) => {
    const dZones = zones.filter((z) => z.districtId === district.id);
    const dSnapshots = snapshots.filter((s) => s.districtId === district.id);
    const dAnomalies = anomalies.filter((a) => a.districtId === district.id);
    const dInspections = inspections.filter((i) => i.districtId === district.id);

    const balance = aggregateWaterBalance(dSnapshots);
    const origins = new Set<DataOrigin>(dSnapshots.map((s) => s.dataOrigin));
    const dataOrigin: DataOrigin | 'MIXED' =
      origins.size === 0
        ? district.dataOrigin
        : origins.size === 1
          ? [...origins][0]
          : 'MIXED';

    return {
      districtId: district.id,
      code: district.code,
      nameEn: district.nameEn,
      nameTa: district.nameTa,
      zoneCount: dZones.length,
      snapshotCount: balance.snapshotCount,
      sivKl: balance.sivKl,
      nrwKl: balance.nrwKl,
      nrwPct: balance.nrwPct,
      ufwKl: balance.ufwKl,
      ufwPct: balance.ufwPct,
      apparentLossesEstKl: balance.apparentLossesEstKl,
      estimatedResidualRealLossKl: balance.estimatedResidualRealLossKl,
      dataCompletenessPct: balance.avgDataCompletenessPct,
      confidenceScore: balance.avgConfidenceScore,
      confidenceBand: balance.confidenceBand,
      openAnomaliesCount: dAnomalies.filter((a) => OPEN_ANOMALY_STATUSES.has(a.status)).length,
      confirmedLeakAnomaliesCount: dAnomalies.filter((a) => a.status === 'CONFIRMED_LEAK').length,
      activeInspectionsCount: dInspections.filter((i) => !CLOSED_INSPECTION_STATUSES.has(i.status))
        .length,
      dataOrigin,
    };
  });
}

function buildSupplyTrends(
  snapshots: readonly CommandCentreSnapshotRow[],
): readonly SupplyTrendPointDto[] {
  const buckets = new Map<
    string,
    {
      periodStart: string;
      periodEnd: string;
      sivKl: number;
      billedAuthorisedKl: number;
      unbilledAuthorisedKl: number;
      nrwKl: number;
      ufwKl: number;
      apparentLossesEstKl: number;
      estimatedResidualRealLossKl: number;
    }
  >();

  for (const snap of snapshots) {
    const key = `${snap.periodStart}:${snap.periodEnd}`;
    const existing = buckets.get(key) ?? {
      periodStart: snap.periodStart,
      periodEnd: snap.periodEnd,
      sivKl: 0,
      billedAuthorisedKl: 0,
      unbilledAuthorisedKl: 0,
      nrwKl: 0,
      ufwKl: 0,
      apparentLossesEstKl: 0,
      estimatedResidualRealLossKl: 0,
    };
    existing.sivKl += snap.systemInputVolumeKl;
    existing.billedAuthorisedKl += snap.billedAuthorisedKl;
    existing.unbilledAuthorisedKl += snap.unbilledAuthorisedKl;
    existing.nrwKl += snap.nrwKl;
    existing.ufwKl += snap.ufwKl;
    existing.apparentLossesEstKl += snap.apparentLossesEstKl;
    existing.estimatedResidualRealLossKl += snap.estimatedResidualRealLossKl;
    buckets.set(key, existing);
  }

  const sorted = [...buckets.values()].sort((a, b) =>
    a.periodStart.localeCompare(b.periodStart) || a.periodEnd.localeCompare(b.periodEnd),
  );
  const monthCounts = new Map<string, number>();
  for (const bucket of sorted) {
    const month = bucket.periodStart.slice(0, 7);
    monthCounts.set(month, (monthCounts.get(month) ?? 0) + 1);
  }

  return sorted.map((bucket) => {
    const month = bucket.periodStart.slice(0, 7);
    const label = (monthCounts.get(month) ?? 0) > 1 ? bucket.periodStart : month;
    return {
      periodStart: bucket.periodStart,
      periodEnd: bucket.periodEnd,
      label,
      sivKl: round3(bucket.sivKl),
      billedAuthorisedKl: round3(bucket.billedAuthorisedKl),
      unbilledAuthorisedKl: round3(bucket.unbilledAuthorisedKl),
      nrwKl: round3(bucket.nrwKl),
      ufwKl: round3(bucket.ufwKl),
      apparentLossesEstKl: round3(bucket.apparentLossesEstKl),
      estimatedResidualRealLossKl: round3(bucket.estimatedResidualRealLossKl),
    };
  });
}

export class CommandCentreService {
  private readonly store: CommandCentreStore;

  constructor(store: CommandCentreStore) {
    this.store = store;
  }

  async listDistrictOptions(scope: AccessScope): Promise<readonly CommandCentreDistrictOptionDto[]> {
    return this.store.listAuthorizedDistricts(scope);
  }

  async getOverview(
    scope: AccessScope,
    query: CommandCentreQuery,
    nowIso: string = new Date().toISOString(),
  ): Promise<CommandCentreOverviewDto> {
    const dataset = await this.store.loadDataset(scope, {
      startDate: query.startDate,
      endDate: query.endDate,
      districtId: query.districtId,
      dataOrigin: query.dataOrigin,
    });

    const allOrigins: DataOrigin[] = [
      ...dataset.snapshots.map((s) => s.dataOrigin),
      ...dataset.anomalies.map((a) => a.dataOrigin),
      ...dataset.inspections.map((i) => i.dataOrigin),
    ];

    return {
      filters: {
        startDate: query.startDate ?? null,
        endDate: query.endDate ?? null,
        districtId: query.districtId ?? null,
        dataOrigin: query.dataOrigin ?? null,
      },
      scope: {
        hasStatewideRead: scope.hasStatewideRead,
        authorizedDistrictCount: dataset.districts.length,
        authorizedZoneCount: dataset.zones.length,
      },
      provenance: resolveOriginSummary(allOrigins),
      waterBalance: aggregateWaterBalance(dataset.snapshots),
      districtComparisons: buildDistrictComparisons(
        dataset.districts,
        dataset.zones,
        dataset.snapshots,
        dataset.anomalies,
        dataset.inspections,
      ),
      supplyTrends: buildSupplyTrends(dataset.snapshots),
      anomalies: summarizeAnomalies(dataset.anomalies),
      inspections: summarizeInspections(dataset.inspections, nowIso),
    };
  }
}

/**
 * Explicit unavailable store used when PostgreSQL is not configured.
 * Refuses to return synthetic fallback numbers in place of real database queries.
 */
export function createUnconfiguredCommandCentreStore(): CommandCentreStore {
  const unavailable = () =>
    new AppError(
      503,
      'DATABASE_NOT_CONFIGURED',
      'PostgreSQL is not configured in this environment. Command Centre analytics require a live database connection.',
    );

  return {
    async listAuthorizedDistricts() {
      throw unavailable();
    },
    async loadDataset() {
      throw unavailable();
    },
  };
}
