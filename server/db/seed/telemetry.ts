import { computeTelemetryPayloadHash } from '../utils/telemetry-hash.ts';
import {
  SEED_ANCHOR_DATE,
  SEED_BALANCE_PERIOD_END,
  SEED_BALANCE_PERIOD_START,
  SYNTHETIC_ORIGIN,
  SYNTHETIC_QUALITY_FLAG,
  createSeededRandom,
  deterministicUuid,
} from './constants.ts';
import { SEED_METERS } from './meters.ts';
import { SEED_ZONES } from './zones.ts';

export interface SeedTelemetryRow {
  id: string;
  meterId: string;
  zoneId: string;
  recordedAt: Date;
  flowRateLps: string | null;
  volumeKl: string | null;
  pressureBar: string | null;
  readingWindowMinutes: number;
  dataOrigin: typeof SYNTHETIC_ORIGIN;
  qualityFlag: typeof SYNTHETIC_QUALITY_FLAG;
  externalEventId: null;
  payloadHash: string;
}

export interface SeedConsumptionRow {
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
}

const DAYS_TO_SEED = 7;

export function buildSeedTelemetry(): SeedTelemetryRow[] {
  const rng = createSeededRandom(20261201);
  const anchorMs = new Date(SEED_ANCHOR_DATE).getTime();
  const rows: SeedTelemetryRow[] = [];

  for (const meter of SEED_METERS) {
    for (let dayOffset = 0; dayOffset < DAYS_TO_SEED; dayOffset += 1) {
      const recordedAt = new Date(anchorMs - (DAYS_TO_SEED - dayOffset) * 86_400_000);
      const key = `${meter.meterCode}:${recordedAt.toISOString()}`;

      const jitter = 0.92 + rng() * 0.16;
      const isInlet = meter.meterType === 'DMA_INLET';
      const isOutlet = meter.meterType === 'DMA_OUTLET';

      const flowRateLps =
        meter.meterType === 'PRESSURE_SENSOR'
          ? null
          : ((isInlet ? 42 : 7) * jitter).toFixed(4);
      const volumeKl =
        meter.meterType === 'PRESSURE_SENSOR'
          ? null
          : ((isInlet ? 3600 : isOutlet ? 350 : 0) * jitter).toFixed(4);
      const pressureBar = (2.1 + rng() * 0.6).toFixed(3);

      rows.push({
        id: deterministicUuid('telemetry', key),
        meterId: meter.id,
        zoneId: meter.zoneId,
        recordedAt,
        flowRateLps,
        volumeKl,
        pressureBar,
        readingWindowMinutes: 1440,
        dataOrigin: SYNTHETIC_ORIGIN,
        qualityFlag: SYNTHETIC_QUALITY_FLAG,
        externalEventId: null,
        payloadHash: computeTelemetryPayloadHash({
          meterId: meter.id,
          recordedAtIso: recordedAt.toISOString(),
          flowRateLps,
          volumeKl,
          pressureBar,
          readingWindowMinutes: 1440,
          dataOrigin: SYNTHETIC_ORIGIN,
        }),
      });
    }
  }

  return rows;
}

/**
 * Representative 30-day consumption profiles designed to exercise distinct
 * diagnostic hypotheses (residual leak suspect, unmetered authorized,
 * billing lag, and meter calibration uncertainty).
 */
export const SEED_CONSUMPTION: readonly SeedConsumptionRow[] = SEED_ZONES.map((zone) => {
  const baseMap: Record<
    string,
    {
      billedMetered: number;
      billedUnmetered: number;
      unbilledMetered: number;
      unbilledUnmetered: number;
      billingLag: number;
      uncertaintyPct: number;
    }
  > = {
    'DMA-CHE-01': { billedMetered: 82000, billedUnmetered: 9000, unbilledMetered: 2000, unbilledUnmetered: 3500, billingLag: 1500, uncertaintyPct: 3 },
    'DMA-CHE-02': { billedMetered: 92000, billedUnmetered: 4500, unbilledMetered: 1500, unbilledUnmetered: 2000, billingLag: 800, uncertaintyPct: 2.5 },
    'DMA-CBE-01': { billedMetered: 65000, billedUnmetered: 6000, unbilledMetered: 1200, unbilledUnmetered: 6500, billingLag: 500, uncertaintyPct: 3.5 },
    'DMA-MDU-01': { billedMetered: 58000, billedUnmetered: 14000, unbilledMetered: 1000, unbilledUnmetered: 3000, billingLag: 7200, uncertaintyPct: 5 },
    'DMA-TRY-01': { billedMetered: 63000, billedUnmetered: 8000, unbilledMetered: 1000, unbilledUnmetered: 2500, billingLag: 1000, uncertaintyPct: 7 },
  };

  const profile = baseMap[zone.code];
  return {
    id: deterministicUuid('consumption', `${zone.code}:${SEED_BALANCE_PERIOD_START}`),
    zoneId: zone.id,
    periodStart: SEED_BALANCE_PERIOD_START,
    periodEnd: SEED_BALANCE_PERIOD_END,
    billedMeteredKl: profile.billedMetered.toFixed(3),
    billedUnmeteredKl: profile.billedUnmetered.toFixed(3),
    unbilledMeteredKl: profile.unbilledMetered.toFixed(3),
    unbilledUnmeteredKl: profile.unbilledUnmetered.toFixed(3),
    billingLagAdjustmentKl: profile.billingLag.toFixed(3),
    estimationUncertaintyPct: profile.uncertaintyPct.toFixed(2),
    dataOrigin: SYNTHETIC_ORIGIN,
    qualityFlag: SYNTHETIC_QUALITY_FLAG,
  };
});
