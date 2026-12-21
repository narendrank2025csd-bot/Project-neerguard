import { and, asc, desc, eq, gte, inArray, lte, or, sql, type SQL } from 'drizzle-orm';
import type {
  AnomalyStatus,
  AnomalyType,
  CalculationBasis,
  DataOrigin,
  LossCauseCategory,
  QualityFlag,
  SeverityLevel,
} from '../../../shared/enums.ts';
import { canAccessDistrict, canAccessZone, type AccessScope } from '../../../shared/permissions.ts';
import {
  evaluateTelemetryCompleteness,
  resolveMeterSlots,
  type MeterStatus,
  type MeterWindowScheduleInput,
  type QualityMeterInput,
  type QualityReadingInput,
} from '../../../shared/telemetry-quality.ts';
import { WATER_BALANCE_VERSION, calculateWaterBalance, round3 } from '../../../shared/water-balance.ts';
import type {
  AnalyticsConsumptionRow,
  AnalyticsSnapshotRow,
  AnalyticsZoneMeta,
} from '../../../shared/water-intelligence-analytics.ts';
import { classifySivState } from '../../../shared/water-intelligence-analytics.ts';
import type {
  RecomputeWaterBalanceInput,
  RecomputeZoneOutcomeDto,
} from '../../../shared/water-intelligence.ts';
import { AppError } from '../../middleware/error-handler.ts';
import { wrapDatabaseError } from '../errors.ts';
import { distributionZones, flowMeters, meterWindowSchedules } from '../schema/infrastructure.ts';
import { districts } from '../schema/jurisdiction.ts';
import { anomalyEvents } from '../schema/leakage.ts';
import { telemetryReadings } from '../schema/telemetry.ts';
import { consumptionRecords, waterBalanceSnapshots } from '../schema/water-balance.ts';
import {
  acquireDomainAdvisoryLock,
  appendAuditLog,
  type DbOrTx,
} from './audit.repository.ts';

export interface WaterIntelligenceDataset {
  zones: AnalyticsZoneMeta[];
  snapshots: AnalyticsSnapshotRow[];
  consumptionRecords: AnalyticsConsumptionRow[];
  meters: QualityMeterInput[];
  schedules: MeterWindowScheduleInput[];
  readings: QualityReadingInput[];
  persistedAnomalies: Array<{
    id: string;
    zoneId: string;
    zoneCode: string;
    meterId: string | null;
    meterCode: string | null;
    anomalyType: AnomalyType;
    severity: SeverityLevel;
    status: AnomalyStatus;
    detectedAt: Date;
    windowStart: Date;
    windowEnd: Date;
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
  }>;
}

export interface WaterIntelligenceRawFilter {
  startDate?: string;
  endDate?: string;
  districtId?: string;
  zoneId?: string;
  dataOrigin?: DataOrigin;
  calculationVersion: string;
}

export interface WaterIntelligenceStore {
  loadDataset(scope: AccessScope, filter: WaterIntelligenceRawFilter): Promise<WaterIntelligenceDataset>;
  recomputeBalances(params: {
    scope: AccessScope;
    actorUserId: string;
    actorRoleSnapshot: string;
    requestId: string | null;
    ipAddress: string | null;
    input: RecomputeWaterBalanceInput;
  }): Promise<RecomputeZoneOutcomeDto[]>;
}

function parseNumeric(value: string | number | null | undefined): number {
  if (value === null || value === undefined) {
    return 0;
  }
  const num = typeof value === 'number' ? value : Number.parseFloat(value);
  return Number.isFinite(num) ? num : 0;
}

function parseNullableNumeric(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  const num = typeof value === 'number' ? value : Number.parseFloat(value);
  return Number.isFinite(num) ? num : null;
}

function countPeriodDaysInclusive(periodStart: string, periodEnd: string): number {
  const startMs = Date.parse(`${periodStart}T00:00:00.000Z`);
  const endMs = Date.parse(`${periodEnd}T00:00:00.000Z`);
  return Math.max(1, Math.min(366, Math.round((endMs - startMs) / 86_400_000) + 1));
}

export function parseStrictUncertaintyPct(
  value: string | number | null | undefined,
): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'string' && value.trim() === '') {
    return null;
  }
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num < 0 || num > 50) {
    return null;
  }
  return num;
}

export interface RecomputeMeterInput extends QualityMeterInput {
  uncertaintyPct: string | number | null;
}

export type ZoneRecomputePreparation =
  | {
      kind: 'READY';
      inletKl: number;
      exportKl: number;
      inletUncertaintyPct: number;
      exportUncertaintyPct: number;
      consumptionUncertaintyPct: number;
      observedIntervals: number;
      expectedIntervals: number;
      sivDiagnosticFlags: string[];
      duplicateSlotCount: number;
      extraDiagnostics: string[];
    }
  | {
      kind: 'CONFLICT';
      diagnosticFlags: string[];
      message: string;
    }
  | {
      kind: 'SKIPPED_MISSING_DATA';
      diagnosticFlags: string[];
      message: string;
    };

function resolveGroupRssUncertaintyPct(
  contributions: readonly { meterCode: string; volumeKl: number; uncertaintyPct: number | null }[],
): { ok: true; pct: number } | { ok: false; missingMeterCodes: string[] } {
  const active = contributions.filter((c) => c.volumeKl > 0);
  if (active.length === 0) {
    return { ok: true, pct: 0 };
  }
  const missingMeterCodes = active
    .filter((c) => c.uncertaintyPct === null)
    .map((c) => c.meterCode);
  if (missingMeterCodes.length > 0) {
    return { ok: false, missingMeterCodes };
  }
  const totalVolume = active.reduce((s, c) => s + c.volumeKl, 0);
  if (totalVolume <= 0) {
    return { ok: true, pct: 0 };
  }
  const sumSq = active.reduce((s, c) => s + (c.volumeKl * ((c.uncertaintyPct as number) / 100)) ** 2, 0);
  return { ok: true, pct: round3((Math.sqrt(sumSq) / totalVolume) * 100) };
}

/**
 * Pure reusable recomputation preparation helper enforcing:
 *  - Shared `resolveMeterSlots()` duplicate-slot winner selection and lifecycle filtering.
 *  - Shared `evaluateTelemetryCompleteness()` expected-interval denominator (including zero-reading meters).
 *  - Strict data-origin separation (never mixes multiple origins).
 *  - Schedule-overlap conflict detection (returns CONFLICT rather than falsely precise totals).
 *  - Real `flow_meters.uncertainty_pct` 1-sigma RSS propagation (never defaults missing values to 2%).
 */
export function prepareZoneRecomputeInputs(params: {
  periodStart: string;
  periodEnd: string;
  effectiveOrigin?: DataOrigin;
  hasConsumption: boolean;
  consumptionUncertaintyPctRaw: string | number | null | undefined;
  meters: readonly RecomputeMeterInput[];
  schedules: readonly MeterWindowScheduleInput[];
  readings: readonly QualityReadingInput[];
}): ZoneRecomputePreparation {
  if (!params.hasConsumption) {
    return {
      kind: 'SKIPPED_MISSING_DATA',
      diagnosticFlags: ['MISSING_SIV_INPUT', 'INCOMPLETE_METER_DATA'],
      message: 'No matching consumption record found for requested period.',
    };
  }

  const consumptionUncertaintyPct = parseStrictUncertaintyPct(params.consumptionUncertaintyPctRaw);
  if (consumptionUncertaintyPct === null) {
    return {
      kind: 'SKIPPED_MISSING_DATA',
      diagnosticFlags: ['MISSING_CONSUMPTION_UNCERTAINTY'],
      message: 'Consumption record is missing a valid estimationUncertaintyPct (0–50%).',
    };
  }

  // Strictly reject mixed origins if caller did not pin one
  const originFilteredReadings = params.effectiveOrigin
    ? params.readings.filter((r) => r.dataOrigin === params.effectiveOrigin)
    : params.readings;
  const distinctOrigins = [...new Set(originFilteredReadings.map((r) => r.dataOrigin))];
  if (!params.effectiveOrigin && distinctOrigins.length > 1) {
    return {
      kind: 'CONFLICT',
      diagnosticFlags: ['DATA_ORIGIN_CONFLICT'],
      message: `Multiple telemetry data origins exist for requested period (${distinctOrigins.join(', ')}); specify dataOrigin explicitly.`,
    };
  }

  const sivMeters = params.meters.filter(
    (m) =>
      m.meterType === 'DMA_INLET' ||
      m.meterType === 'BULK_INLET' ||
      m.meterType === 'DMA_OUTLET' ||
      m.meterType === 'BULK_OUTLET',
  );
  const sivMeterIds = new Set(sivMeters.map((m) => m.id));
  const sivReadings = originFilteredReadings.filter((r) => sivMeterIds.has(r.meterId));
  const sivSchedules = params.schedules.filter((s) => sivMeterIds.has(s.meterId));

  const periodStartUtc = new Date(`${params.periodStart}T00:00:00.000Z`);
  // Half-open UTC period end [periodStart 00:00Z, periodEnd+1day 00:00Z)
  const periodEndUtc = new Date(Date.parse(`${params.periodEnd}T00:00:00.000Z`) + 86_400_000);

  const completeness = evaluateTelemetryCompleteness({
    periodStartUtc,
    periodEndUtc,
    meters: sivMeters,
    readings: sivReadings,
    schedules: sivSchedules,
    defaultWindowMinutes: 1440,
  });

  const overlapIssues = (completeness.scheduleIssues ?? []).filter(
    (i) => i.code === 'SCHEDULE_OVERLAP_CONFLICT',
  );
  if (overlapIssues.length > 0) {
    return {
      kind: 'CONFLICT',
      diagnosticFlags: ['SCHEDULE_OVERLAP_CONFLICT'],
      message: `Overlapping reading-window schedule detected on ${overlapIssues.length} interval(s); recomputation halted to avoid inaccurate completeness.`,
    };
  }

  const readingsByMeter = new Map<string, QualityReadingInput[]>();
  for (const r of sivReadings) {
    const list = readingsByMeter.get(r.meterId) ?? [];
    list.push(r);
    readingsByMeter.set(r.meterId, list);
  }
  const schedulesByMeter = new Map<string, MeterWindowScheduleInput[]>();
  for (const s of sivSchedules) {
    const list = schedulesByMeter.get(s.meterId) ?? [];
    list.push(s);
    schedulesByMeter.set(s.meterId, list);
  }

  const inletContributions: { meterCode: string; volumeKl: number; uncertaintyPct: number | null }[] = [];
  const exportContributions: { meterCode: string; volumeKl: number; uncertaintyPct: number | null }[] = [];
  let validInletVolumeReadingCount = 0;
  let duplicateSlotCount = 0;
  let hasFaultySivMeter = false;

  for (const meter of sivMeters) {
    const resolved = resolveMeterSlots({
      periodStartUtc,
      periodEndUtc,
      meter,
      readings: readingsByMeter.get(meter.id) ?? [],
      schedules: schedulesByMeter.get(meter.id) ?? [],
      defaultWindowMinutes: 1440,
    });
    duplicateSlotCount += resolved.row.duplicateSlotCount;

    if (meter.status === 'FAULTY') {
      hasFaultySivMeter = true;
      // Exclude FAULTY meter readings from physical SIV volume totals
      continue;
    }

    const volumeReadings = resolved.selectedValidReadings.filter(
      (r) => r.volumeKl !== null && Number.isFinite(r.volumeKl) && r.volumeKl >= 0,
    );
    const meterVolumeKl = round3(volumeReadings.reduce((s, r) => s + (r.volumeKl as number), 0));
    const uncertaintyPct = parseStrictUncertaintyPct(meter.uncertaintyPct);

    if (meter.meterType === 'DMA_INLET' || meter.meterType === 'BULK_INLET') {
      validInletVolumeReadingCount += volumeReadings.length;
      inletContributions.push({ meterCode: meter.meterCode, volumeKl: meterVolumeKl, uncertaintyPct });
    } else {
      exportContributions.push({ meterCode: meter.meterCode, volumeKl: meterVolumeKl, uncertaintyPct });
    }
  }

  const expectedIntervals = completeness.summary.totalExpectedSlots;
  const observedIntervals = completeness.summary.totalObservedValidSlots;

  if (validInletVolumeReadingCount === 0 || expectedIntervals <= 0) {
    return {
      kind: 'SKIPPED_MISSING_DATA',
      diagnosticFlags: ['MISSING_SIV_INPUT', 'INCOMPLETE_METER_DATA'],
      message: 'No valid inlet meter volume readings found within eligible lifecycle and schedule windows.',
    };
  }

  const inletUnc = resolveGroupRssUncertaintyPct(inletContributions);
  if (!inletUnc.ok) {
    return {
      kind: 'SKIPPED_MISSING_DATA',
      diagnosticFlags: ['MISSING_METER_UNCERTAINTY'],
      message: `Inlet meter(s) missing valid uncertainty_pct (0–50%): ${inletUnc.missingMeterCodes.join(', ')}.`,
    };
  }

  const exportUnc = resolveGroupRssUncertaintyPct(exportContributions);
  if (!exportUnc.ok) {
    return {
      kind: 'SKIPPED_MISSING_DATA',
      diagnosticFlags: ['MISSING_METER_UNCERTAINTY'],
      message: `Export meter(s) missing valid uncertainty_pct (0–50%): ${exportUnc.missingMeterCodes.join(', ')}.`,
    };
  }

  const inletKl = round3(inletContributions.reduce((s, c) => s + c.volumeKl, 0));
  const exportKl = round3(exportContributions.reduce((s, c) => s + c.volumeKl, 0));
  const sivState = classifySivState({
    inletKl,
    exportKl,
    observedIntervals,
    dataCompletenessPct: (observedIntervals / expectedIntervals) * 100,
  });

  if (sivState.status === 'MISSING_SIV_INPUT' || sivState.status === 'INVALID_SIV') {
    return {
      kind: 'SKIPPED_MISSING_DATA',
      diagnosticFlags: sivState.diagnosticFlags,
      message: 'Cannot persist snapshot because SIV inputs are invalid or incomplete.',
    };
  }

  const extraDiagnostics: string[] = [];
  if (hasFaultySivMeter) {
    extraDiagnostics.push('FAULTY_METER_EXCLUDED_FROM_SIV');
  }
  if (duplicateSlotCount > 0) {
    extraDiagnostics.push('DUPLICATE_SLOTS_DEDUPLICATED');
  }

  return {
    kind: 'READY',
    inletKl,
    exportKl,
    inletUncertaintyPct: inletUnc.pct,
    exportUncertaintyPct: exportUnc.pct,
    consumptionUncertaintyPct,
    observedIntervals,
    expectedIntervals,
    sivDiagnosticFlags: [...sivState.diagnosticFlags, ...extraDiagnostics],
    duplicateSlotCount,
    extraDiagnostics,
  };
}

export function createDatabaseWaterIntelligenceStore(
  getDb: () => DbOrTx,
  withTx: <T>(work: (tx: DbOrTx) => Promise<T>, label?: string) => Promise<T>,
): WaterIntelligenceStore {
  return {
    async loadDataset(scope, filter) {
      if (filter.districtId && !canAccessDistrict(scope, filter.districtId)) {
        throw new AppError(
          403,
          'DISTRICT_ACCESS_DENIED',
          'You are not authorised to view water intelligence for this district.',
        );
      }

      if (
        !scope.hasStatewideRead &&
        scope.districtIds.length === 0 &&
        scope.zoneIds.length === 0
      ) {
        return {
          zones: [],
          snapshots: [],
          consumptionRecords: [],
          meters: [],
          schedules: [],
          readings: [],
          persistedAnomalies: [],
        };
      }

      try {
        const db = getDb();
        const zoneConditions: SQL[] = [eq(distributionZones.isActive, true)];
        if (filter.districtId) {
          zoneConditions.push(eq(distributionZones.districtId, filter.districtId));
        }
        if (filter.zoneId) {
          zoneConditions.push(eq(distributionZones.id, filter.zoneId));
        }
        if (!scope.hasStatewideRead) {
          const scopeBranches: SQL[] = [];
          if (scope.districtIds.length > 0) {
            scopeBranches.push(inArray(distributionZones.districtId, [...scope.districtIds]));
          }
          if (scope.zoneIds.length > 0) {
            scopeBranches.push(inArray(distributionZones.id, [...scope.zoneIds]));
          }
          if (scopeBranches.length > 0) {
            const combined = or(...scopeBranches);
            if (combined) {
              zoneConditions.push(combined);
            }
          }
        }

        const rawZones = await db
          .select({
            id: distributionZones.id,
            code: distributionZones.code,
            nameEn: distributionZones.nameEn,
            nameTa: distributionZones.nameTa,
            districtId: distributionZones.districtId,
            estimatedConnections: distributionZones.estimatedConnections,
            meteredConnections: distributionZones.meteredConnections,
            estimatedPopulation: distributionZones.estimatedPopulation,
            targetSupplyMld: distributionZones.targetSupplyMld,
            districtCode: districts.code,
            districtNameEn: districts.nameEn,
            districtNameTa: districts.nameTa,
          })
          .from(distributionZones)
          .innerJoin(districts, eq(distributionZones.districtId, districts.id))
          .where(and(...zoneConditions))
          .orderBy(asc(distributionZones.code));

        // Defense-in-depth explicit IDOR verification when caller passes zoneId
        if (filter.zoneId && rawZones.length === 0) {
          const [exists] = await db
            .select({ id: distributionZones.id, districtId: distributionZones.districtId })
            .from(distributionZones)
            .where(eq(distributionZones.id, filter.zoneId))
            .limit(1);
          if (exists && !canAccessZone(scope, exists.id, exists.districtId)) {
            throw new AppError(
              403,
              'ZONE_ACCESS_DENIED',
              'You are not authorised to view water intelligence for this zone.',
            );
          }
        }

        if (rawZones.length === 0) {
          return {
            zones: [],
            snapshots: [],
            consumptionRecords: [],
            meters: [],
            schedules: [],
            readings: [],
            persistedAnomalies: [],
          };
        }

        const zones: AnalyticsZoneMeta[] = rawZones.map((z) => ({
          id: z.id,
          code: z.code,
          nameEn: z.nameEn,
          nameTa: z.nameTa,
          districtId: z.districtId,
          districtCode: z.districtCode,
          districtNameEn: z.districtNameEn,
          districtNameTa: z.districtNameTa,
          estimatedConnections: z.estimatedConnections,
          meteredConnections: z.meteredConnections,
          estimatedPopulation: z.estimatedPopulation,
          targetSupplyMld: parseNullableNumeric(z.targetSupplyMld),
        }));
        const zoneIds = zones.map((z) => z.id);
        const zoneCodeById = new Map(zones.map((z) => [z.id, z.code]));

        // Snapshots (explicit calculation_version + optional data_origin)
        const snapConds: SQL[] = [
          inArray(waterBalanceSnapshots.zoneId, zoneIds),
          eq(waterBalanceSnapshots.calculationVersion, filter.calculationVersion),
        ];
        if (filter.startDate) {
          snapConds.push(gte(waterBalanceSnapshots.periodEnd, filter.startDate));
        }
        if (filter.endDate) {
          snapConds.push(lte(waterBalanceSnapshots.periodStart, filter.endDate));
        }
        if (filter.dataOrigin) {
          snapConds.push(eq(waterBalanceSnapshots.dataOrigin, filter.dataOrigin));
        }

        const consConds: SQL[] = [inArray(consumptionRecords.zoneId, zoneIds)];
        if (filter.startDate) {
          consConds.push(gte(consumptionRecords.periodEnd, filter.startDate));
        }
        if (filter.endDate) {
          consConds.push(lte(consumptionRecords.periodStart, filter.endDate));
        }
        if (filter.dataOrigin) {
          consConds.push(eq(consumptionRecords.dataOrigin, filter.dataOrigin));
        }

        const meterRows = await db
          .select({
            id: flowMeters.id,
            meterCode: flowMeters.meterCode,
            meterType: flowMeters.meterType,
            zoneId: flowMeters.zoneId,
            status: flowMeters.status,
            installedAt: flowMeters.installedAt,
            decommissionedAt: flowMeters.decommissionedAt,
            lastCalibratedAt: flowMeters.lastCalibratedAt,
          })
          .from(flowMeters)
          .where(inArray(flowMeters.zoneId, zoneIds))
          .orderBy(asc(flowMeters.meterCode));

        const meterIds = meterRows.map((m) => m.id);
        const meterCodeById = new Map(meterRows.map((m) => [m.id, m.meterCode]));

        const readingConds: SQL[] = [inArray(telemetryReadings.zoneId, zoneIds)];
        if (filter.startDate) {
          readingConds.push(
            gte(telemetryReadings.recordedAt, new Date(`${filter.startDate}T00:00:00.000Z`)),
          );
        }
        if (filter.endDate) {
          readingConds.push(
            lte(telemetryReadings.recordedAt, new Date(`${filter.endDate}T23:59:59.999Z`)),
          );
        }
        if (filter.dataOrigin) {
          readingConds.push(eq(telemetryReadings.dataOrigin, filter.dataOrigin));
        }

        const anomalyConds: SQL[] = [inArray(anomalyEvents.zoneId, zoneIds)];
        if (filter.startDate) {
          anomalyConds.push(
            gte(anomalyEvents.windowEnd, new Date(`${filter.startDate}T00:00:00.000Z`)),
          );
        }
        if (filter.endDate) {
          anomalyConds.push(
            lte(anomalyEvents.windowStart, new Date(`${filter.endDate}T23:59:59.999Z`)),
          );
        }
        if (filter.dataOrigin) {
          anomalyConds.push(eq(anomalyEvents.dataOrigin, filter.dataOrigin));
        }

        const [rawSnaps, rawCons, rawSchedules, rawReadings, rawAnomalies] = await Promise.all([
          db
            .select()
            .from(waterBalanceSnapshots)
            .where(and(...snapConds))
            .orderBy(asc(waterBalanceSnapshots.periodStart)),
          db
            .select()
            .from(consumptionRecords)
            .where(and(...consConds))
            .orderBy(asc(consumptionRecords.periodStart)),
          meterIds.length > 0
            ? db
                .select()
                .from(meterWindowSchedules)
                .where(inArray(meterWindowSchedules.meterId, meterIds))
                .orderBy(asc(meterWindowSchedules.effectiveFrom))
            : Promise.resolve([]),
          db
            .select()
            .from(telemetryReadings)
            .where(and(...readingConds))
            .orderBy(asc(telemetryReadings.recordedAt)),
          db
            .select()
            .from(anomalyEvents)
            .where(and(...anomalyConds))
            .orderBy(desc(anomalyEvents.detectedAt)),
        ]);

        return {
          zones,
          snapshots: rawSnaps.map((s) => ({
            id: s.id,
            zoneId: s.zoneId,
            periodStart: s.periodStart,
            periodEnd: s.periodEnd,
            calculationVersion: s.calculationVersion,
            sivInflowKl: parseNumeric(s.sivInflowKl),
            sivExportKl: parseNumeric(s.sivExportKl),
            systemInputVolumeKl: parseNumeric(s.systemInputVolumeKl),
            billedAuthorisedKl: parseNumeric(s.billedAuthorisedKl),
            unbilledAuthorisedKl: parseNumeric(s.unbilledAuthorisedKl),
            authorisedConsumptionKl: parseNumeric(s.authorisedConsumptionKl),
            nrwKl: parseNumeric(s.nrwKl),
            ufwKl: parseNumeric(s.ufwKl),
            apparentLossesEstKl: parseNumeric(s.apparentLossesEstKl),
            estimatedResidualRealLossKl: parseNumeric(s.estimatedResidualRealLossKl),
            uncertaintyMarginKl: parseNumeric(s.uncertaintyMarginKl),
            dataCompletenessPct: parseNumeric(s.dataCompletenessPct),
            confidenceScore: parseNumeric(s.confidenceScore),
            dominantHypothesis: s.dominantHypothesis as LossCauseCategory,
            diagnosticFlags: Array.isArray(s.diagnosticFlagsJson) ? s.diagnosticFlagsJson : [],
            dataOrigin: s.dataOrigin as DataOrigin,
            computedAt: s.computedAt,
          })),
          consumptionRecords: rawCons.map((c) => ({
            zoneId: c.zoneId,
            periodStart: c.periodStart,
            periodEnd: c.periodEnd,
            billedMeteredKl: parseNumeric(c.billedMeteredKl),
            billedUnmeteredKl: parseNumeric(c.billedUnmeteredKl),
            unbilledMeteredKl: parseNumeric(c.unbilledMeteredKl),
            unbilledUnmeteredKl: parseNumeric(c.unbilledUnmeteredKl),
            billingLagAdjustmentKl: parseNumeric(c.billingLagAdjustmentKl),
            dataOrigin: c.dataOrigin as DataOrigin,
          })),
          meters: meterRows.map((m) => ({
            id: m.id,
            meterCode: m.meterCode,
            meterType: m.meterType,
            zoneId: m.zoneId,
            zoneCode: zoneCodeById.get(m.zoneId) ?? '',
            status: m.status as MeterStatus,
            installedAt: m.installedAt,
            decommissionedAt: m.decommissionedAt,
            lastCalibratedAt: m.lastCalibratedAt,
          })),
          schedules: rawSchedules.map((s) => ({
            meterId: s.meterId,
            readingWindowMinutes: s.readingWindowMinutes,
            effectiveFrom: s.effectiveFrom,
            effectiveTo: s.effectiveTo,
          })),
          readings: rawReadings.map((r) => ({
            id: r.id,
            meterId: r.meterId,
            zoneId: r.zoneId,
            recordedAt: r.recordedAt,
            readingWindowMinutes: r.readingWindowMinutes,
            flowRateLps: parseNullableNumeric(r.flowRateLps),
            volumeKl: parseNullableNumeric(r.volumeKl),
            pressureBar: parseNullableNumeric(r.pressureBar),
            qualityFlag: r.qualityFlag as QualityFlag,
            dataOrigin: r.dataOrigin as DataOrigin,
            ingestedAt: r.ingestedAt,
          })),
          persistedAnomalies: rawAnomalies.map((a) => ({
            id: a.id,
            zoneId: a.zoneId,
            zoneCode: zoneCodeById.get(a.zoneId) ?? '',
            meterId: a.meterId,
            meterCode: a.meterId ? (meterCodeById.get(a.meterId) ?? null) : null,
            anomalyType: a.anomalyType as AnomalyType,
            severity: a.severity as SeverityLevel,
            status: a.status as AnomalyStatus,
            detectedAt: a.detectedAt,
            windowStart: a.windowStart,
            windowEnd: a.windowEnd,
            observedValue: parseNumeric(a.observedValue),
            baselineValue: parseNumeric(a.baselineValue),
            deviationScore: parseNumeric(a.deviationScore),
            unit: a.unit,
            estimatedExcessKl: parseNullableNumeric(a.estimatedExcessKl),
            engineName: a.engineName,
            engineVersion: a.engineVersion,
            calculationBasis: a.calculationBasis as CalculationBasis,
            dataOrigin: a.dataOrigin as DataOrigin,
            explanationFactors: a.explanationFactorsJson ?? {},
          })),
        };
      } catch (error) {
        if (error instanceof AppError) {
          throw error;
        }
        throw wrapDatabaseError(error, 'Failed to load water intelligence dataset');
      }
    },

    async recomputeBalances({ scope, actorUserId, actorRoleSnapshot, requestId, ipAddress, input }) {
      // Deterministic ascending lock order prevents deadlocks across multi-zone requests
      const sortedZoneIds = [...new Set(input.zoneIds)].sort((a, b) => a.localeCompare(b));
      const calculationVersion = WATER_BALANCE_VERSION;
      const periodDays = countPeriodDaysInclusive(input.periodStart, input.periodEnd);
      const startUtc = new Date(`${input.periodStart}T00:00:00.000Z`);
      const endUtc = new Date(`${input.periodEnd}T23:59:59.999Z`);

      return withTx(async (tx) => {
        await tx.execute(sql`SET LOCAL lock_timeout = '5s'`);
        await tx.execute(sql`SET LOCAL statement_timeout = '30s'`);

        // Level 1: acquire domain locks in sorted ascending order (fail fast if contended)
        for (const zoneId of sortedZoneIds) {
          const acquired = await acquireDomainAdvisoryLock(
            tx,
            `neerguard:wb_recompute:${zoneId}:${calculationVersion}`,
            { tryOnly: true },
          );
          if (!acquired) {
            throw new AppError(
              409,
              'RECOMPUTE_IN_PROGRESS',
              'A balance recomputation is already running for one or more requested zones. Please retry shortly.',
            );
          }
        }

        const zoneRows = await tx
          .select({
            id: distributionZones.id,
            code: distributionZones.code,
            districtId: distributionZones.districtId,
            batchId: distributionZones.batchId,
          })
          .from(distributionZones)
          .where(inArray(distributionZones.id, sortedZoneIds));

        if (zoneRows.length !== sortedZoneIds.length) {
          throw new AppError(404, 'ZONE_NOT_FOUND', 'One or more requested zones do not exist.');
        }

        for (const z of zoneRows) {
          if (!canAccessZone(scope, z.id, z.districtId)) {
            throw new AppError(
              403,
              'ZONE_ACCESS_DENIED',
              'You are not authorised to recompute balances for one or more requested zones.',
            );
          }
        }

        const outcomes: RecomputeZoneOutcomeDto[] = [];

        for (const zone of zoneRows) {
          // Check for overlapping (non-exact) snapshots within the same (zone, version)
          const existingSnaps = await tx
            .select()
            .from(waterBalanceSnapshots)
            .where(
              and(
                eq(waterBalanceSnapshots.zoneId, zone.id),
                eq(waterBalanceSnapshots.calculationVersion, calculationVersion),
                gte(waterBalanceSnapshots.periodEnd, input.periodStart),
                lte(waterBalanceSnapshots.periodStart, input.periodEnd),
              ),
            );

          const partialOverlaps = existingSnaps.filter(
            (s) => s.periodStart !== input.periodStart || s.periodEnd !== input.periodEnd,
          );
          if (partialOverlaps.length > 0) {
            outcomes.push({
              zoneId: zone.id,
              zoneCode: zone.code,
              status: 'CONFLICT',
              snapshotId: partialOverlaps[0].id,
              periodStart: input.periodStart,
              periodEnd: input.periodEnd,
              calculationVersion,
              diagnosticFlags: ['OVERLAPPING_BALANCE_PERIOD'],
              message: `Partial overlap detected with existing snapshot ${partialOverlaps[0].periodStart}..${partialOverlaps[0].periodEnd}.`,
            });
            continue;
          }

          const exactExisting = existingSnaps.find(
            (s) => s.periodStart === input.periodStart && s.periodEnd === input.periodEnd,
          );

          // Reconcile existing unique constraint (no data_origin column): never overwrite a different origin silently
          if (exactExisting && input.dataOrigin && exactExisting.dataOrigin !== input.dataOrigin) {
            throw new AppError(
              409,
              'DATA_ORIGIN_CONFLICT',
              `Snapshot for ${zone.code} (${input.periodStart}..${input.periodEnd}) already belongs to data origin ${exactExisting.dataOrigin}.`,
            );
          }

          const consConds: SQL[] = [
            eq(consumptionRecords.zoneId, zone.id),
            eq(consumptionRecords.periodStart, input.periodStart),
            eq(consumptionRecords.periodEnd, input.periodEnd),
          ];
          if (input.dataOrigin) {
            consConds.push(eq(consumptionRecords.dataOrigin, input.dataOrigin));
          } else if (exactExisting) {
            consConds.push(eq(consumptionRecords.dataOrigin, exactExisting.dataOrigin));
          }
          const matchingConsumptions = await tx
            .select()
            .from(consumptionRecords)
            .where(and(...consConds))
            .limit(2);

          if (!input.dataOrigin && !exactExisting && matchingConsumptions.length > 1) {
            throw new AppError(
              409,
              'DATA_ORIGIN_CONFLICT',
              `Multiple data origins exist for ${zone.code} (${input.periodStart}..${input.periodEnd}); specify dataOrigin explicitly.`,
            );
          }

          const consumption = matchingConsumptions[0];
          const effectiveOrigin = (input.dataOrigin ?? exactExisting?.dataOrigin ?? consumption?.dataOrigin) as
            | DataOrigin
            | undefined;

          if (exactExisting && effectiveOrigin && exactExisting.dataOrigin !== effectiveOrigin) {
            throw new AppError(
              409,
              'DATA_ORIGIN_CONFLICT',
              `Snapshot for ${zone.code} (${input.periodStart}..${input.periodEnd}) already belongs to data origin ${exactExisting.dataOrigin}.`,
            );
          }

          const meterRows = await tx
            .select()
            .from(flowMeters)
            .where(eq(flowMeters.zoneId, zone.id));
          const meterIds = meterRows.map((m) => m.id);
          const scheduleRows =
            meterIds.length > 0
              ? await tx
                  .select()
                  .from(meterWindowSchedules)
                  .where(inArray(meterWindowSchedules.meterId, meterIds))
                  .orderBy(asc(meterWindowSchedules.effectiveFrom))
              : [];

          const readingConds: SQL[] = [
            eq(telemetryReadings.zoneId, zone.id),
            gte(telemetryReadings.recordedAt, startUtc),
            lte(telemetryReadings.recordedAt, endUtc),
          ];
          if (effectiveOrigin) {
            readingConds.push(eq(telemetryReadings.dataOrigin, effectiveOrigin));
          }
          const readings = await tx
            .select()
            .from(telemetryReadings)
            .where(and(...readingConds));

          const prep = prepareZoneRecomputeInputs({
            periodStart: input.periodStart,
            periodEnd: input.periodEnd,
            effectiveOrigin,
            hasConsumption: Boolean(consumption),
            consumptionUncertaintyPctRaw: consumption?.estimationUncertaintyPct,
            meters: meterRows.map((m) => ({
              id: m.id,
              meterCode: m.meterCode,
              meterType: m.meterType,
              zoneId: m.zoneId,
              zoneCode: zone.code,
              status: m.status as MeterStatus,
              installedAt: m.installedAt,
              decommissionedAt: m.decommissionedAt,
              lastCalibratedAt: m.lastCalibratedAt,
              uncertaintyPct: m.uncertaintyPct,
            })),
            schedules: scheduleRows.map((s) => ({
              meterId: s.meterId,
              readingWindowMinutes: s.readingWindowMinutes,
              effectiveFrom: s.effectiveFrom,
              effectiveTo: s.effectiveTo,
            })),
            readings: readings.map((r) => ({
              id: r.id,
              meterId: r.meterId,
              zoneId: r.zoneId,
              recordedAt: r.recordedAt,
              readingWindowMinutes: r.readingWindowMinutes,
              flowRateLps: parseNullableNumeric(r.flowRateLps),
              volumeKl: parseNullableNumeric(r.volumeKl),
              pressureBar: parseNullableNumeric(r.pressureBar),
              qualityFlag: r.qualityFlag as QualityFlag,
              dataOrigin: r.dataOrigin as DataOrigin,
              ingestedAt: r.ingestedAt,
            })),
          });

          if (prep.kind === 'CONFLICT') {
            outcomes.push({
              zoneId: zone.id,
              zoneCode: zone.code,
              status: 'CONFLICT',
              snapshotId: exactExisting?.id ?? null,
              periodStart: input.periodStart,
              periodEnd: input.periodEnd,
              calculationVersion,
              diagnosticFlags: prep.diagnosticFlags,
              message: prep.message,
            });
            continue;
          }

          if (prep.kind === 'SKIPPED_MISSING_DATA' || !consumption) {
            outcomes.push({
              zoneId: zone.id,
              zoneCode: zone.code,
              status: 'SKIPPED_MISSING_DATA',
              snapshotId: exactExisting?.id ?? null,
              periodStart: input.periodStart,
              periodEnd: input.periodEnd,
              calculationVersion,
              diagnosticFlags: prep.kind === 'SKIPPED_MISSING_DATA' ? prep.diagnosticFlags : ['MISSING_SIV_INPUT'],
              message: prep.kind === 'SKIPPED_MISSING_DATA' ? prep.message : 'No matching consumption record found for requested period.',
            });
            continue;
          }

          const result = calculateWaterBalance({
            periodDays,
            inletVolumeKl: prep.inletKl,
            exportVolumeKl: prep.exportKl,
            inletUncertaintyPct: prep.inletUncertaintyPct,
            exportUncertaintyPct: prep.exportUncertaintyPct,
            billedMeteredKl: parseNumeric(consumption.billedMeteredKl),
            billedUnmeteredKl: parseNumeric(consumption.billedUnmeteredKl),
            unbilledMeteredKl: parseNumeric(consumption.unbilledMeteredKl),
            unbilledUnmeteredKl: parseNumeric(consumption.unbilledUnmeteredKl),
            billingLagAdjustmentKl: parseNumeric(consumption.billingLagAdjustmentKl),
            consumptionUncertaintyPct: prep.consumptionUncertaintyPct,
            meterUnderRegistrationPct: input.meterUnderRegistrationPct ?? 0,
            estimatedUnauthorisedKl: input.estimatedUnauthorisedKl ?? 0,
            dataHandlingErrorKl: input.dataHandlingErrorKl ?? 0,
            observedIntervals: prep.observedIntervals,
            expectedIntervals: prep.expectedIntervals,
          });

          const mergedFlags = [...new Set([...result.diagnosticFlags, ...prep.sivDiagnosticFlags])];

          const [upserted] = await tx
            .insert(waterBalanceSnapshots)
            .values({
              zoneId: zone.id,
              periodStart: input.periodStart,
              periodEnd: input.periodEnd,
              calculationVersion: result.calculationVersion,
              calculationBasis: result.calculationBasis,
              sivInflowKl: prep.inletKl.toFixed(3),
              sivExportKl: prep.exportKl.toFixed(3),
              systemInputVolumeKl: result.sivKl.toFixed(3),
              billedAuthorisedKl: result.billedAuthorisedKl.toFixed(3),
              unbilledAuthorisedKl: result.unbilledAuthorisedKl.toFixed(3),
              authorisedConsumptionKl: result.authorisedConsumptionKl.toFixed(3),
              nrwKl: result.nrwKl.toFixed(3),
              nrwPct: result.nrwPct === null ? null : result.nrwPct.toFixed(2),
              ufwKl: result.ufwKl.toFixed(3),
              ufwPct: result.ufwPct === null ? null : result.ufwPct.toFixed(2),
              apparentLossesEstKl: result.apparentLosses.totalKl.toFixed(3),
              estimatedResidualRealLossKl: result.estimatedResidualRealLossKl.toFixed(3),
              uncertaintyMarginKl: result.uncertaintyMarginKl.toFixed(3),
              dataCompletenessPct: result.dataCompletenessPct.toFixed(2),
              confidenceScore: result.confidenceScore.toFixed(2),
              confidenceBand: result.confidenceBand,
              diagnosticFlagsJson: mergedFlags,
              assumptionsJson: result.assumptions,
              dominantHypothesis: result.dominantHypothesis,
              dataOrigin: consumption.dataOrigin as DataOrigin,
              batchId: consumption.batchId,
              computedAt: new Date(),
            })
            .onConflictDoUpdate({
              target: [
                waterBalanceSnapshots.zoneId,
                waterBalanceSnapshots.periodStart,
                waterBalanceSnapshots.periodEnd,
                waterBalanceSnapshots.calculationVersion,
              ],
              set: {
                sivInflowKl: prep.inletKl.toFixed(3),
                sivExportKl: prep.exportKl.toFixed(3),
                systemInputVolumeKl: result.sivKl.toFixed(3),
                billedAuthorisedKl: result.billedAuthorisedKl.toFixed(3),
                unbilledAuthorisedKl: result.unbilledAuthorisedKl.toFixed(3),
                authorisedConsumptionKl: result.authorisedConsumptionKl.toFixed(3),
                nrwKl: result.nrwKl.toFixed(3),
                nrwPct: result.nrwPct === null ? null : result.nrwPct.toFixed(2),
                ufwKl: result.ufwKl.toFixed(3),
                ufwPct: result.ufwPct === null ? null : result.ufwPct.toFixed(2),
                apparentLossesEstKl: result.apparentLosses.totalKl.toFixed(3),
                estimatedResidualRealLossKl: result.estimatedResidualRealLossKl.toFixed(3),
                uncertaintyMarginKl: result.uncertaintyMarginKl.toFixed(3),
                dataCompletenessPct: result.dataCompletenessPct.toFixed(2),
                confidenceScore: result.confidenceScore.toFixed(2),
                confidenceBand: result.confidenceBand,
                diagnosticFlagsJson: mergedFlags,
                assumptionsJson: result.assumptions,
                dominantHypothesis: result.dominantHypothesis,
                computedAt: new Date(),
              },
            })
            .returning({ id: waterBalanceSnapshots.id });

          outcomes.push({
            zoneId: zone.id,
            zoneCode: zone.code,
            status: 'RECOMPUTED',
            snapshotId: upserted.id,
            periodStart: input.periodStart,
            periodEnd: input.periodEnd,
            calculationVersion,
            diagnosticFlags: mergedFlags,
            message: 'Water balance snapshot recomputed and persisted atomically.',
          });
        }

        // Level 3: central audit-chain lock acquired INSIDE appendAuditLog(tx, ...)
        // Fail-closed: any audit failure rolls back all snapshot upserts above.
        await appendAuditLog(tx, {
          actorUserId,
          actorRoleSnapshot,
          action: 'WATER_BALANCE_RECOMPUTED',
          resourceType: 'water_balance_snapshots',
          resourceId: sortedZoneIds.join(','),
          outcome: 'ALLOW',
          requestId,
          ipAddress,
          metadataJson: {
            periodStart: input.periodStart,
            periodEnd: input.periodEnd,
            calculationVersion,
            recomputedCount: outcomes.filter((o) => o.status === 'RECOMPUTED').length,
            skippedCount: outcomes.filter((o) => o.status === 'SKIPPED_MISSING_DATA').length,
            conflictCount: outcomes.filter((o) => o.status === 'CONFLICT').length,
          },
        });

        return outcomes;
      }, 'water balance recomputation');
    },
  };
}
