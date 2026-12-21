import { describe, expect, it } from 'vitest';
import {
  prepareZoneRecomputeInputs,
  type RecomputeMeterInput,
} from '../../server/db/repositories/water-intelligence.repository.ts';
import type { QualityReadingInput } from '../../shared/telemetry-quality.ts';
import { calculateWaterBalance } from '../../shared/water-balance.ts';

function makeMeter(overrides: Partial<RecomputeMeterInput> = {}): RecomputeMeterInput {
  return {
    id: 'm-in',
    meterCode: 'MTR-DMA-1-IN',
    meterType: 'DMA_INLET',
    zoneId: 'z-1',
    zoneCode: 'DMA-1',
    status: 'ACTIVE',
    installedAt: '2026-01-01',
    decommissionedAt: null,
    lastCalibratedAt: '2026-06-01',
    uncertaintyPct: '2.00',
    ...overrides,
  };
}

function makeReading(
  id: string,
  recordedIso: string,
  overrides: Partial<QualityReadingInput> = {},
): QualityReadingInput {
  return {
    id,
    meterId: 'm-in',
    zoneId: 'z-1',
    recordedAt: new Date(recordedIso),
    readingWindowMinutes: 1440,
    flowRateLps: 50,
    volumeKl: 1000,
    pressureBar: 2.2,
    qualityFlag: 'VERIFIED',
    dataOrigin: 'SENSOR_IOT',
    ingestedAt: new Date(recordedIso),
    ...overrides,
  };
}

describe('Correction A — prepareZoneRecomputeInputs (water-balance recomputation integrity)', () => {
  it('deduplicates duplicate slot readings and excludes MISSING_INTERPOLATED and SUSPECT from SIV totals', () => {
    const prep = prepareZoneRecomputeInputs({
      periodStart: '2026-11-01',
      periodEnd: '2026-11-03',
      effectiveOrigin: 'SENSOR_IOT',
      hasConsumption: true,
      consumptionUncertaintyPctRaw: '3.00',
      meters: [makeMeter({ uncertaintyPct: '6.50' }), makeMeter({ id: 'm-out', meterCode: 'MTR-OUT', meterType: 'DMA_OUTLET', uncertaintyPct: '2.50' })],
      schedules: [],
      readings: [
        // Day 1: two duplicate valid readings -> VERIFIED wins once (1000 kL, NOT 1999)
        makeReading('r1-prov', '2026-11-01T00:00:00.000Z', { volumeKl: 999, qualityFlag: 'PROVISIONAL', ingestedAt: new Date('2026-11-01T01:00:00.000Z') }),
        makeReading('r1-ver', '2026-11-01T00:00:00.000Z', { volumeKl: 1000, qualityFlag: 'VERIFIED', ingestedAt: new Date('2026-11-01T02:00:00.000Z') }),
        // Day 2: interpolated -> excluded
        makeReading('r2-interp', '2026-11-02T00:00:00.000Z', { volumeKl: 1000, qualityFlag: 'MISSING_INTERPOLATED' }),
        // Day 3: suspect -> excluded
        makeReading('r3-sus', '2026-11-03T00:00:00.000Z', { volumeKl: 1000, qualityFlag: 'SUSPECT' }),
        // Export meter day 1 valid
        makeReading('r1-out', '2026-11-01T00:00:00.000Z', { meterId: 'm-out', volumeKl: 100, qualityFlag: 'VERIFIED' }),
      ],
    });

    expect(prep.kind).toBe('READY');
    if (prep.kind !== 'READY') return;
    expect(prep.inletKl).toBe(1000);
    expect(prep.exportKl).toBe(100);
    expect(prep.inletUncertaintyPct).toBe(6.5);
    expect(prep.exportUncertaintyPct).toBe(2.5);
    expect(prep.consumptionUncertaintyPct).toBe(3);
    expect(prep.expectedIntervals).toBe(6); // 2 active meters x 3 days
    expect(prep.observedIntervals).toBe(2); // 1 valid inlet + 1 valid export
    expect(prep.duplicateSlotCount).toBe(1);
    expect(prep.sivDiagnosticFlags).toContain('DUPLICATE_SLOTS_DEDUPLICATED');
  });

  it('uses real meter uncertainty_pct so higher uncertainty reduces confidence score and widens uncertainty margin', () => {
    const lowUncPrep = prepareZoneRecomputeInputs({
      periodStart: '2026-11-01',
      periodEnd: '2026-11-01',
      effectiveOrigin: 'SENSOR_IOT',
      hasConsumption: true,
      consumptionUncertaintyPctRaw: '3.00',
      meters: [makeMeter({ uncertaintyPct: '2.00' })],
      schedules: [],
      readings: [makeReading('r1', '2026-11-01T00:00:00.000Z', { volumeKl: 10000 })],
    });
    const highUncPrep = prepareZoneRecomputeInputs({
      periodStart: '2026-11-01',
      periodEnd: '2026-11-01',
      effectiveOrigin: 'SENSOR_IOT',
      hasConsumption: true,
      consumptionUncertaintyPctRaw: '3.00',
      meters: [makeMeter({ uncertaintyPct: '6.50' })],
      schedules: [],
      readings: [makeReading('r1', '2026-11-01T00:00:00.000Z', { volumeKl: 10000 })],
    });

    expect(lowUncPrep.kind).toBe('READY');
    expect(highUncPrep.kind).toBe('READY');
    if (lowUncPrep.kind !== 'READY' || highUncPrep.kind !== 'READY') return;

    const lowWb = calculateWaterBalance({
      periodDays: 1,
      inletVolumeKl: lowUncPrep.inletKl,
      exportVolumeKl: lowUncPrep.exportKl,
      inletUncertaintyPct: lowUncPrep.inletUncertaintyPct,
      exportUncertaintyPct: lowUncPrep.exportUncertaintyPct,
      billedMeteredKl: 6000,
      billedUnmeteredKl: 0,
      unbilledMeteredKl: 0,
      unbilledUnmeteredKl: 0,
      billingLagAdjustmentKl: 0,
      consumptionUncertaintyPct: lowUncPrep.consumptionUncertaintyPct,
      meterUnderRegistrationPct: 0,
      estimatedUnauthorisedKl: 0,
      dataHandlingErrorKl: 0,
      observedIntervals: lowUncPrep.observedIntervals,
      expectedIntervals: lowUncPrep.expectedIntervals,
    });
    const highWb = calculateWaterBalance({
      periodDays: 1,
      inletVolumeKl: highUncPrep.inletKl,
      exportVolumeKl: highUncPrep.exportKl,
      inletUncertaintyPct: highUncPrep.inletUncertaintyPct,
      exportUncertaintyPct: highUncPrep.exportUncertaintyPct,
      billedMeteredKl: 6000,
      billedUnmeteredKl: 0,
      unbilledMeteredKl: 0,
      unbilledUnmeteredKl: 0,
      billingLagAdjustmentKl: 0,
      consumptionUncertaintyPct: highUncPrep.consumptionUncertaintyPct,
      meterUnderRegistrationPct: 0,
      estimatedUnauthorisedKl: 0,
      dataHandlingErrorKl: 0,
      observedIntervals: highUncPrep.observedIntervals,
      expectedIntervals: highUncPrep.expectedIntervals,
    });

    expect(highWb.uncertaintyMarginKl).toBeGreaterThan(lowWb.uncertaintyMarginKl);
    expect(highWb.confidenceScore).toBeLessThan(lowWb.confidenceScore);
  });

  it('rejects missing or invalid meter and consumption uncertainty explicitly instead of defaulting to 2%', () => {
    const missingMeterUnc = prepareZoneRecomputeInputs({
      periodStart: '2026-11-01',
      periodEnd: '2026-11-01',
      effectiveOrigin: 'SENSOR_IOT',
      hasConsumption: true,
      consumptionUncertaintyPctRaw: '3.00',
      meters: [makeMeter({ uncertaintyPct: null })],
      schedules: [],
      readings: [makeReading('r1', '2026-11-01T00:00:00.000Z', { volumeKl: 1000 })],
    });
    expect(missingMeterUnc.kind).toBe('SKIPPED_MISSING_DATA');
    if (missingMeterUnc.kind === 'SKIPPED_MISSING_DATA') {
      expect(missingMeterUnc.diagnosticFlags).toContain('MISSING_METER_UNCERTAINTY');
    }

    const missingConsUnc = prepareZoneRecomputeInputs({
      periodStart: '2026-11-01',
      periodEnd: '2026-11-01',
      effectiveOrigin: 'SENSOR_IOT',
      hasConsumption: true,
      consumptionUncertaintyPctRaw: null,
      meters: [makeMeter({ uncertaintyPct: '2.00' })],
      schedules: [],
      readings: [makeReading('r1', '2026-11-01T00:00:00.000Z', { volumeKl: 1000 })],
    });
    expect(missingConsUnc.kind).toBe('SKIPPED_MISSING_DATA');
    if (missingConsUnc.kind === 'SKIPPED_MISSING_DATA') {
      expect(missingConsUnc.diagnosticFlags).toContain('MISSING_CONSUMPTION_UNCERTAINTY');
    }
  });

  it('supports multiple reading windows, zero-reading active meters, and decommissioned meter boundaries', () => {
    const prep = prepareZoneRecomputeInputs({
      periodStart: '2026-11-01',
      periodEnd: '2026-11-03',
      effectiveOrigin: 'SENSOR_IOT',
      hasConsumption: true,
      consumptionUncertaintyPctRaw: '3.00',
      meters: [
        makeMeter({ id: 'm-in', uncertaintyPct: '2.00' }),
        // Zero-reading active export meter MUST be counted in expected denominator
        makeMeter({ id: 'm-zero', meterCode: 'MTR-ZERO', meterType: 'DMA_OUTLET', uncertaintyPct: '2.50' }),
        // Decommissioned after Day 1 -> contributes only 1 expected slot (Day 1)
        makeMeter({
          id: 'm-dec',
          meterCode: 'MTR-DEC',
          meterType: 'DMA_OUTLET',
          status: 'DECOMMISSIONED',
          decommissionedAt: new Date('2026-11-02T00:00:00.000Z'),
          uncertaintyPct: '2.50',
        }),
      ],
      schedules: [
        {
          meterId: 'm-in',
          readingWindowMinutes: 1440,
          effectiveFrom: new Date('2026-11-01T00:00:00.000Z'),
          effectiveTo: new Date('2026-11-03T00:00:00.000Z'),
        },
        {
          meterId: 'm-in',
          readingWindowMinutes: 60,
          effectiveFrom: new Date('2026-11-03T00:00:00.000Z'),
          effectiveTo: new Date('2026-11-04T00:00:00.000Z'),
        },
      ],
      readings: [
        makeReading('r1', '2026-11-01T00:00:00.000Z', { volumeKl: 1000 }),
        makeReading('r2', '2026-11-02T00:00:00.000Z', { volumeKl: 1000 }),
        // Post-decommission reading must be excluded
        makeReading('r-dec-late', '2026-11-03T00:00:00.000Z', { meterId: 'm-dec', volumeKl: 500 }),
        makeReading('r-dec-ok', '2026-11-01T00:00:00.000Z', { meterId: 'm-dec', volumeKl: 200 }),
      ],
    });

    expect(prep.kind).toBe('READY');
    if (prep.kind !== 'READY') return;
    // m-in: 2 daily + 24 hourly = 26; m-zero: 3 daily; DECOMMISSIONED m-dec excluded from total denominator => 29
    expect(prep.expectedIntervals).toBe(29);
    // m-in: 2 valid; m-zero: 0 => 2 observed valid slots in total denominator
    expect(prep.observedIntervals).toBe(2);
    expect(prep.inletKl).toBe(2000);
    expect(prep.exportKl).toBe(200); // pre-decommission 200 kL kept; post-decommission 500 kL excluded
  });

  it('rejects mixed data origins and overlapping schedule conflicts with CONFLICT', () => {
    const mixedOrigin = prepareZoneRecomputeInputs({
      periodStart: '2026-11-01',
      periodEnd: '2026-11-02',
      hasConsumption: true,
      consumptionUncertaintyPctRaw: '3.00',
      meters: [makeMeter()],
      schedules: [],
      readings: [
        makeReading('r1', '2026-11-01T00:00:00.000Z', { dataOrigin: 'SENSOR_IOT' }),
        makeReading('r2', '2026-11-02T00:00:00.000Z', { dataOrigin: 'SYNTHETIC_DEMO' }),
      ],
    });
    expect(mixedOrigin.kind).toBe('CONFLICT');
    if (mixedOrigin.kind === 'CONFLICT') {
      expect(mixedOrigin.diagnosticFlags).toContain('DATA_ORIGIN_CONFLICT');
    }

    const overlap = prepareZoneRecomputeInputs({
      periodStart: '2026-11-01',
      periodEnd: '2026-11-03',
      effectiveOrigin: 'SENSOR_IOT',
      hasConsumption: true,
      consumptionUncertaintyPctRaw: '3.00',
      meters: [makeMeter()],
      schedules: [
        { meterId: 'm-in', readingWindowMinutes: 1440, effectiveFrom: new Date('2026-11-01T00:00:00.000Z'), effectiveTo: new Date('2026-11-03T00:00:00.000Z') },
        { meterId: 'm-in', readingWindowMinutes: 60, effectiveFrom: new Date('2026-11-02T00:00:00.000Z'), effectiveTo: new Date('2026-11-04T00:00:00.000Z') },
      ],
      readings: [makeReading('r1', '2026-11-01T00:00:00.000Z')],
    });
    expect(overlap.kind).toBe('CONFLICT');
    if (overlap.kind === 'CONFLICT') {
      expect(overlap.diagnosticFlags).toContain('SCHEDULE_OVERLAP_CONFLICT');
    }
  });

  it('excludes FAULTY meter readings from physical SIV totals while keeping its expected slots in denominator', () => {
    const prep = prepareZoneRecomputeInputs({
      periodStart: '2026-11-01',
      periodEnd: '2026-11-02',
      effectiveOrigin: 'SENSOR_IOT',
      hasConsumption: true,
      consumptionUncertaintyPctRaw: '3.00',
      meters: [
        makeMeter({ id: 'm-in', uncertaintyPct: '2.00' }),
        makeMeter({ id: 'm-flt', meterCode: 'MTR-FLT', meterType: 'DMA_OUTLET', status: 'FAULTY', uncertaintyPct: '2.50' }),
      ],
      schedules: [],
      readings: [
        makeReading('r1', '2026-11-01T00:00:00.000Z', { volumeKl: 1000 }),
        makeReading('r2', '2026-11-02T00:00:00.000Z', { volumeKl: 1000 }),
        makeReading('rf1', '2026-11-01T00:00:00.000Z', { meterId: 'm-flt', volumeKl: 400 }),
      ],
    });
    expect(prep.kind).toBe('READY');
    if (prep.kind !== 'READY') return;
    expect(prep.inletKl).toBe(2000);
    expect(prep.exportKl).toBe(0);
    expect(prep.expectedIntervals).toBe(4);
    expect(prep.sivDiagnosticFlags).toContain('FAULTY_METER_EXCLUDED_FROM_SIV');
  });
});
