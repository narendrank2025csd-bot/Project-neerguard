import crypto from 'node:crypto';
import { calculateWaterBalance, type WaterBalanceResult } from '../../../shared/water-balance.ts';
import { withTransaction } from '../index.ts';
import { meterWindowSchedules } from '../schema/infrastructure.ts';
import { dataProvenanceBatches } from '../schema/provenance.ts';
import { telemetryReadings } from '../schema/telemetry.ts';
import { consumptionRecords, waterBalanceSnapshots } from '../schema/water-balance.ts';
import { computeTelemetryPayloadHash } from '../utils/telemetry-hash.ts';
import { SYNTHETIC_ORIGIN, SYNTHETIC_QUALITY_FLAG, createSeededRandom } from './constants.ts';
import { SEED_METERS } from './meters.ts';
import { SEED_ZONES } from './zones.ts';

export const WI_EXT_BATCH_CODE = 'SYNTH-TN-WI-EXT-V1' as const;
export const WI_EXT_GENERATOR_VERSION = '1.0.0' as const;

/**
 * Companion Stage 7 deterministic seed batch (`SYNTH-TN-WI-EXT-V1`).
 * Leaves Stage 3 batch `SYNTH-TN-DEMO-V1` (`2026-11-01..2026-11-30`) completely untouched:
 *   - Adds 2 preceding consecutive monthly periods (`2026-09` and `2026-10`) so 3 consecutive
 *     monthly periods (`Sep`, `Oct`, `Nov 2026`) exist across all 5 DMAs with zero overlap.
 *   - Adds 14 days of hourly (`60`-min) sub-daily telemetry for `DMA-CHE-01` (2026-11-10..2026-11-23),
 *     including realistic anomaly & quality scenarios (sustained pressure drop, night flow spike,
 *     single isolated dip, MISSING_INTERPOLATED slot, and SUSPECT slot).
 *   - Adds `meter_window_schedules` documenting the 1440 -> 60 min transition cleanly.
 */
function extUuid(namespace: string, key: string): string {
  const hash = crypto
    .createHash('sha256')
    .update(`neerguard:${WI_EXT_BATCH_CODE}:${namespace}:${key}`)
    .digest('hex');
  const timeLow = hash.slice(0, 8);
  const timeMid = hash.slice(8, 12);
  const timeHi = `5${hash.slice(13, 16)}`;
  const clockSeq = ((parseInt(hash.slice(16, 18), 16) & 0x3f) | 0x80)
    .toString(16)
    .padStart(2, '0');
  const clockRest = hash.slice(18, 20);
  const node = hash.slice(20, 32);
  return `${timeLow}-${timeMid}-${timeHi}-${clockSeq}${clockRest}-${node}`;
}

interface ExtPeriodDef {
  periodStart: string;
  periodEnd: string;
  periodDays: number;
  volumeScale: number;
  lagScale: number;
}

const PRECEDING_PERIODS: readonly ExtPeriodDef[] = [
  { periodStart: '2026-09-01', periodEnd: '2026-09-30', periodDays: 30, volumeScale: 0.94, lagScale: 0.85 },
  { periodStart: '2026-10-01', periodEnd: '2026-10-31', periodDays: 31, volumeScale: 1.02, lagScale: 1.1 },
];

const ZONE_BASE: Readonly<
  Record<
    string,
    {
      inletKl: number;
      exportKl: number;
      inletUncPct: number;
      billedMetered: number;
      billedUnmetered: number;
      unbilledMetered: number;
      unbilledUnmetered: number;
      billingLag: number;
      uncertaintyPct: number;
      meterUnderRegPct: number;
      unauthorisedKl: number;
      dataErrorKl: number;
      observedIntervals: number;
    }
  >
> = {
  'DMA-CHE-01': {
    inletKl: 156000,
    exportKl: 12000,
    inletUncPct: 2,
    billedMetered: 82000,
    billedUnmetered: 9000,
    unbilledMetered: 2000,
    unbilledUnmetered: 3500,
    billingLag: 1500,
    uncertaintyPct: 3,
    meterUnderRegPct: 2.5,
    unauthorisedKl: 2200,
    dataErrorKl: 500,
    observedIntervals: 720,
  },
  'DMA-CHE-02': {
    inletKl: 112000,
    exportKl: 6000,
    inletUncPct: 2,
    billedMetered: 92000,
    billedUnmetered: 4500,
    unbilledMetered: 1500,
    unbilledUnmetered: 2000,
    billingLag: 800,
    uncertaintyPct: 2.5,
    meterUnderRegPct: 1.5,
    unauthorisedKl: 800,
    dataErrorKl: 200,
    observedIntervals: 720,
  },
  'DMA-CBE-01': {
    inletKl: 95000,
    exportKl: 5000,
    inletUncPct: 2.5,
    billedMetered: 65000,
    billedUnmetered: 6000,
    unbilledMetered: 1200,
    unbilledUnmetered: 6500,
    billingLag: 500,
    uncertaintyPct: 3.5,
    meterUnderRegPct: 2,
    unauthorisedKl: 1200,
    dataErrorKl: 400,
    observedIntervals: 700,
  },
  'DMA-MDU-01': {
    inletKl: 108000,
    exportKl: 6000,
    inletUncPct: 3,
    billedMetered: 58000,
    billedUnmetered: 14000,
    unbilledMetered: 1000,
    unbilledUnmetered: 3000,
    billingLag: 7200,
    uncertaintyPct: 5,
    meterUnderRegPct: 4,
    unauthorisedKl: 2000,
    dataErrorKl: 1200,
    observedIntervals: 690,
  },
  'DMA-TRY-01': {
    inletKl: 89000,
    exportKl: 7000,
    inletUncPct: 6.5,
    billedMetered: 63000,
    billedUnmetered: 8000,
    unbilledMetered: 1000,
    unbilledUnmetered: 2500,
    billingLag: 1000,
    uncertaintyPct: 7,
    meterUnderRegPct: 3,
    unauthorisedKl: 900,
    dataErrorKl: 300,
    observedIntervals: 480,
  },
};

export interface WaterIntelligenceExtDataset {
  batchId: string;
  batchCode: typeof WI_EXT_BATCH_CODE;
  checksumSha256: string;
  consumption: Array<{
    id: string;
    zoneId: string;
    periodStart: string;
    periodEnd: string;
    billedMeteredKl: string;
    billedUnmeteredKl: string;
    unbilledMeteredKl: string;
    unbilledUnmeteredKl: string;
    billingLagAdjustmentKl: string;
    estimationUncertaintyPct: string;
    dataOrigin: typeof SYNTHETIC_ORIGIN;
    qualityFlag: typeof SYNTHETIC_QUALITY_FLAG;
  }>;
  balanceSnapshots: Array<{
    id: string;
    zoneId: string;
    periodStart: string;
    periodEnd: string;
    sivInflowKl: string;
    sivExportKl: string;
    result: WaterBalanceResult;
  }>;
  schedules: Array<{
    id: string;
    meterId: string;
    readingWindowMinutes: number;
    effectiveFrom: Date;
    effectiveTo: Date | null;
    reason: string;
    dataOrigin: typeof SYNTHETIC_ORIGIN;
  }>;
  subDailyTelemetry: Array<{
    id: string;
    meterId: string;
    zoneId: string;
    recordedAt: Date;
    flowRateLps: string | null;
    volumeKl: string | null;
    pressureBar: string | null;
    readingWindowMinutes: number;
    dataOrigin: typeof SYNTHETIC_ORIGIN;
    qualityFlag: 'SIMULATED' | 'MISSING_INTERPOLATED' | 'SUSPECT';
    externalEventId: null;
    payloadHash: string;
  }>;
}

export function buildWaterIntelligenceSeedExtension(): WaterIntelligenceExtDataset {
  const batchId = extUuid('batch', WI_EXT_BATCH_CODE);
  const rng = createSeededRandom(20260901);

  const consumption: WaterIntelligenceExtDataset['consumption'] = [];
  const balanceSnapshots: WaterIntelligenceExtDataset['balanceSnapshots'] = [];

  for (const period of PRECEDING_PERIODS) {
    for (const zone of SEED_ZONES) {
      const base = ZONE_BASE[zone.code];
      const dayScale = period.periodDays / 30;
      const scale = period.volumeScale * dayScale;

      const inletKl = Math.round(base.inletKl * scale);
      const exportKl = Math.round(base.exportKl * scale);
      const billedMeteredKl = Math.round(base.billedMetered * scale);
      const billedUnmeteredKl = Math.round(base.billedUnmetered * scale);
      const unbilledMeteredKl = Math.round(base.unbilledMetered * scale);
      const unbilledUnmeteredKl = Math.round(base.unbilledUnmetered * scale);
      const billingLagKl = Math.round(base.billingLag * period.lagScale);
      const expectedIntervals = period.periodDays * 24;
      const observedIntervals = Math.min(expectedIntervals, Math.round(base.observedIntervals * dayScale));

      consumption.push({
        id: extUuid('consumption', `${zone.code}:${period.periodStart}`),
        zoneId: zone.id,
        periodStart: period.periodStart,
        periodEnd: period.periodEnd,
        billedMeteredKl: billedMeteredKl.toFixed(3),
        billedUnmeteredKl: billedUnmeteredKl.toFixed(3),
        unbilledMeteredKl: unbilledMeteredKl.toFixed(3),
        unbilledUnmeteredKl: unbilledUnmeteredKl.toFixed(3),
        billingLagAdjustmentKl: billingLagKl.toFixed(3),
        estimationUncertaintyPct: base.uncertaintyPct.toFixed(2),
        dataOrigin: SYNTHETIC_ORIGIN,
        qualityFlag: SYNTHETIC_QUALITY_FLAG,
      });

      const result = calculateWaterBalance({
        periodDays: period.periodDays,
        inletVolumeKl: inletKl,
        exportVolumeKl: exportKl,
        inletUncertaintyPct: base.inletUncPct,
        exportUncertaintyPct: 2,
        billedMeteredKl,
        billedUnmeteredKl,
        unbilledMeteredKl,
        unbilledUnmeteredKl,
        billingLagAdjustmentKl: billingLagKl,
        consumptionUncertaintyPct: base.uncertaintyPct,
        meterUnderRegistrationPct: base.meterUnderRegPct,
        estimatedUnauthorisedKl: Math.round(base.unauthorisedKl * scale),
        dataHandlingErrorKl: Math.round(base.dataErrorKl * scale),
        observedIntervals,
        expectedIntervals,
      });

      balanceSnapshots.push({
        id: extUuid('balance_snapshot', `${zone.code}:${period.periodStart}:${result.calculationVersion}`),
        zoneId: zone.id,
        periodStart: period.periodStart,
        periodEnd: period.periodEnd,
        sivInflowKl: inletKl.toFixed(3),
        sivExportKl: exportKl.toFixed(3),
        result,
      });
    }
  }

  // Sub-daily (60-min) hourly schedule + 14 days telemetry for DMA-CHE-01 (2026-11-10..2026-11-23 UTC)
  const che01Meters = SEED_METERS.filter((m) => m.meterCode.startsWith('MTR-DMA-CHE-01-'));
  const scheduleCutoff = new Date('2026-11-10T00:00:00.000Z');
  const subDailyEnd = new Date('2026-11-24T00:00:00.000Z');
  const schedules: WaterIntelligenceExtDataset['schedules'] = [];
  const subDailyTelemetry: WaterIntelligenceExtDataset['subDailyTelemetry'] = [];

  for (const meter of che01Meters) {
    schedules.push({
      id: extUuid('schedule', `${meter.meterCode}:daily`),
      meterId: meter.id,
      readingWindowMinutes: 1440,
      effectiveFrom: new Date('2026-09-01T00:00:00.000Z'),
      effectiveTo: scheduleCutoff,
      reason: 'Pre-SCADA daily meter reading interval',
      dataOrigin: SYNTHETIC_ORIGIN,
    });
    schedules.push({
      id: extUuid('schedule', `${meter.meterCode}:hourly`),
      meterId: meter.id,
      readingWindowMinutes: 60,
      effectiveFrom: scheduleCutoff,
      effectiveTo: subDailyEnd,
      reason: 'Synthetic Stage 7 hourly sub-daily interval window',
      dataOrigin: SYNTHETIC_ORIGIN,
    });
    schedules.push({
      id: extUuid('schedule', `${meter.meterCode}:daily-after`),
      meterId: meter.id,
      readingWindowMinutes: 1440,
      effectiveFrom: subDailyEnd,
      effectiveTo: null,
      reason: 'Reverts to Stage 3 baseline daily window (2026-11-24+)',
      dataOrigin: SYNTHETIC_ORIGIN,
    });

    const totalHours = 14 * 24;
    for (let h = 0; h < totalHours; h += 1) {
      const recordedAt = new Date(scheduleCutoff.getTime() + h * 3_600_000);
      const hourOfDay = recordedAt.getUTCHours();
      const isNight = hourOfDay < 4;
      const isPeak = hourOfDay >= 6 && hourOfDay <= 10;

      // Deterministic scenario injections on DMA-CHE-01:
      // - Day 11 (hours 264..265): 2 consecutive hour pressure drop (2.40 -> 1.48, 1.42 bar)
      // - Day 12 (hour 295): 1 isolated pressure dip (must NOT trigger)
      // - Day 12 (hours 289..290): night flow spike (01:00–02:00 UTC)
      // - Day 13 (hour 315): MISSING_INTERPOLATED quality flag
      // - Day 13 (hour 320): SUSPECT quality flag
      let qualityFlag: 'SIMULATED' | 'MISSING_INTERPOLATED' | 'SUSPECT' = SYNTHETIC_QUALITY_FLAG;
      if (h === 315) {
        qualityFlag = 'MISSING_INTERPOLATED';
      } else if (h === 320) {
        qualityFlag = 'SUSPECT';
      }

      const jitter = 0.96 + rng() * 0.08;
      let pressureNum = 2.4 * jitter;
      if (meter.meterType === 'PRESSURE_SENSOR') {
        if (h === 264) pressureNum = 1.48;
        if (h === 265) pressureNum = 1.42;
        if (h === 295) pressureNum = 1.51;
      }

      let flowNum: number | null = null;
      let volumeNum: number | null = null;
      if (meter.meterType === 'DMA_INLET') {
        flowNum = (isNight ? 18 : isPeak ? 58 : 42) * jitter;
        if (h === 289 || h === 290) {
          flowNum = 34.5 * jitter;
        }
        volumeNum = flowNum * 3.6;
      } else if (meter.meterType === 'DMA_OUTLET') {
        flowNum = (isNight ? 3.5 : isPeak ? 10 : 7) * jitter;
        volumeNum = flowNum * 3.6;
      }

      const flowRateLps = flowNum !== null ? flowNum.toFixed(4) : null;
      const volumeKl = volumeNum !== null ? volumeNum.toFixed(4) : null;
      const pressureBar = pressureNum.toFixed(3);

      subDailyTelemetry.push({
        id: extUuid('sub_daily_telemetry', `${meter.meterCode}:${recordedAt.toISOString()}`),
        meterId: meter.id,
        zoneId: meter.zoneId,
        recordedAt,
        flowRateLps,
        volumeKl,
        pressureBar,
        readingWindowMinutes: 60,
        dataOrigin: SYNTHETIC_ORIGIN,
        qualityFlag,
        externalEventId: null,
        payloadHash: computeTelemetryPayloadHash({
          meterId: meter.id,
          recordedAtIso: recordedAt.toISOString(),
          flowRateLps,
          volumeKl,
          pressureBar,
          readingWindowMinutes: 60,
          dataOrigin: SYNTHETIC_ORIGIN,
        }),
      });
    }
  }

  const checksumSha256 = crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        batchCode: WI_EXT_BATCH_CODE,
        consumption: consumption.length,
        balanceSnapshots: balanceSnapshots.length,
        schedules: schedules.length,
        subDailyTelemetry: subDailyTelemetry.length,
      }),
    )
    .digest('hex');

  return {
    batchId,
    batchCode: WI_EXT_BATCH_CODE,
    checksumSha256,
    consumption,
    balanceSnapshots,
    schedules,
    subDailyTelemetry,
  };
}

export async function runWaterIntelligenceSeedExtension() {
  const dataset = buildWaterIntelligenceSeedExtension();

  await withTransaction(async (tx) => {
    await tx
      .insert(dataProvenanceBatches)
      .values({
        id: dataset.batchId,
        batchCode: dataset.batchCode,
        dataOrigin: SYNTHETIC_ORIGIN,
        sourceName: 'NEERGUARD Stage 7 Water Intelligence Synthetic Extension',
        sourceDescription:
          'Additive synthetic dataset adding Sep–Oct 2026 monthly balances (completing 3 consecutive months alongside SYNTH-TN-DEMO-V1 Nov 2026) and 14 days of hourly DMA-CHE-01 telemetry.',
        isSynthetic: true,
        generatorVersion: WI_EXT_GENERATOR_VERSION,
        checksumSha256: dataset.checksumSha256,
      })
      .onConflictDoNothing();

    for (const sched of dataset.schedules) {
      await tx
        .insert(meterWindowSchedules)
        .values({
          ...sched,
          batchId: dataset.batchId,
        })
        .onConflictDoNothing();
    }

    for (const row of dataset.subDailyTelemetry) {
      await tx
        .insert(telemetryReadings)
        .values({
          ...row,
          batchId: dataset.batchId,
        })
        .onConflictDoNothing();
    }

    for (const cons of dataset.consumption) {
      await tx
        .insert(consumptionRecords)
        .values({
          ...cons,
          batchId: dataset.batchId,
        })
        .onConflictDoNothing();
    }

    for (const snap of dataset.balanceSnapshots) {
      await tx
        .insert(waterBalanceSnapshots)
        .values({
          id: snap.id,
          zoneId: snap.zoneId,
          periodStart: snap.periodStart,
          periodEnd: snap.periodEnd,
          calculationVersion: snap.result.calculationVersion,
          calculationBasis: snap.result.calculationBasis,
          sivInflowKl: snap.sivInflowKl,
          sivExportKl: snap.sivExportKl,
          systemInputVolumeKl: snap.result.sivKl.toFixed(3),
          billedAuthorisedKl: snap.result.billedAuthorisedKl.toFixed(3),
          unbilledAuthorisedKl: snap.result.unbilledAuthorisedKl.toFixed(3),
          authorisedConsumptionKl: snap.result.authorisedConsumptionKl.toFixed(3),
          nrwKl: snap.result.nrwKl.toFixed(3),
          nrwPct: snap.result.nrwPct === null ? null : snap.result.nrwPct.toFixed(2),
          ufwKl: snap.result.ufwKl.toFixed(3),
          ufwPct: snap.result.ufwPct === null ? null : snap.result.ufwPct.toFixed(2),
          apparentLossesEstKl: snap.result.apparentLosses.totalKl.toFixed(3),
          estimatedResidualRealLossKl: snap.result.estimatedResidualRealLossKl.toFixed(3),
          uncertaintyMarginKl: snap.result.uncertaintyMarginKl.toFixed(3),
          dataCompletenessPct: snap.result.dataCompletenessPct.toFixed(2),
          confidenceScore: snap.result.confidenceScore.toFixed(2),
          confidenceBand: snap.result.confidenceBand,
          diagnosticFlagsJson: snap.result.diagnosticFlags,
          assumptionsJson: snap.result.assumptions,
          dominantHypothesis: snap.result.dominantHypothesis,
          dataOrigin: SYNTHETIC_ORIGIN,
          batchId: dataset.batchId,
        })
        .onConflictDoNothing();
    }
  }, 'synthetic water intelligence seed extension');

  return {
    batchCode: dataset.batchCode,
    consumption: dataset.consumption.length,
    balanceSnapshots: dataset.balanceSnapshots.length,
    schedules: dataset.schedules.length,
    subDailyTelemetry: dataset.subDailyTelemetry.length,
  };
}
