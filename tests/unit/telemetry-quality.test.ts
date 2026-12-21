import { describe, expect, it } from 'vitest';
import {
  buildWindowSegments,
  computeAlignedExpectedSlots,
  evaluateTelemetryCompleteness,
  type QualityMeterInput,
  type QualityReadingInput,
} from '../../shared/telemetry-quality.ts';

function makeMeter(overrides: Partial<QualityMeterInput> = {}): QualityMeterInput {
  return {
    id: 'm-1',
    meterCode: 'MTR-1',
    meterType: 'DMA_INLET',
    zoneId: 'z-1',
    zoneCode: 'DMA-1',
    status: 'ACTIVE',
    installedAt: '2026-01-01',
    decommissionedAt: null,
    lastCalibratedAt: '2026-06-01',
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
    meterId: 'm-1',
    zoneId: 'z-1',
    recordedAt: new Date(recordedIso),
    readingWindowMinutes: 60,
    flowRateLps: 40,
    volumeKl: 144,
    pressureBar: 2.4,
    qualityFlag: 'VERIFIED',
    dataOrigin: 'SENSOR_IOT',
    ingestedAt: new Date(recordedIso),
    ...overrides,
  };
}

describe('UTC epoch-aligned telemetry slot calculations (Part A2 & Part C)', () => {
  it('Example 1: 60-min meter over full UTC day produces 24 aligned slots', () => {
    const res = computeAlignedExpectedSlots(
      Date.parse('2026-11-01T00:00:00.000Z'),
      Date.parse('2026-11-02T00:00:00.000Z'),
      60,
    );
    expect(res.slotStartsMs.length).toBe(24);
    expect(res.partialBoundaryExcludedMinutes).toBe(0);
  });

  it('Example 2: 60-min meter 10:30–15:30 UTC produces 4 full slots + 60 excluded boundary mins', () => {
    const res = computeAlignedExpectedSlots(
      Date.parse('2026-11-01T10:30:00.000Z'),
      Date.parse('2026-11-01T15:30:00.000Z'),
      60,
    );
    expect(res.slotStartsMs.length).toBe(4);
    expect(res.partialBoundaryExcludedMinutes).toBe(60);
  });

  it('Example 3: 1440-min daily meter over 7 days produces 7 slots', () => {
    const res = computeAlignedExpectedSlots(
      Date.parse('2026-11-01T00:00:00.000Z'),
      Date.parse('2026-11-08T00:00:00.000Z'),
      1440,
    );
    expect(res.slotStartsMs.length).toBe(7);
  });

  it('Example 4: schedule transition 1440 -> 60 min yields 2 + 24 = 26 slots and flags window mismatch', () => {
    const res = evaluateTelemetryCompleteness({
      periodStartUtc: new Date('2026-11-01T00:00:00.000Z'),
      periodEndUtc: new Date('2026-11-04T00:00:00.000Z'),
      meters: [makeMeter()],
      schedules: [
        {
          meterId: 'm-1',
          readingWindowMinutes: 1440,
          effectiveFrom: new Date('2026-11-01T00:00:00.000Z'),
          effectiveTo: new Date('2026-11-03T00:00:00.000Z'),
        },
        {
          meterId: 'm-1',
          readingWindowMinutes: 60,
          effectiveFrom: new Date('2026-11-03T00:00:00.000Z'),
          effectiveTo: new Date('2026-11-04T00:00:00.000Z'),
        },
      ],
      readings: [
        makeReading('r1', '2026-11-01T00:00:00.000Z', { readingWindowMinutes: 1440 }),
        makeReading('r2', '2026-11-02T00:00:00.000Z', { readingWindowMinutes: 1440 }),
        makeReading('r-mismatch', '2026-11-03T00:00:00.000Z', { readingWindowMinutes: 1440 }),
      ],
    });
    expect(res.summary.totalExpectedSlots).toBe(26);
    expect(res.summary.totalObservedValidSlots).toBe(2);
    expect(res.summary.windowMismatchCount).toBe(1);
    expect(res.meters[0].warnings).toContain('TELEMETRY_WINDOW_MISMATCH');
  });

  it('includes FAULTY meter in total completeness denominator while excluding from active denominator', () => {
    const res = evaluateTelemetryCompleteness({
      periodStartUtc: new Date('2026-11-01T00:00:00.000Z'),
      periodEndUtc: new Date('2026-11-03T00:00:00.000Z'),
      meters: [
        makeMeter({ id: 'm-active', meterCode: 'A', status: 'ACTIVE' }),
        makeMeter({ id: 'm-faulty', meterCode: 'F', status: 'FAULTY' }),
      ],
      schedules: [],
      defaultWindowMinutes: 1440,
      readings: [
        makeReading('r1', '2026-11-01T00:00:00.000Z', { meterId: 'm-active', readingWindowMinutes: 1440 }),
        makeReading('r2', '2026-11-02T00:00:00.000Z', { meterId: 'm-active', readingWindowMinutes: 1440 }),
      ],
    });
    expect(res.summary.activeMeterCompletenessPct).toBe(100);
    expect(res.summary.totalCompletenessPct).toBe(50);
    expect(res.summary.faultyMeterCount).toBe(1);
  });

  it('separates MISSING_INTERPOLATED, SUSPECT, duplicates, and returns null on zero expected slots', () => {
    const quality = evaluateTelemetryCompleteness({
      periodStartUtc: new Date('2026-11-01T00:00:00.000Z'),
      periodEndUtc: new Date('2026-11-04T00:00:00.000Z'),
      meters: [makeMeter()],
      schedules: [],
      defaultWindowMinutes: 1440,
      readings: [
        makeReading('r1a', '2026-11-01T00:00:00.000Z', { readingWindowMinutes: 1440 }),
        makeReading('r1b', '2026-11-01T00:00:00.000Z', { readingWindowMinutes: 1440, qualityFlag: 'PROVISIONAL' }),
        makeReading('r2', '2026-11-02T00:00:00.000Z', { readingWindowMinutes: 1440, qualityFlag: 'MISSING_INTERPOLATED' }),
        makeReading('r3', '2026-11-03T00:00:00.000Z', { readingWindowMinutes: 1440, qualityFlag: 'SUSPECT' }),
      ],
    });
    expect(quality.summary.totalObservedValidSlots).toBe(1);
    expect(quality.summary.duplicateSlotCount).toBe(1);
    expect(quality.summary.interpolatedSlotCount).toBe(1);
    expect(quality.summary.suspectSlotCount).toBe(1);

    const zeroExpected = evaluateTelemetryCompleteness({
      periodStartUtc: new Date('2026-11-01T00:00:00.000Z'),
      periodEndUtc: new Date('2026-11-02T00:00:00.000Z'),
      meters: [makeMeter({ installedAt: '2026-12-01' })],
      schedules: [],
      readings: [],
    });
    expect(zeroExpected.summary.totalCompletenessPct).toBeNull();
    expect(zeroExpected.summary.activeMeterCompletenessPct).toBeNull();
    expect(zeroExpected.summary.notYetInstalledMeterCount).toBe(1);
  });
});

describe('Correction E — buildWindowSegments schedule conflict & integrity checks', () => {
  const startMs = Date.parse('2026-11-01T00:00:00.000Z');
  const endMs = Date.parse('2026-11-04T00:00:00.000Z');

  it('handles valid adjacent UTC half-open schedules cleanly without issues', () => {
    const res = buildWindowSegments({
      meterId: 'm-1',
      effectiveStartMs: startMs,
      effectiveEndMs: endMs,
      schedules: [
        {
          meterId: 'm-1',
          readingWindowMinutes: 1440,
          effectiveFrom: new Date('2026-11-01T00:00:00.000Z'),
          effectiveTo: new Date('2026-11-02T00:00:00.000Z'),
        },
        {
          meterId: 'm-1',
          readingWindowMinutes: 60,
          effectiveFrom: new Date('2026-11-02T00:00:00.000Z'),
          effectiveTo: new Date('2026-11-04T00:00:00.000Z'),
        },
      ],
      readings: [],
      defaultWindowMinutes: 1440,
    });
    expect(res.hasOverlapConflict).toBe(false);
    expect(res.issues).toHaveLength(0);
    expect(res.segments).toHaveLength(2);
    expect(res.segments[0]).toMatchObject({ windowMinutes: 1440, conflicted: false, assumedDefault: false });
    expect(res.segments[1]).toMatchObject({ windowMinutes: 60, conflicted: false, assumedDefault: false });
  });

  it('detects overlapping schedules explicitly, preserves non-overlapping segments, and suppresses completeness', () => {
    const quality = evaluateTelemetryCompleteness({
      periodStartUtc: new Date('2026-11-01T00:00:00.000Z'),
      periodEndUtc: new Date('2026-11-04T00:00:00.000Z'),
      meters: [makeMeter()],
      schedules: [
        {
          meterId: 'm-1',
          readingWindowMinutes: 1440,
          effectiveFrom: new Date('2026-11-01T00:00:00.000Z'),
          effectiveTo: new Date('2026-11-03T00:00:00.000Z'),
        },
        {
          meterId: 'm-1',
          readingWindowMinutes: 60,
          effectiveFrom: new Date('2026-11-02T00:00:00.000Z'),
          effectiveTo: new Date('2026-11-04T00:00:00.000Z'),
        },
      ],
      readings: [makeReading('r1', '2026-11-01T00:00:00.000Z', { readingWindowMinutes: 1440 })],
    });

    expect(quality.scheduleIssues?.some((i) => i.code === 'SCHEDULE_OVERLAP_CONFLICT')).toBe(true);
    expect(quality.meters[0].warnings).toContain('SCHEDULE_OVERLAP_CONFLICT');
    // Completeness suppressed rather than emitting a falsely precise percentage
    expect(quality.meters[0].completenessPct).toBeNull();
    expect(quality.meters[0].includedInTotal).toBe(false);
    expect(quality.meters[0].includedInActive).toBe(false);
    // Valid non-overlapping segments still contribute 1 (day 1 daily) + 24 (day 3 hourly) = 25 expected
    expect(quality.meters[0].expectedSlots).toBe(25);
  });

  it('reports gaps between schedules and supports open-ended schedules', () => {
    const gapRes = buildWindowSegments({
      meterId: 'm-1',
      effectiveStartMs: startMs,
      effectiveEndMs: endMs,
      schedules: [
        {
          meterId: 'm-1',
          readingWindowMinutes: 60,
          effectiveFrom: new Date('2026-11-01T00:00:00.000Z'),
          effectiveTo: new Date('2026-11-02T00:00:00.000Z'),
        },
        {
          meterId: 'm-1',
          readingWindowMinutes: 60,
          effectiveFrom: new Date('2026-11-03T00:00:00.000Z'),
          effectiveTo: null, // open-ended
        },
      ],
      readings: [],
      defaultWindowMinutes: 1440,
    });
    expect(gapRes.hasOverlapConflict).toBe(false);
    expect(gapRes.issues.some((i) => i.code === 'SCHEDULE_GAP_DETECTED')).toBe(true);
    expect(gapRes.segments).toHaveLength(3);
    expect(gapRes.segments[1]).toMatchObject({ assumedDefault: true, conflicted: false });
    expect(gapRes.segments[2]).toMatchObject({ windowMinutes: 60, assumedDefault: false, endMs });
  });

  it('reports invalid schedule ranges, non-positive windows, and missing schedules explicitly', () => {
    const invalidRes = buildWindowSegments({
      meterId: 'm-1',
      effectiveStartMs: startMs,
      effectiveEndMs: endMs,
      schedules: [
        {
          meterId: 'm-1',
          readingWindowMinutes: 60,
          effectiveFrom: new Date('2026-11-02T00:00:00.000Z'),
          effectiveTo: new Date('2026-11-02T00:00:00.000Z'),
        },
        {
          meterId: 'm-1',
          readingWindowMinutes: 0,
          effectiveFrom: new Date('2026-11-01T00:00:00.000Z'),
          effectiveTo: null,
        },
      ],
      readings: [],
      defaultWindowMinutes: 1440,
    });
    expect(invalidRes.issues.some((i) => i.code === 'INVALID_SCHEDULE_RANGE')).toBe(true);
    expect(invalidRes.issues.some((i) => i.code === 'INVALID_SCHEDULE_WINDOW')).toBe(true);
    expect(invalidRes.issues.some((i) => i.code === 'MISSING_SCHEDULE')).toBe(true);

    const missingRes = buildWindowSegments({
      meterId: 'm-1',
      effectiveStartMs: startMs,
      effectiveEndMs: endMs,
      schedules: [],
      readings: [],
      defaultWindowMinutes: 1440,
    });
    expect(missingRes.issues.some((i) => i.code === 'MISSING_SCHEDULE')).toBe(true);
    expect(missingRes.segments[0].assumedDefault).toBe(true);
  });
});

describe('Correction F — billing telemetry coverage from eligible physical observations only', () => {
  it('excludes MISSING_INTERPOLATED, SUSPECT, FAULTY, out-of-lifecycle, and cross-origin readings from coverage', () => {
    const quality = evaluateTelemetryCompleteness({
      periodStartUtc: new Date('2026-11-01T00:00:00.000Z'),
      periodEndUtc: new Date('2026-11-06T00:00:00.000Z'),
      meters: [
        makeMeter({ id: 'm-ok', meterCode: 'OK', installedAt: '2026-11-01', status: 'ACTIVE' }),
        makeMeter({ id: 'm-faulty', meterCode: 'FLT', installedAt: '2026-11-01', status: 'FAULTY' }),
        makeMeter({
          id: 'm-dec',
          meterCode: 'DEC',
          installedAt: '2026-11-01',
          status: 'DECOMMISSIONED',
          decommissionedAt: new Date('2026-11-03T00:00:00.000Z'),
        }),
      ],
      schedules: [],
      billingPeriods: [
        {
          zoneId: 'z-1',
          zoneCode: 'DMA-1',
          periodStart: '2026-11-01',
          periodEnd: '2026-11-05',
          dataOrigin: 'SENSOR_IOT',
        },
      ],
      readings: [
        // Day 1: valid physical observation
        makeReading('r-d1', '2026-11-01T00:00:00.000Z', { meterId: 'm-ok', readingWindowMinutes: 1440 }),
        // Day 2: ONLY interpolated reading -> NOT covered
        makeReading('r-d2', '2026-11-02T00:00:00.000Z', {
          meterId: 'm-ok',
          readingWindowMinutes: 1440,
          qualityFlag: 'MISSING_INTERPOLATED',
        }),
        // Day 3: ONLY suspect reading -> NOT covered
        makeReading('r-d3', '2026-11-03T00:00:00.000Z', {
          meterId: 'm-ok',
          readingWindowMinutes: 1440,
          qualityFlag: 'SUSPECT',
        }),
        // Day 4: ONLY faulty meter reading + post-decommission reading -> NOT covered
        makeReading('r-d4-flt', '2026-11-04T00:00:00.000Z', {
          meterId: 'm-faulty',
          readingWindowMinutes: 1440,
        }),
        makeReading('r-d4-dec', '2026-11-04T00:00:00.000Z', {
          meterId: 'm-dec',
          readingWindowMinutes: 1440,
        }),
        // Day 5: wrong data origin -> ignored for SENSOR_IOT billing period
        makeReading('r-d5-syn', '2026-11-05T00:00:00.000Z', {
          meterId: 'm-ok',
          readingWindowMinutes: 1440,
          dataOrigin: 'SYNTHETIC_DEMO',
        }),
      ],
    });

    expect(quality.billingTelemetryMismatches).toHaveLength(1);
    const mm = quality.billingTelemetryMismatches[0];
    expect(mm.mismatchType).toBe('PARTIAL_COVERAGE');
    expect(mm.telemetryStart).toBe('2026-11-01');
    expect(mm.telemetryEnd).toBe('2026-11-01');
    expect(mm.missingDaysCount).toBe(4);
    expect(mm.invalidOnlyDayCount).toBe(3); // Days 2, 3, 4
    expect(mm.noDataDayCount).toBe(1); // Day 5 had no SENSOR_IOT reading at all
    expect(mm.invalidObservationCount).toBe(4);
  });

  it('distinguishes INVALID_ONLY from NO_TELEMETRY when zero valid physical days exist', () => {
    const res = evaluateTelemetryCompleteness({
      periodStartUtc: new Date('2026-11-01T00:00:00.000Z'),
      periodEndUtc: new Date('2026-11-03T00:00:00.000Z'),
      meters: [makeMeter({ id: 'm-1' })],
      schedules: [],
      billingPeriods: [
        { zoneId: 'z-1', zoneCode: 'DMA-1', periodStart: '2026-11-01', periodEnd: '2026-11-02' },
        { zoneId: 'z-empty', zoneCode: 'DMA-EMPTY', periodStart: '2026-11-01', periodEnd: '2026-11-02' },
      ],
      readings: [
        makeReading('r-interp', '2026-11-01T00:00:00.000Z', {
          readingWindowMinutes: 1440,
          qualityFlag: 'MISSING_INTERPOLATED',
        }),
      ],
    });

    const invalidOnly = res.billingTelemetryMismatches.find((m) => m.zoneId === 'z-1');
    const noTelemetry = res.billingTelemetryMismatches.find((m) => m.zoneId === 'z-empty');
    expect(invalidOnly?.mismatchType).toBe('INVALID_ONLY');
    expect(invalidOnly?.invalidObservationCount).toBe(1);
    expect(invalidOnly?.telemetryStart).toBeNull();
    expect(noTelemetry?.mismatchType).toBe('NO_TELEMETRY');
    expect(noTelemetry?.invalidObservationCount).toBe(0);
    expect(res.summary.missingMeasurementPeriods).toBe(1);
  });
});
