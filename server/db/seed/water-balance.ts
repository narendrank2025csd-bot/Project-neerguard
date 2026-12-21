import { calculateWaterBalance, type WaterBalanceResult } from '../../../shared/water-balance.ts';
import {
  SEED_BALANCE_PERIOD_END,
  SEED_BALANCE_PERIOD_START,
  deterministicUuid,
} from './constants.ts';
import { SEED_CONSUMPTION } from './telemetry.ts';
import { SEED_ZONES } from './zones.ts';

export interface SeedWaterBalanceRow {
  id: string;
  zoneId: string;
  periodStart: string;
  periodEnd: string;
  sivInflowKl: string;
  sivExportKl: string;
  result: WaterBalanceResult;
}

const ZONE_SIV_INPUTS: Record<
  string,
  {
    inletKl: number;
    exportKl: number;
    inletUncPct: number;
    meterUnderRegPct: number;
    unauthorisedKl: number;
    dataErrorKl: number;
    observedIntervals: number;
  }
> = {
  // Chennai Royapuram: excess residual beyond uncertainty -> candidate physical leakage investigation
  'DMA-CHE-01': { inletKl: 156000, exportKl: 12000, inletUncPct: 2, meterUnderRegPct: 2.5, unauthorisedKl: 2200, dataErrorKl: 500, observedIntervals: 720 },
  // Chennai Teynampet: healthy balance within uncertainty margin
  'DMA-CHE-02': { inletKl: 112000, exportKl: 6000, inletUncPct: 2, meterUnderRegPct: 1.5, unauthorisedKl: 800, dataErrorKl: 200, observedIntervals: 720 },
  // Coimbatore RS Puram: notable authorized unmetered standpost component
  'DMA-CBE-01': { inletKl: 95000, exportKl: 5000, inletUncPct: 2.5, meterUnderRegPct: 2, unauthorisedKl: 1200, dataErrorKl: 400, observedIntervals: 700 },
  // Madurai KK Nagar: billing-lag discrepancy + aging meter drift
  'DMA-MDU-01': { inletKl: 108000, exportKl: 6000, inletUncPct: 3, meterUnderRegPct: 4, unauthorisedKl: 2000, dataErrorKl: 1200, observedIntervals: 690 },
  // Tiruchirappalli Srirangam: calibration-due bulk meter creating wide uncertainty band
  'DMA-TRY-01': { inletKl: 89000, exportKl: 7000, inletUncPct: 6.5, meterUnderRegPct: 3, unauthorisedKl: 900, dataErrorKl: 300, observedIntervals: 480 },
};

/**
 * Reuses the authoritative shared IWA water-balance engine directly.
 * Zero duplicated accounting formulas inside seed scripts.
 */
export function buildSeedWaterBalanceSnapshots(): SeedWaterBalanceRow[] {
  return SEED_ZONES.map((zone) => {
    const consumption = SEED_CONSUMPTION.find((c) => c.zoneId === zone.id);
    if (!consumption) {
      throw new Error(`Missing synthetic consumption profile for zone ${zone.code}`);
    }
    const siv = ZONE_SIV_INPUTS[zone.code];
    const result = calculateWaterBalance({
      periodDays: 30,
      inletVolumeKl: siv.inletKl,
      exportVolumeKl: siv.exportKl,
      inletUncertaintyPct: siv.inletUncPct,
      exportUncertaintyPct: 2,
      billedMeteredKl: Number(consumption.billedMeteredKl),
      billedUnmeteredKl: Number(consumption.billedUnmeteredKl),
      unbilledMeteredKl: Number(consumption.unbilledMeteredKl),
      unbilledUnmeteredKl: Number(consumption.unbilledUnmeteredKl),
      billingLagAdjustmentKl: Number(consumption.billingLagAdjustmentKl),
      consumptionUncertaintyPct: Number(consumption.estimationUncertaintyPct),
      meterUnderRegistrationPct: siv.meterUnderRegPct,
      estimatedUnauthorisedKl: siv.unauthorisedKl,
      dataHandlingErrorKl: siv.dataErrorKl,
      observedIntervals: siv.observedIntervals,
      expectedIntervals: 720,
    });

    return {
      id: deterministicUuid('balance_snapshot', `${zone.code}:${SEED_BALANCE_PERIOD_START}:${result.calculationVersion}`),
      zoneId: zone.id,
      periodStart: SEED_BALANCE_PERIOD_START,
      periodEnd: SEED_BALANCE_PERIOD_END,
      sivInflowKl: siv.inletKl.toFixed(3),
      sivExportKl: siv.exportKl.toFixed(3),
      result,
    };
  });
}
