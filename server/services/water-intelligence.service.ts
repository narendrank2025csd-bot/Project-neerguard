import {
  ANOMALY_ENGINE_VERSION,
  deduplicateAnomalySignals,
  evaluateBalanceAnomalyRules,
  evaluateFlowAnomalyRules,
  evaluatePressureDropRule,
  type ContextWarning,
} from '../../shared/anomaly-detection.ts';
import type { DataOrigin, SeverityLevel } from '../../shared/enums.ts';
import type { AccessScope } from '../../shared/permissions.ts';
import { evaluateTelemetryCompleteness } from '../../shared/telemetry-quality.ts';
import { WATER_BALANCE_VERSION } from '../../shared/water-balance.ts';
import {
  buildConsumptionIntelligence,
  buildDistributionAnalysis,
  buildNrwIntelligence,
  buildSupplyDemandIntelligence,
  selectCanonicalNonOverlappingSnapshots,
} from '../../shared/water-intelligence-analytics.ts';
import {
  deriveProvenanceView,
  type AnomalyIntelligenceDto,
  type AnomalyQuery,
  type ConsumptionIntelligenceDto,
  type DataQualityDto,
  type DetectedAnomalySignalDto,
  type DistributionAnalysisDto,
  type NrwIntelligenceDto,
  type RecomputeWaterBalanceInput,
  type RecomputeWaterBalanceResponseDto,
  type SupplyDemandDto,
  type WaterIntelligenceOverviewDto,
  type WaterIntelligenceQuery,
} from '../../shared/water-intelligence.ts';
import type {
  WaterIntelligenceDataset,
  WaterIntelligenceStore,
} from '../db/repositories/water-intelligence.repository.ts';
import { AppError } from '../middleware/error-handler.ts';

function resolveQualityWindow(dataset: WaterIntelligenceDataset, query: WaterIntelligenceQuery): {
  startUtc: Date;
  endUtc: Date;
} {
  if (query.startDate && query.endDate) {
    return {
      startUtc: new Date(`${query.startDate}T00:00:00.000Z`),
      endUtc: new Date(Date.parse(`${query.endDate}T00:00:00.000Z`) + 86_400_000),
    };
  }
  if (dataset.snapshots.length > 0) {
    const minStart = dataset.snapshots.map((s) => s.periodStart).sort()[0];
    const maxEnd = dataset.snapshots.map((s) => s.periodEnd).sort().at(-1)!;
    return {
      startUtc: new Date(`${minStart}T00:00:00.000Z`),
      endUtc: new Date(Date.parse(`${maxEnd}T00:00:00.000Z`) + 86_400_000),
    };
  }
  if (dataset.readings.length > 0) {
    const minMs = Math.min(...dataset.readings.map((r) => r.recordedAt.getTime()));
    const maxMs = Math.max(...dataset.readings.map((r) => r.recordedAt.getTime()));
    return {
      startUtc: new Date(Math.floor(minMs / 86_400_000) * 86_400_000),
      endUtc: new Date((Math.floor(maxMs / 86_400_000) + 1) * 86_400_000),
    };
  }
  const today = new Date().toISOString().slice(0, 10);
  const start = new Date(`${today}T00:00:00.000Z`);
  return { startUtc: start, endUtc: new Date(start.getTime() + 86_400_000) };
}

function buildAnomalyIntelligence(
  dataset: WaterIntelligenceDataset,
  canonicalSnapshots: WaterIntelligenceDataset['snapshots'],
  query: Partial<AnomalyQuery>,
): AnomalyIntelligenceDto {
  const evaluated: DetectedAnomalySignalDto[] = [];
  const contextWarnings: ContextWarning[] = [];

  const readingsByMeter = new Map<string, WaterIntelligenceDataset['readings']>();
  for (const r of dataset.readings) {
    const list = readingsByMeter.get(r.meterId) ?? [];
    list.push(r);
    readingsByMeter.set(r.meterId, list);
  }

  // Evaluate meter-level flow & pressure rules per zone
  const flowDecreaseWindowsByZone = new Map<string, { startMs: number; endMs: number }[]>();
  const schedulesByMeter = new Map<string, WaterIntelligenceDataset['schedules']>();
  for (const s of dataset.schedules) {
    const list = schedulesByMeter.get(s.meterId) ?? [];
    list.push(s);
    schedulesByMeter.set(s.meterId, list);
  }

  for (const meter of dataset.meters) {
    const series = (readingsByMeter.get(meter.id) ?? []).sort(
      (a, b) => a.recordedAt.getTime() - b.recordedAt.getTime(),
    );
    if (series.length < 9) {
      continue;
    }
    const splitIdx = Math.max(7, Math.floor(series.length * 0.7));
    const baselineSlice = series.slice(0, splitIdx);
    const observationSlice = series.slice(splitIdx);
    const origin = (observationSlice[0]?.dataOrigin ?? baselineSlice[0]?.dataOrigin ?? 'SYNTHETIC_DEMO') as DataOrigin;

    if (meter.meterType !== 'PRESSURE_SENSOR') {
      const flowRes = evaluateFlowAnomalyRules({
        zoneId: meter.zoneId,
        zoneCode: meter.zoneCode,
        meterId: meter.id,
        meterCode: meter.meterCode,
        meterStatus: meter.status,
        schedules: schedulesByMeter.get(meter.id) ?? [],
        baselinePoints: baselineSlice.map((p) => ({
          recordedAt: p.recordedAt,
          flowRateLps: p.flowRateLps,
          volumeKl: p.volumeKl,
          readingWindowMinutes: p.readingWindowMinutes,
          qualityFlag: p.qualityFlag,
        })),
        observationPoints: observationSlice.map((p) => ({
          recordedAt: p.recordedAt,
          flowRateLps: p.flowRateLps,
          volumeKl: p.volumeKl,
          readingWindowMinutes: p.readingWindowMinutes,
          qualityFlag: p.qualityFlag,
        })),
        dataOrigin: origin,
      });
      evaluated.push(...flowRes.signals);
      contextWarnings.push(...flowRes.warnings);
      if (flowRes.flowDecreaseWindows.length > 0) {
        const list = flowDecreaseWindowsByZone.get(meter.zoneId) ?? [];
        list.push(...flowRes.flowDecreaseWindows);
        flowDecreaseWindowsByZone.set(meter.zoneId, list);
      }
    }
  }

  for (const meter of dataset.meters) {
    if (meter.meterType !== 'PRESSURE_SENSOR') {
      continue;
    }
    const series = (readingsByMeter.get(meter.id) ?? []).sort(
      (a, b) => a.recordedAt.getTime() - b.recordedAt.getTime(),
    );
    if (
      series.length < 9 &&
      meter.status !== 'FAULTY' &&
      meter.status !== 'DECOMMISSIONED'
    ) {
      continue;
    }
    const splitIdx = Math.max(7, Math.floor(series.length * 0.7));
    const baselineSlice = series.slice(0, splitIdx);
    const observationSlice = series.slice(splitIdx);
    const origin = (observationSlice[0]?.dataOrigin ?? baselineSlice[0]?.dataOrigin ?? 'SYNTHETIC_DEMO') as DataOrigin;

    const presRes = evaluatePressureDropRule({
      zoneId: meter.zoneId,
      zoneCode: meter.zoneCode,
      meterId: meter.id,
      meterCode: meter.meterCode,
      sensorStatus: meter.status,
      schedules: schedulesByMeter.get(meter.id) ?? [],
      baselinePoints: baselineSlice.map((p) => ({
        recordedAt: p.recordedAt,
        pressureBar: p.pressureBar,
        readingWindowMinutes: p.readingWindowMinutes,
        qualityFlag: p.qualityFlag,
      })),
      observationPoints: observationSlice.map((p) => ({
        recordedAt: p.recordedAt,
        pressureBar: p.pressureBar,
        readingWindowMinutes: p.readingWindowMinutes,
        qualityFlag: p.qualityFlag,
      })),
      dataOrigin: origin,
      flowDecreaseActiveWindows: flowDecreaseWindowsByZone.get(meter.zoneId) ?? [],
    });
    evaluated.push(...presRes.signals);
    contextWarnings.push(...presRes.warnings);
  }

  // Evaluate balance-level MASS_BALANCE_GAP and CONSUMPTION_DEVIATION rules
  const zoneCodeById = new Map(dataset.zones.map((z) => [z.id, z.code]));
  const snapsByZone = new Map<string, typeof canonicalSnapshots>();
  for (const snap of canonicalSnapshots) {
    const list = snapsByZone.get(snap.zoneId) ?? [];
    list.push(snap);
    snapsByZone.set(snap.zoneId, list);
  }
  for (const [zoneId, zSnaps] of snapsByZone.entries()) {
    const sorted = [...zSnaps].sort((a, b) => a.periodStart.localeCompare(b.periodStart));
    sorted.forEach((snap, idx) => {
      const priorPeriods = sorted.slice(0, idx).map((p) => ({
        periodStart: p.periodStart,
        periodEnd: p.periodEnd,
        authorisedConsumptionKl: p.authorisedConsumptionKl,
        uncertaintyMarginKl: p.uncertaintyMarginKl,
        dataCompletenessPct: p.dataCompletenessPct,
        dataOrigin: p.dataOrigin,
      }));
      evaluated.push(
        ...evaluateBalanceAnomalyRules({
          zoneId,
          zoneCode: zoneCodeById.get(zoneId) ?? '',
          periodStart: snap.periodStart,
          periodEnd: snap.periodEnd,
          ufwKl: snap.ufwKl,
          estimatedResidualRealLossKl: snap.estimatedResidualRealLossKl,
          uncertaintyMarginKl: snap.uncertaintyMarginKl,
          authorisedConsumptionKl: snap.authorisedConsumptionKl,
          historicalPeriods: priorPeriods,
          dataCompletenessPct: snap.dataCompletenessPct,
          dataOrigin: snap.dataOrigin,
        }),
      );
    });
  }

  let deduped = deduplicateAnomalySignals(evaluated);
  let persisted = dataset.persistedAnomalies.map((a) => ({
    ...a,
    isConfirmedLeak: a.status === 'CONFIRMED_LEAK',
    detectedAt: a.detectedAt.toISOString(),
    windowStart: a.windowStart.toISOString(),
    windowEnd: a.windowEnd.toISOString(),
  }));

  if (query.severity) {
    deduped = deduped.filter((s) => s.severity === query.severity);
    persisted = persisted.filter((p) => p.severity === query.severity);
  }
  if (query.status) {
    deduped = deduped.filter((s) => s.status === query.status);
    persisted = persisted.filter((p) => p.status === query.status);
  }
  if (query.anomalyType) {
    deduped = deduped.filter(
      (s) => s.persistedAnomalyType === query.anomalyType || s.ruleType === query.anomalyType,
    );
    persisted = persisted.filter((p) => p.anomalyType === query.anomalyType);
  }

  const byRule: Record<string, number> = {};
  const bySeverity: Record<SeverityLevel, number> = {
    LOW: 0,
    MEDIUM: 0,
    HIGH: 0,
    CRITICAL: 0,
  };
  for (const s of deduped) {
    byRule[s.ruleType] = (byRule[s.ruleType] ?? 0) + 1;
    bySeverity[s.severity] += 1;
  }

  const allOrigins: DataOrigin[] = [
    ...persisted.map((p) => p.dataOrigin),
    ...deduped.map((d) => d.dataOrigin),
  ];

  return {
    provenance: deriveProvenanceView({
      origins: allOrigins,
      calculationBasis: 'MODEL_ESTIMATE',
    }),
    ruleEngineVersion: ANOMALY_ENGINE_VERSION,
    suspectedOnlyPolicyNote:
      'Automated anomaly rules always emit suspected signals (isConfirmedLeak = false). Field inspection verification is required before confirming any physical leak.',
    persistedEvents: persisted,
    evaluatedSignals: deduped,
    contextWarnings,
    summary: {
      persistedTotal: persisted.length,
      evaluatedTotal: deduped.length,
      confirmedLeakCount: persisted.filter((p) => p.isConfirmedLeak).length,
      byRule,
      bySeverity,
    },
  };
}

function buildQuality(
  dataset: WaterIntelligenceDataset,
  query: WaterIntelligenceQuery,
): DataQualityDto {
  const { startUtc, endUtc } = resolveQualityWindow(dataset, query);
  const zoneCodeById = new Map(dataset.zones.map((z) => [z.id, z.code]));
  const result = evaluateTelemetryCompleteness({
    periodStartUtc: startUtc,
    periodEndUtc: endUtc,
    meters: dataset.meters,
    readings: dataset.readings,
    schedules: dataset.schedules,
    billingPeriods: dataset.consumptionRecords.map((c) => ({
      zoneId: c.zoneId,
      zoneCode: zoneCodeById.get(c.zoneId) ?? '',
      periodStart: c.periodStart,
      periodEnd: c.periodEnd,
      dataOrigin: c.dataOrigin,
    })),
  });

  return {
    provenance: deriveProvenanceView({
      origins: dataset.readings.map((r) => r.dataOrigin),
      calculationBasis: 'MEASURED',
      qualityFlags: dataset.readings.map((r) => r.qualityFlag),
    }),
    ...result,
  };
}

export class WaterIntelligenceService {
  private readonly store: WaterIntelligenceStore;

  constructor(store: WaterIntelligenceStore) {
    this.store = store;
  }

  private async load(scope: AccessScope, query: WaterIntelligenceQuery) {
    const calculationVersion = query.calculationVersion ?? WATER_BALANCE_VERSION;
    const dataset = await this.store.loadDataset(scope, {
      startDate: query.startDate,
      endDate: query.endDate,
      districtId: query.districtId,
      zoneId: query.zoneId,
      dataOrigin: query.dataOrigin,
      calculationVersion,
    });
    const resolved = selectCanonicalNonOverlappingSnapshots(dataset.snapshots, calculationVersion);
    const derivedProvenance = deriveProvenanceView({
      origins: resolved.selected.map((s) => s.dataOrigin),
      calculationBasis: 'DERIVED_BALANCE',
    });
    return { dataset, resolved, derivedProvenance, calculationVersion };
  }

  async getOverview(
    scope: AccessScope,
    query: WaterIntelligenceQuery,
  ): Promise<WaterIntelligenceOverviewDto> {
    const { dataset, resolved, derivedProvenance, calculationVersion } = await this.load(scope, query);
    return {
      filters: {
        startDate: query.startDate ?? null,
        endDate: query.endDate ?? null,
        districtId: query.districtId ?? null,
        zoneId: query.zoneId ?? null,
        dataOrigin: query.dataOrigin ?? null,
        calculationVersion,
      },
      availableZones: dataset.zones.map((z) => ({
        id: z.id,
        code: z.code,
        nameEn: z.nameEn,
        nameTa: z.nameTa,
        districtId: z.districtId,
        districtCode: z.districtCode,
        districtNameEn: z.districtNameEn,
        districtNameTa: z.districtNameTa,
      })),
      distribution: buildDistributionAnalysis({
        zones: dataset.zones,
        snapshots: resolved.selected,
        provenance: derivedProvenance,
        overlap: resolved.meta,
      }),
      consumption: buildConsumptionIntelligence({
        zones: dataset.zones,
        snapshots: resolved.selected,
        consumptionRecords: dataset.consumptionRecords,
        provenance: derivedProvenance,
        overlap: resolved.meta,
      }),
      nrw: buildNrwIntelligence({
        zones: dataset.zones,
        snapshots: resolved.selected,
        provenance: derivedProvenance,
        overlap: resolved.meta,
      }),
      supplyDemand: buildSupplyDemandIntelligence({
        zones: dataset.zones,
        snapshots: resolved.selected,
        provenance: derivedProvenance,
        overlap: resolved.meta,
      }),
      anomalies: buildAnomalyIntelligence(dataset, resolved.selected, {}),
      dataQuality: buildQuality(dataset, query),
    };
  }

  async getDistribution(
    scope: AccessScope,
    query: WaterIntelligenceQuery,
  ): Promise<DistributionAnalysisDto> {
    const { dataset, resolved, derivedProvenance } = await this.load(scope, query);
    return buildDistributionAnalysis({
      zones: dataset.zones,
      snapshots: resolved.selected,
      provenance: derivedProvenance,
      overlap: resolved.meta,
    });
  }

  async getConsumption(
    scope: AccessScope,
    query: WaterIntelligenceQuery,
  ): Promise<ConsumptionIntelligenceDto> {
    const { dataset, resolved, derivedProvenance } = await this.load(scope, query);
    return buildConsumptionIntelligence({
      zones: dataset.zones,
      snapshots: resolved.selected,
      consumptionRecords: dataset.consumptionRecords,
      provenance: derivedProvenance,
      overlap: resolved.meta,
    });
  }

  async getNrw(scope: AccessScope, query: WaterIntelligenceQuery): Promise<NrwIntelligenceDto> {
    const { dataset, resolved, derivedProvenance } = await this.load(scope, query);
    return buildNrwIntelligence({
      zones: dataset.zones,
      snapshots: resolved.selected,
      provenance: derivedProvenance,
      overlap: resolved.meta,
    });
  }

  async getSupplyDemand(
    scope: AccessScope,
    query: WaterIntelligenceQuery,
  ): Promise<SupplyDemandDto> {
    const { dataset, resolved, derivedProvenance } = await this.load(scope, query);
    return buildSupplyDemandIntelligence({
      zones: dataset.zones,
      snapshots: resolved.selected,
      provenance: derivedProvenance,
      overlap: resolved.meta,
    });
  }

  async getAnomalies(
    scope: AccessScope,
    query: AnomalyQuery,
  ): Promise<AnomalyIntelligenceDto> {
    const { dataset, resolved } = await this.load(scope, query);
    return buildAnomalyIntelligence(dataset, resolved.selected, query);
  }

  async getDataQuality(
    scope: AccessScope,
    query: WaterIntelligenceQuery,
  ): Promise<DataQualityDto> {
    const { dataset } = await this.load(scope, query);
    return buildQuality(dataset, query);
  }

  async recompute(params: {
    scope: AccessScope;
    actorUserId: string;
    actorRoleSnapshot: string;
    requestId: string | null;
    ipAddress: string | null;
    input: RecomputeWaterBalanceInput;
  }): Promise<RecomputeWaterBalanceResponseDto> {
    const outcomes = await this.store.recomputeBalances(params);
    return {
      calculationVersion: WATER_BALANCE_VERSION,
      outcomes,
    };
  }
}

export function createUnconfiguredWaterIntelligenceStore(): WaterIntelligenceStore {
  const unavailable = () =>
    new AppError(
      503,
      'DATABASE_NOT_CONFIGURED',
      'PostgreSQL is not configured in this environment. Water Intelligence analytics require a live database connection.',
    );

  return {
    async loadDataset() {
      throw unavailable();
    },
    async recomputeBalances() {
      throw unavailable();
    },
  };
}
