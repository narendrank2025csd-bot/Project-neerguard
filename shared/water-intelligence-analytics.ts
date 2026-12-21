import type { DataOrigin, LossCauseCategory } from './enums.ts';
import {
  WATER_BALANCE_VERSION,
  classifyConfidenceBand,
  round2,
  round3,
} from './water-balance.ts';
import type {
  ConsumptionAnalysisInputSnapshot,
  OverlapResolutionResult,
  SivClassification,
} from './water-intelligence-analytics.types.ts';
import type {
  ConsumptionIntelligenceDto,
  ConsumptionTrendPointDto,
  ConsumptionZoneRowDto,
  DistributionAnalysisDto,
  DistributionTrendPointDto,
  DistributionZoneRowDto,
  NrwIntelligenceDto,
  NrwTrendPointDto,
  NrwZoneRowDto,
  OverlapResolutionMetaDto,
  ProvenanceViewDto,
  SivStatus,
  SupplyDemandDto,
  SupplyDemandTrendPointDto,
  SupplyDemandZoneRowDto,
} from './water-intelligence.ts';

const MS_PER_DAY = 86_400_000;

export interface AnalyticsZoneMeta {
  id: string;
  code: string;
  nameEn: string;
  nameTa: string;
  districtId: string;
  districtCode: string;
  districtNameEn: string;
  districtNameTa: string;
  estimatedConnections: number | null;
  meteredConnections: number | null;
  estimatedPopulation: number | null;
  targetSupplyMld: number | null;
}

export interface AnalyticsSnapshotRow {
  id: string;
  zoneId: string;
  periodStart: string;
  periodEnd: string;
  calculationVersion: string;
  sivInflowKl: number;
  sivExportKl: number;
  systemInputVolumeKl: number;
  billedAuthorisedKl: number;
  unbilledAuthorisedKl: number;
  authorisedConsumptionKl: number;
  nrwKl: number;
  ufwKl: number;
  apparentLossesEstKl: number;
  estimatedResidualRealLossKl: number;
  uncertaintyMarginKl: number;
  dataCompletenessPct: number;
  confidenceScore: number;
  dominantHypothesis: LossCauseCategory;
  diagnosticFlags: readonly string[];
  dataOrigin: DataOrigin;
  computedAt: Date;
}

export interface AnalyticsConsumptionRow {
  zoneId: string;
  periodStart: string;
  periodEnd: string;
  billedMeteredKl: number;
  billedUnmeteredKl: number;
  unbilledMeteredKl: number;
  unbilledUnmeteredKl: number;
  billingLagAdjustmentKl: number;
  dataOrigin: DataOrigin;
}

export function countDistinctUtcDays(
  ranges: readonly { periodStart: string; periodEnd: string }[],
): number {
  const days = new Set<number>();
  for (const r of ranges) {
    const startMs = Date.parse(`${r.periodStart}T00:00:00.000Z`);
    const endMs = Date.parse(`${r.periodEnd}T00:00:00.000Z`);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) {
      continue;
    }
    const startDay = Math.floor(startMs / MS_PER_DAY);
    const endDay = Math.min(Math.floor(endMs / MS_PER_DAY), startDay + 365);
    for (let d = startDay; d <= endDay; d += 1) {
      days.add(d);
    }
  }
  return days.size;
}

function isFullCalendarMonth(periodStart: string, periodEnd: string): boolean {
  const start = new Date(`${periodStart}T00:00:00.000Z`);
  const end = new Date(`${periodEnd}T00:00:00.000Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return false;
  }
  if (start.getUTCDate() !== 1) {
    return false;
  }
  const nextDay = new Date(end.getTime() + MS_PER_DAY);
  return (
    start.getUTCFullYear() === end.getUTCFullYear() &&
    start.getUTCMonth() === end.getUTCMonth() &&
    nextDay.getUTCDate() === 1
  );
}

/**
 * Canonical non-overlapping snapshot cover policy (Part A1):
 *   1. Pin `calculationVersion` (default `IWA-TS-1.0.0`).
 *   2. Detect overlaps per zone via interval sweep.
 *   3. Prefer full calendar months > widest span > latest `computedAt` > deterministic `id ASC`.
 *   4. Exclude dominated rows and emit `OVERLAPPING_SNAPSHOTS_EXCLUDED` (never double-count).
 */
export function selectCanonicalNonOverlappingSnapshots(
  snapshots: readonly AnalyticsSnapshotRow[],
  calculationVersion: string = WATER_BALANCE_VERSION,
): OverlapResolutionResult<AnalyticsSnapshotRow> {
  const pinned = snapshots.filter((s) => s.calculationVersion === calculationVersion);
  const byZone = new Map<string, AnalyticsSnapshotRow[]>();
  for (const s of pinned) {
    const list = byZone.get(s.zoneId) ?? [];
    list.push(s);
    byZone.set(s.zoneId, list);
  }

  const selected: AnalyticsSnapshotRow[] = [];
  const excludedIds: string[] = [];
  let overlapDetected = false;

  for (const zoneRows of byZone.values()) {
    const ranked = [...zoneRows].sort((a, b) => {
      const aFull = isFullCalendarMonth(a.periodStart, a.periodEnd) ? 1 : 0;
      const bFull = isFullCalendarMonth(b.periodStart, b.periodEnd) ? 1 : 0;
      if (bFull !== aFull) {
        return bFull - aFull;
      }
      const aSpan = countDistinctUtcDays([a]);
      const bSpan = countDistinctUtcDays([b]);
      if (bSpan !== aSpan) {
        return bSpan - aSpan;
      }
      const compDiff = b.computedAt.getTime() - a.computedAt.getTime();
      if (compDiff !== 0) {
        return compDiff;
      }
      return a.id.localeCompare(b.id);
    });

    const accepted: AnalyticsSnapshotRow[] = [];
    for (const candidate of ranked) {
      const overlapsExisting = accepted.some(
        (existing) =>
          candidate.periodStart <= existing.periodEnd &&
          candidate.periodEnd >= existing.periodStart,
      );
      if (overlapsExisting) {
        overlapDetected = true;
        excludedIds.push(candidate.id);
      } else {
        accepted.push(candidate);
      }
    }
    selected.push(...accepted);
  }

  selected.sort(
    (a, b) =>
      a.periodStart.localeCompare(b.periodStart) ||
      a.periodEnd.localeCompare(b.periodEnd) ||
      a.zoneId.localeCompare(b.zoneId),
  );

  return {
    selected,
    meta: {
      calculationVersion,
      overlapDetected,
      excludedSnapshotIds: excludedIds,
      diagnosticFlags: overlapDetected ? ['OVERLAPPING_SNAPSHOTS_EXCLUDED'] : [],
    },
  };
}

/**
 * 4-state SIV classification (Part A4) preventing genuine zero, missing data,
 * invalid inputs, and negative SIV from collapsing into a single misleading label.
 */
export function classifySivState(params: {
  inletKl: number | null;
  exportKl: number | null;
  observedIntervals: number;
  dataCompletenessPct: number;
}): SivClassification {
  if (params.inletKl === null || params.exportKl === null) {
    return {
      sivKl: null,
      status: 'MISSING_SIV_INPUT',
      diagnosticFlags: ['MISSING_SIV_INPUT', 'INCOMPLETE_METER_DATA'],
    };
  }
  if (!Number.isFinite(params.inletKl) || !Number.isFinite(params.exportKl)) {
    return {
      sivKl: null,
      status: 'INVALID_SIV',
      diagnosticFlags: ['INVALID_SIV'],
    };
  }
  if (params.dataCompletenessPct <= 0 && params.observedIntervals <= 0) {
    return {
      sivKl: null,
      status: 'INVALID_SIV',
      diagnosticFlags: ['INVALID_SIV', 'INCOMPLETE_METER_DATA'],
    };
  }
  const sivKl = round3(params.inletKl - params.exportKl);
  if (sivKl < 0) {
    return {
      sivKl,
      status: 'NEGATIVE_SIV_MEASURED',
      diagnosticFlags: ['INVALID_SIV', 'NEGATIVE_SIV_MEASURED'],
    };
  }
  if (sivKl === 0) {
    return {
      sivKl: 0,
      status: 'ZERO_SIV_MEASURED',
      diagnosticFlags: ['ZERO_SIV_MEASURED'],
    };
  }
  return {
    sivKl,
    status: 'VALID_POSITIVE',
    diagnosticFlags: [],
  };
}

function classifySnapshotSivStatus(snaps: readonly AnalyticsSnapshotRow[]): SivStatus {
  if (snaps.length === 0) {
    return 'MISSING_SIV_INPUT';
  }
  const totalSiv = round3(snaps.reduce((s, x) => s + x.systemInputVolumeKl, 0));
  if (totalSiv < 0) {
    return 'NEGATIVE_SIV_MEASURED';
  }
  if (totalSiv === 0) {
    const anyInvalid = snaps.some((s) => s.diagnosticFlags.includes('INVALID_SIV'));
    return anyInvalid ? 'INVALID_SIV' : 'ZERO_SIV_MEASURED';
  }
  return 'VALID_POSITIVE';
}

function originForRows(origins: readonly DataOrigin[]): DataOrigin | 'MIXED' | 'NONE' {
  const unique = [...new Set(origins)];
  if (unique.length === 0) {
    return 'NONE';
  }
  return unique.length === 1 ? unique[0] : 'MIXED';
}

function groupByPeriod<T extends { periodStart: string; periodEnd: string }>(
  rows: readonly T[],
): { periodStart: string; periodEnd: string; label: string; rows: T[] }[] {
  const map = new Map<string, { periodStart: string; periodEnd: string; rows: T[] }>();
  for (const row of rows) {
    const key = `${row.periodStart}:${row.periodEnd}`;
    const bucket = map.get(key) ?? { periodStart: row.periodStart, periodEnd: row.periodEnd, rows: [] };
    bucket.rows.push(row);
    map.set(key, bucket);
  }
  const sorted = [...map.values()].sort(
    (a, b) => a.periodStart.localeCompare(b.periodStart) || a.periodEnd.localeCompare(b.periodEnd),
  );
  const monthCounts = new Map<string, number>();
  for (const b of sorted) {
    const month = b.periodStart.slice(0, 7);
    monthCounts.set(month, (monthCounts.get(month) ?? 0) + 1);
  }
  return sorted.map((b) => {
    const month = b.periodStart.slice(0, 7);
    return {
      ...b,
      label: (monthCounts.get(month) ?? 0) > 1 ? b.periodStart : month,
    };
  });
}

export function buildDistributionAnalysis(params: {
  zones: readonly AnalyticsZoneMeta[];
  snapshots: readonly AnalyticsSnapshotRow[];
  provenance: ProvenanceViewDto;
  overlap: OverlapResolutionMetaDto;
}): DistributionAnalysisDto {
  const { zones, snapshots, provenance, overlap } = params;
  const zoneRows: DistributionZoneRowDto[] = zones.map((zone) => {
    const zSnaps = snapshots.filter((s) => s.zoneId === zone.id);
    const coveredDays = countDistinctUtcDays(zSnaps);
    const sivStatus = classifySnapshotSivStatus(zSnaps);
    const sivKl = zSnaps.length > 0 ? round3(zSnaps.reduce((s, x) => s + x.systemInputVolumeKl, 0)) : null;
    const isNegativeOrInvalidSiv =
      sivStatus === 'NEGATIVE_SIV_MEASURED' || sivStatus === 'INVALID_SIV';
    const sivMld =
      sivKl !== null && coveredDays > 0 && !isNegativeOrInvalidSiv
        ? round3(sivKl / 1000 / coveredDays)
        : null;
    const grossDmaSupplyLpcd =
      sivKl !== null &&
      coveredDays > 0 &&
      !isNegativeOrInvalidSiv &&
      zone.estimatedPopulation &&
      zone.estimatedPopulation > 0
        ? round2((sivKl * 1000) / coveredDays / zone.estimatedPopulation)
        : null;
    const targetSupplyAttainmentPct =
      sivMld !== null && zone.targetSupplyMld && zone.targetSupplyMld > 0
        ? round2((sivMld / zone.targetSupplyMld) * 100)
        : null;
    const connectionMeteringCoveragePct =
      zone.meteredConnections !== null &&
      zone.estimatedConnections !== null &&
      zone.estimatedConnections > 0
        ? round2((zone.meteredConnections / zone.estimatedConnections) * 100)
        : null;
    const avgCompleteness =
      zSnaps.length > 0
        ? round2(zSnaps.reduce((s, x) => s + x.dataCompletenessPct, 0) / zSnaps.length)
        : null;

    return {
      zoneId: zone.id,
      zoneCode: zone.code,
      zoneNameEn: zone.nameEn,
      zoneNameTa: zone.nameTa,
      districtId: zone.districtId,
      districtCode: zone.districtCode,
      districtNameEn: zone.districtNameEn,
      districtNameTa: zone.districtNameTa,
      periodStart: zSnaps.length > 0 ? zSnaps[0].periodStart : null,
      periodEnd: zSnaps.length > 0 ? zSnaps[zSnaps.length - 1].periodEnd : null,
      coveredDays,
      sivKl,
      sivMld,
      sivStatus,
      estimatedPopulation: zone.estimatedPopulation,
      grossDmaSupplyLpcd,
      targetSupplyMld: zone.targetSupplyMld,
      targetSupplyAttainmentPct,
      estimatedConnections: zone.estimatedConnections,
      meteredConnections: zone.meteredConnections,
      connectionMeteringCoveragePct,
      dataCompletenessPct: avgCompleteness,
      dataOrigin: originForRows(zSnaps.map((s) => s.dataOrigin)),
    };
  });

  const zoneById = new Map(zones.map((z) => [z.id, z]));
  const trends: DistributionTrendPointDto[] = groupByPeriod(snapshots).map((bucket) => {
    const coveredDays = countDistinctUtcDays([bucket]);
    const sivKl = round3(bucket.rows.reduce((s, x) => s + x.systemInputVolumeKl, 0));
    const sivMld = coveredDays > 0 ? round3(sivKl / 1000 / coveredDays) : null;
    const popSum = [...new Set(bucket.rows.map((r) => r.zoneId))].reduce(
      (s, id) => s + (zoneById.get(id)?.estimatedPopulation ?? 0),
      0,
    );
    const targetSum = [...new Set(bucket.rows.map((r) => r.zoneId))].reduce(
      (s, id) => s + (zoneById.get(id)?.targetSupplyMld ?? 0),
      0,
    );
    return {
      periodStart: bucket.periodStart,
      periodEnd: bucket.periodEnd,
      label: bucket.label,
      coveredDays,
      sivKl,
      sivMld,
      grossDmaSupplyLpcd:
        coveredDays > 0 && popSum > 0 ? round2((sivKl * 1000) / coveredDays / popSum) : null,
      targetSupplyAttainmentPct:
        sivMld !== null && targetSum > 0 ? round2((sivMld / targetSum) * 100) : null,
    };
  });

  const totalCoveredDays = countDistinctUtcDays(snapshots);
  const totalSivKl = round3(snapshots.reduce((s, x) => s + x.systemInputVolumeKl, 0));
  const summarySivPositive = snapshots.length > 0 && totalSivKl >= 0;
  const coveredZoneIds = new Set(snapshots.map((s) => s.zoneId));
  const coveredZones = zones.filter((z) => coveredZoneIds.has(z.id));
  const netDailySupplyMld =
    summarySivPositive && totalCoveredDays > 0
      ? round3(totalSivKl / 1000 / totalCoveredDays)
      : null;
  const totalPop = coveredZones.reduce((s, z) => s + (z.estimatedPopulation ?? 0), 0);
  const totalTarget = round3(coveredZones.reduce((s, z) => s + (z.targetSupplyMld ?? 0), 0));
  const totalMetered = zones.reduce((s, z) => s + (z.meteredConnections ?? 0), 0);
  const totalConns = zones.reduce((s, z) => s + (z.estimatedConnections ?? 0), 0);

  return {
    calculationBasis: 'DERIVED_BALANCE',
    grossSupplyDisclaimer:
      'Per-capita supply (LPCD) reflects gross DMA System Input Volume divided by estimated population — NOT actual household consumption.',
    provenance,
    overlap,
    summary: {
      zoneCount: zones.length,
      coveredDays: totalCoveredDays,
      netDailySupplyMld,
      grossDmaSupplyLpcd:
        netDailySupplyMld !== null && totalPop > 0
          ? round2((totalSivKl * 1000) / totalCoveredDays / totalPop)
          : null,
      targetSupplyMld: totalTarget > 0 ? totalTarget : null,
      targetSupplyAttainmentPct:
        netDailySupplyMld !== null && totalTarget > 0
          ? round2((netDailySupplyMld / totalTarget) * 100)
          : null,
      connectionMeteringCoveragePct:
        totalConns > 0 ? round2((totalMetered / totalConns) * 100) : null,
      avgDataCompletenessPct:
        snapshots.length > 0
          ? round2(snapshots.reduce((s, x) => s + x.dataCompletenessPct, 0) / snapshots.length)
          : null,
    },
    trends,
    zones: zoneRows,
  };
}

export function buildConsumptionIntelligence(params: {
  zones: readonly AnalyticsZoneMeta[];
  snapshots: readonly AnalyticsSnapshotRow[];
  consumptionRecords: readonly AnalyticsConsumptionRow[];
  provenance: ProvenanceViewDto;
  overlap: OverlapResolutionMetaDto;
}): ConsumptionIntelligenceDto {
  const { zones, snapshots, consumptionRecords, provenance, overlap } = params;

  // Align consumption rows strictly to selected non-overlapping snapshot periods AND dataOrigin
  const allowedKeys = new Set(
    snapshots.map((s) => `${s.zoneId}:${s.periodStart}:${s.periodEnd}:${s.dataOrigin}`),
  );
  const alignedConsumption: ConsumptionAnalysisInputSnapshot[] =
    allowedKeys.size > 0
      ? consumptionRecords.filter((c) =>
          allowedKeys.has(`${c.zoneId}:${c.periodStart}:${c.periodEnd}:${c.dataOrigin}`),
        )
      : [...consumptionRecords];

  const zoneRows: ConsumptionZoneRowDto[] = zones.map((zone) => {
    const zRows = alignedConsumption.filter((c) => c.zoneId === zone.id);
    const coveredDays = countDistinctUtcDays(zRows);
    const billedMeteredKl = round3(zRows.reduce((s, r) => s + r.billedMeteredKl, 0));
    const billedUnmeteredKl = round3(zRows.reduce((s, r) => s + r.billedUnmeteredKl, 0));
    const unbilledMeteredKl = round3(zRows.reduce((s, r) => s + r.unbilledMeteredKl, 0));
    const unbilledUnmeteredKl = round3(zRows.reduce((s, r) => s + r.unbilledUnmeteredKl, 0));
    const billingLagAdjustmentKl = round3(zRows.reduce((s, r) => s + r.billingLagAdjustmentKl, 0));

    // Billing-lag adjustment applied STRICTLY ONCE to Billed Authorised Consumption
    const billedAuthorisedKl = round3(billedMeteredKl + billedUnmeteredKl + billingLagAdjustmentKl);
    const unbilledAuthorisedKl = round3(unbilledMeteredKl + unbilledUnmeteredKl);
    const authorisedConsumptionKl = round3(billedAuthorisedKl + unbilledAuthorisedKl);
    const d = coveredDays > 0 ? coveredDays : null;

    return {
      zoneId: zone.id,
      zoneCode: zone.code,
      zoneNameEn: zone.nameEn,
      zoneNameTa: zone.nameTa,
      districtCode: zone.districtCode,
      coveredDays,
      billedMeteredKl,
      billedUnmeteredKl,
      unbilledMeteredKl,
      unbilledUnmeteredKl,
      billingLagAdjustmentKl,
      billedAuthorisedKl,
      unbilledAuthorisedKl,
      authorisedConsumptionKl,
      dailyConsumptionKl: d ? round3(authorisedConsumptionKl / d) : null,
      dailyBilledAuthorisedKl: d ? round3(billedAuthorisedKl / d) : null,
      dailyUnbilledAuthorisedKl: d ? round3(unbilledAuthorisedKl / d) : null,
      dailyBilledMeteredKl: d ? round3(billedMeteredKl / d) : null,
      dailyBilledUnmeteredKl: d ? round3(billedUnmeteredKl / d) : null,
      dailyUnbilledMeteredKl: d ? round3(unbilledMeteredKl / d) : null,
      dailyUnbilledUnmeteredKl: d ? round3(unbilledUnmeteredKl / d) : null,
      dailyBillingLagAdjustmentKl: d ? round3(billingLagAdjustmentKl / d) : null,
      billingLagSharePct:
        billedAuthorisedKl > 0 ? round2((billingLagAdjustmentKl / billedAuthorisedKl) * 100) : null,
      dataOrigin: originForRows(zRows.map((r) => r.dataOrigin)),
    };
  });

  const periodBuckets = groupByPeriod(alignedConsumption);
  let prevDaily: number | null = null;
  const trends: ConsumptionTrendPointDto[] = periodBuckets.map((bucket) => {
    const coveredDays = countDistinctUtcDays([bucket]);
    const bm = bucket.rows.reduce((s, r) => s + r.billedMeteredKl, 0);
    const bu = bucket.rows.reduce((s, r) => s + r.billedUnmeteredKl, 0);
    const um = bucket.rows.reduce((s, r) => s + r.unbilledMeteredKl, 0);
    const uu = bucket.rows.reduce((s, r) => s + r.unbilledUnmeteredKl, 0);
    const lag = round3(bucket.rows.reduce((s, r) => s + r.billingLagAdjustmentKl, 0));
    const billedAuthorisedKl = round3(bm + bu + lag);
    const unbilledAuthorisedKl = round3(um + uu);
    const authorisedConsumptionKl = round3(billedAuthorisedKl + unbilledAuthorisedKl);
    const dailyConsumptionKl = coveredDays > 0 ? round3(authorisedConsumptionKl / coveredDays) : null;
    const periodOverPeriodDeltaPct =
      prevDaily !== null && prevDaily > 0 && dailyConsumptionKl !== null
        ? round2(((dailyConsumptionKl - prevDaily) / prevDaily) * 100)
        : null;
    prevDaily = dailyConsumptionKl;

    return {
      periodStart: bucket.periodStart,
      periodEnd: bucket.periodEnd,
      label: bucket.label,
      coveredDays,
      billedAuthorisedKl,
      unbilledAuthorisedKl,
      authorisedConsumptionKl,
      billingLagAdjustmentKl: lag,
      dailyConsumptionKl,
      billingLagSharePct:
        billedAuthorisedKl > 0 ? round2((lag / billedAuthorisedKl) * 100) : null,
      periodOverPeriodDeltaPct,
    };
  });

  const totalDays = countDistinctUtcDays(alignedConsumption);
  const bmT = round3(alignedConsumption.reduce((s, r) => s + r.billedMeteredKl, 0));
  const buT = round3(alignedConsumption.reduce((s, r) => s + r.billedUnmeteredKl, 0));
  const umT = round3(alignedConsumption.reduce((s, r) => s + r.unbilledMeteredKl, 0));
  const uuT = round3(alignedConsumption.reduce((s, r) => s + r.unbilledUnmeteredKl, 0));
  const lagT = round3(alignedConsumption.reduce((s, r) => s + r.billingLagAdjustmentKl, 0));
  const bacT = round3(bmT + buT + lagT);
  const uacT = round3(umT + uuT);
  const acT = round3(bacT + uacT);
  const d = totalDays > 0 ? totalDays : null;

  return {
    calculationBasis: 'DERIVED_BALANCE',
    billingLagAppliedOnce: true,
    noCustomerCategoryNote:
      'Consumption records aggregate DMA-level IWA categories (billed/unbilled metered/unmetered + billing lag). Customer-category breakdowns are not stored in the current schema.',
    provenance,
    overlap,
    summary: {
      coveredDays: totalDays,
      billedAuthorisedKl: bacT,
      unbilledAuthorisedKl: uacT,
      authorisedConsumptionKl: acT,
      billingLagAdjustmentKl: lagT,
      dailyConsumptionKl: d ? round3(acT / d) : null,
      dailyBilledAuthorisedKl: d ? round3(bacT / d) : null,
      dailyUnbilledAuthorisedKl: d ? round3(uacT / d) : null,
      dailyBilledMeteredKl: d ? round3(bmT / d) : null,
      dailyBilledUnmeteredKl: d ? round3(buT / d) : null,
      dailyUnbilledMeteredKl: d ? round3(umT / d) : null,
      dailyUnbilledUnmeteredKl: d ? round3(uuT / d) : null,
      dailyBillingLagAdjustmentKl: d ? round3(lagT / d) : null,
      billingLagSharePct: bacT > 0 ? round2((lagT / bacT) * 100) : null,
    },
    trends,
    zones: zoneRows,
  };
}

export function buildNrwIntelligence(params: {
  zones: readonly AnalyticsZoneMeta[];
  snapshots: readonly AnalyticsSnapshotRow[];
  provenance: ProvenanceViewDto;
  overlap: OverlapResolutionMetaDto;
}): NrwIntelligenceDto {
  const { zones, snapshots, provenance, overlap } = params;

  const zoneRows: NrwZoneRowDto[] = zones.map((zone) => {
    const zSnaps = snapshots.filter((s) => s.zoneId === zone.id);
    const coveredDays = countDistinctUtcDays(zSnaps);
    const sivStatus = classifySnapshotSivStatus(zSnaps);
    const sivKl = zSnaps.length > 0 ? round3(zSnaps.reduce((s, x) => s + x.systemInputVolumeKl, 0)) : null;
    const ac = round3(zSnaps.reduce((s, x) => s + x.authorisedConsumptionKl, 0));
    const nrwKl = round3(zSnaps.reduce((s, x) => s + x.nrwKl, 0));
    const ufwKl = round3(zSnaps.reduce((s, x) => s + x.ufwKl, 0));
    const apparentKl = round3(zSnaps.reduce((s, x) => s + x.apparentLossesEstKl, 0));
    const residualKl = round3(zSnaps.reduce((s, x) => s + x.estimatedResidualRealLossKl, 0));
    const uncKl = round3(Math.sqrt(zSnaps.reduce((s, x) => s + x.uncertaintyMarginKl ** 2, 0)));
    const avgComp =
      zSnaps.length > 0
        ? round2(zSnaps.reduce((s, x) => s + x.dataCompletenessPct, 0) / zSnaps.length)
        : null;
    const avgConf =
      zSnaps.length > 0
        ? round2(zSnaps.reduce((s, x) => s + x.confidenceScore, 0) / zSnaps.length)
        : 0;
    const hasOverAccountedAnomaly = residualKl < 0 || zSnaps.some((s) => s.estimatedResidualRealLossKl < 0);
    const classified =
      zSnaps.length === 0 || sivKl === null
        ? { confidenceScore: 0, confidenceBand: 'INSUFFICIENT_DATA' as const }
        : classifyConfidenceBand({
            sivKl,
            dataCompletenessPct: avgComp ?? 0,
            confidenceScore: avgConf,
            hasOverAccountedAnomaly,
          });
    const hypotheses = [...new Set(zSnaps.map((s) => s.dominantHypothesis))];

    return {
      zoneId: zone.id,
      zoneCode: zone.code,
      zoneNameEn: zone.nameEn,
      zoneNameTa: zone.nameTa,
      districtCode: zone.districtCode,
      coveredDays,
      sivKl,
      sivStatus,
      authorisedConsumptionKl: ac,
      nrwKl,
      nrwPct: sivKl !== null && sivKl > 0 ? round2((nrwKl / sivKl) * 100) : null,
      ufwKl,
      ufwPct: sivKl !== null && sivKl > 0 ? round2((ufwKl / sivKl) * 100) : null,
      apparentLossesEstKl: apparentKl,
      estimatedResidualRealLossKl: residualKl,
      estimatedResidualRealLossPct: sivKl !== null && sivKl > 0 ? round2((residualKl / sivKl) * 100) : null,
      uncertaintyMarginKl: uncKl,
      dataCompletenessPct: avgComp,
      confidenceScore: classified.confidenceScore,
      confidenceBand: classified.confidenceBand,
      dominantHypothesis: hypotheses.length === 1 ? hypotheses[0] : 'MIXED',
      hasOverAccountedAnomaly,
      diagnosticFlags: [...new Set(zSnaps.flatMap((s) => s.diagnosticFlags))],
      dataOrigin: originForRows(zSnaps.map((s) => s.dataOrigin)),
    };
  });

  const trends: NrwTrendPointDto[] = groupByPeriod(snapshots).map((b) => {
    const sivKl = round3(b.rows.reduce((s, x) => s + x.systemInputVolumeKl, 0));
    const nrwKl = round3(b.rows.reduce((s, x) => s + x.nrwKl, 0));
    return {
      periodStart: b.periodStart,
      periodEnd: b.periodEnd,
      label: b.label,
      sivKl,
      authorisedConsumptionKl: round3(b.rows.reduce((s, x) => s + x.authorisedConsumptionKl, 0)),
      nrwKl,
      nrwPct: sivKl > 0 ? round2((nrwKl / sivKl) * 100) : null,
      ufwKl: round3(b.rows.reduce((s, x) => s + x.ufwKl, 0)),
      apparentLossesEstKl: round3(b.rows.reduce((s, x) => s + x.apparentLossesEstKl, 0)),
      estimatedResidualRealLossKl: round3(
        b.rows.reduce((s, x) => s + x.estimatedResidualRealLossKl, 0),
      ),
    };
  });

  const totalSivInflow = round3(snapshots.reduce((s, x) => s + x.sivInflowKl, 0));
  const totalSivExport = round3(snapshots.reduce((s, x) => s + x.sivExportKl, 0));
  const totalSiv = snapshots.length > 0 ? round3(snapshots.reduce((s, x) => s + x.systemInputVolumeKl, 0)) : null;
  const totalAc = round3(snapshots.reduce((s, x) => s + x.authorisedConsumptionKl, 0));
  const totalNrw = round3(snapshots.reduce((s, x) => s + x.nrwKl, 0));
  const totalUfw = round3(snapshots.reduce((s, x) => s + x.ufwKl, 0));
  const totalApp = round3(snapshots.reduce((s, x) => s + x.apparentLossesEstKl, 0));
  const totalRes = round3(snapshots.reduce((s, x) => s + x.estimatedResidualRealLossKl, 0));
  const totalUnc = round3(Math.sqrt(snapshots.reduce((s, x) => s + x.uncertaintyMarginKl ** 2, 0)));
  const hasOverAccounted = totalRes < 0 || snapshots.some((s) => s.estimatedResidualRealLossKl < 0);
  const avgComp =
    snapshots.length > 0
      ? round2(snapshots.reduce((s, x) => s + x.dataCompletenessPct, 0) / snapshots.length)
      : 0;
  const avgConf =
    snapshots.length > 0
      ? round2(snapshots.reduce((s, x) => s + x.confidenceScore, 0) / snapshots.length)
      : 0;
  const classified =
    snapshots.length === 0 || totalSiv === null
      ? { confidenceScore: 0, confidenceBand: 'INSUFFICIENT_DATA' as const }
      : classifyConfidenceBand({
          sivKl: totalSiv,
          dataCompletenessPct: avgComp,
          confidenceScore: avgConf,
          hasOverAccountedAnomaly: hasOverAccounted,
        });

  return {
    calculationBasis: 'DERIVED_BALANCE',
    isMeasuredLeakage: false,
    residualDisclaimer:
      'Estimated residual real losses equal UFW minus estimated apparent losses. They are NOT directly measured physical leakage; negative residuals signal over-accounted consumption or meter discrepancies.',
    provenance,
    overlap,
    summary: {
      sivKl: totalSiv,
      sivInflowKl: totalSivInflow,
      sivExportKl: totalSivExport,
      authorisedConsumptionKl: totalAc,
      nrwKl: totalNrw,
      nrwPct: totalSiv !== null && totalSiv > 0 ? round2((totalNrw / totalSiv) * 100) : null,
      ufwKl: totalUfw,
      ufwPct: totalSiv !== null && totalSiv > 0 ? round2((totalUfw / totalSiv) * 100) : null,
      apparentLossesEstKl: totalApp,
      estimatedResidualRealLossKl: totalRes,
      estimatedResidualRealLossPct:
        totalSiv !== null && totalSiv > 0 ? round2((totalRes / totalSiv) * 100) : null,
      uncertaintyMarginKl: totalUnc,
      confidenceScore: classified.confidenceScore,
      confidenceBand: classified.confidenceBand,
      hasOverAccountedAnomaly: hasOverAccounted,
    },
    trends,
    zones: zoneRows,
  };
}

export function buildSupplyDemandIntelligence(params: {
  zones: readonly AnalyticsZoneMeta[];
  snapshots: readonly AnalyticsSnapshotRow[];
  provenance: ProvenanceViewDto;
  overlap: OverlapResolutionMetaDto;
}): SupplyDemandDto {
  const { zones, snapshots, provenance, overlap } = params;

  const zoneRows: SupplyDemandZoneRowDto[] = zones.map((zone) => {
    const zSnaps = snapshots.filter((s) => s.zoneId === zone.id);
    const coveredDays = countDistinctUtcDays(zSnaps);
    const sivKl = zSnaps.length > 0 ? zSnaps.reduce((s, x) => s + x.systemInputVolumeKl, 0) : null;
    const acKl = zSnaps.length > 0 ? zSnaps.reduce((s, x) => s + x.authorisedConsumptionKl, 0) : null;
    const sivMld = sivKl !== null && coveredDays > 0 ? round3(sivKl / 1000 / coveredDays) : null;
    const dailyConsumptionMld =
      acKl !== null && coveredDays > 0 ? round3(acKl / 1000 / coveredDays) : null;
    const recordedSupplyDemandRatioPct =
      sivMld !== null && dailyConsumptionMld !== null && dailyConsumptionMld > 0
        ? round2((sivMld / dailyConsumptionMld) * 100)
        : null;
    const supplyVarianceVsTargetMld =
      sivMld !== null && zone.targetSupplyMld !== null
        ? round3(sivMld - zone.targetSupplyMld)
        : null;
    const supplyVarianceVsTargetPct =
      supplyVarianceVsTargetMld !== null && zone.targetSupplyMld && zone.targetSupplyMld > 0
        ? round2((supplyVarianceVsTargetMld / zone.targetSupplyMld) * 100)
        : null;

    let imbalanceSignal: SupplyDemandZoneRowDto['imbalanceSignal'] = 'INSUFFICIENT_DATA';
    if (sivMld !== null && dailyConsumptionMld !== null) {
      if (dailyConsumptionMld > sivMld) {
        imbalanceSignal = 'OVER_ACCOUNTED';
      } else if (recordedSupplyDemandRatioPct !== null && recordedSupplyDemandRatioPct >= 135) {
        imbalanceSignal = 'SUPPLY_SURPLUS_GAP';
      } else if (supplyVarianceVsTargetPct !== null && supplyVarianceVsTargetPct < -10) {
        imbalanceSignal = 'BELOW_TARGET';
      } else {
        imbalanceSignal = 'BALANCED';
      }
    }

    return {
      zoneId: zone.id,
      zoneCode: zone.code,
      zoneNameEn: zone.nameEn,
      zoneNameTa: zone.nameTa,
      districtCode: zone.districtCode,
      coveredDays,
      sivMld,
      dailyConsumptionMld,
      targetSupplyMld: zone.targetSupplyMld,
      recordedSupplyDemandRatioPct,
      supplyVarianceVsTargetMld,
      supplyVarianceVsTargetPct,
      imbalanceSignal,
    };
  });

  const zoneById = new Map(zones.map((z) => [z.id, z]));
  const trends: SupplyDemandTrendPointDto[] = groupByPeriod(snapshots).map((b) => {
    const coveredDays = countDistinctUtcDays([b]);
    const sivKl = b.rows.reduce((s, x) => s + x.systemInputVolumeKl, 0);
    const acKl = b.rows.reduce((s, x) => s + x.authorisedConsumptionKl, 0);
    const sivMld = coveredDays > 0 ? round3(sivKl / 1000 / coveredDays) : null;
    const dailyConsumptionMld = coveredDays > 0 ? round3(acKl / 1000 / coveredDays) : null;
    const targetSum = round3(
      [...new Set(b.rows.map((r) => r.zoneId))].reduce(
        (s, id) => s + (zoneById.get(id)?.targetSupplyMld ?? 0),
        0,
      ),
    );
    return {
      periodStart: b.periodStart,
      periodEnd: b.periodEnd,
      label: b.label,
      sivMld,
      dailyConsumptionMld,
      targetSupplyMld: targetSum > 0 ? targetSum : null,
      recordedSupplyDemandRatioPct:
        sivMld !== null && dailyConsumptionMld !== null && dailyConsumptionMld > 0
          ? round2((sivMld / dailyConsumptionMld) * 100)
          : null,
      supplyVarianceVsTargetPct:
        sivMld !== null && targetSum > 0 ? round2(((sivMld - targetSum) / targetSum) * 100) : null,
    };
  });

  const totalDays = countDistinctUtcDays(snapshots);
  const totalSivKl = snapshots.reduce((s, x) => s + x.systemInputVolumeKl, 0);
  const totalAcKl = snapshots.reduce((s, x) => s + x.authorisedConsumptionKl, 0);
  const sivMld = snapshots.length > 0 && totalDays > 0 ? round3(totalSivKl / 1000 / totalDays) : null;
  const dailyConsumptionMld =
    snapshots.length > 0 && totalDays > 0 ? round3(totalAcKl / 1000 / totalDays) : null;
  const coveredSdZoneIds = new Set(snapshots.map((s) => s.zoneId));
  const targetSupplyMld = round3(
    zones
      .filter((z) => coveredSdZoneIds.has(z.id))
      .reduce((s, z) => s + (z.targetSupplyMld ?? 0), 0),
  );
  const varianceMld =
    sivMld !== null && targetSupplyMld > 0 ? round3(sivMld - targetSupplyMld) : null;

  return {
    calculationBasis: 'DERIVED_BALANCE',
    targetVsDemandDisclaimer:
      'Configured zone target supply (MLD) is an operational benchmark, NOT measured consumer demand. Recorded supply-demand ratio compares System Input Volume against recorded authorised consumption.',
    forecastAvailable: false,
    forecastNote:
      'Short-horizon forecasting is intentionally withheld until at least 12 consecutive verified operational monthly periods exist.',
    provenance,
    overlap,
    summary: {
      sivMld,
      dailyConsumptionMld,
      targetSupplyMld: targetSupplyMld > 0 ? targetSupplyMld : null,
      recordedSupplyDemandRatioPct:
        sivMld !== null && dailyConsumptionMld !== null && dailyConsumptionMld > 0
          ? round2((sivMld / dailyConsumptionMld) * 100)
          : null,
      supplyVarianceVsTargetMld: varianceMld,
      supplyVarianceVsTargetPct:
        varianceMld !== null && targetSupplyMld > 0
          ? round2((varianceMld / targetSupplyMld) * 100)
          : null,
    },
    trends,
    zones: zoneRows,
  };
}
