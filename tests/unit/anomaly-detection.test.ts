import { describe, expect, it } from 'vitest';
import {
  buildAnomalyDedupKey,
  evaluateBalanceAnomalyRules,
  evaluateFlowAnomalyRules,
  evaluatePressureDropRule,
  isInNightFlowWindowIst,
  NIGHT_FLOW_CONFIG,
  percentile,
  type FlowSeriesPoint,
  type PressureSeriesPoint,
} from '../../shared/anomaly-detection.ts';

function makePressureSeries(
  values: (number | null)[],
  startIso = '2026-11-01T00:00:00.000Z',
  flag: PressureSeriesPoint['qualityFlag'] = 'VERIFIED',
  readingWindowMinutes = 60,
): PressureSeriesPoint[] {
  const start = Date.parse(startIso);
  return values.map((v, i) => ({
    recordedAt: new Date(start + i * readingWindowMinutes * 60_000),
    pressureBar: v,
    readingWindowMinutes,
    qualityFlag: flag,
  }));
}

/**
 * Generates hourly points aligned cleanly to 01:00–04:00 IST ([20:00Z, 21:00Z, 22:00Z]).
 * Each UTC night starting `baseDateIso` produces 3 night samples:
 *   20:00Z = 01:30 IST, 21:00Z = 02:30 IST, 22:00Z = 03:30 IST.
 */
function makeNightHourlyPoints(
  dates: readonly string[],
  flowRateLps: number,
  overrideAt?: (date: string, hourUtc: number) => Partial<FlowSeriesPoint>,
): FlowSeriesPoint[] {
  const points: FlowSeriesPoint[] = [];
  for (const date of dates) {
    for (const hourUtc of [20, 21, 22]) {
      const iso = `${date}T${String(hourUtc).padStart(2, '0')}:00:00.000Z`;
      const base: FlowSeriesPoint = {
        recordedAt: new Date(iso),
        flowRateLps,
        volumeKl: flowRateLps * 3.6,
        readingWindowMinutes: 60,
        qualityFlag: 'VERIFIED',
      };
      points.push({ ...base, ...(overrideAt ? overrideAt(date, hourUtc) : {}) });
    }
  }
  return points;
}

function makeDateRange(startDateIso: string, days: number): string[] {
  const startMs = Date.parse(`${startDateIso}T00:00:00.000Z`);
  return Array.from({ length: days }, (_, i) =>
    new Date(startMs + i * 86_400_000).toISOString().slice(0, 10),
  );
}

/**
 * Generates daytime hourly points in [06:00, 20:00] IST:
 *   04:00Z = 09:30 IST, 08:00Z = 13:30 IST.
 */
function makeDayHourlyPoints(
  dates: readonly string[],
  flowRateLps: number,
  hoursUtc: readonly number[] = [4, 8],
): FlowSeriesPoint[] {
  const points: FlowSeriesPoint[] = [];
  for (const date of dates) {
    for (const hourUtc of hoursUtc) {
      points.push({
        recordedAt: new Date(`${date}T${String(hourUtc).padStart(2, '0')}:00:00.000Z`),
        flowRateLps,
        volumeKl: flowRateLps * 3.6,
        readingWindowMinutes: 60,
        qualityFlag: 'VERIFIED',
      });
    }
  }
  return points;
}

describe('Corrected Stage 7 PRESSURE_DROP rule (Part B — all 5 worked examples)', () => {
  const healthyBaseline = makePressureSeries([2.34, 2.46, 2.4, 2.38, 2.44, 2.32, 2.4, 2.46, 2.35, 2.42]);

  it('Example 1 & 5: healthy baseline with 2 consecutive dips triggers PRESSURE_DROP (isConfirmedLeak=false)', () => {
    const res = evaluatePressureDropRule({
      zoneId: 'z1',
      zoneCode: 'DMA-1',
      meterId: 'm1',
      meterCode: 'PRS-1',
      sensorStatus: 'ACTIVE',
      baselinePoints: healthyBaseline,
      observationPoints: makePressureSeries([1.5, 1.45], '2026-11-02T00:00:00.000Z'),
      dataOrigin: 'SENSOR_IOT',
    });
    expect(res.signals.length).toBe(1);
    expect(res.signals[0].ruleType).toBe('PRESSURE_DROP');
    expect(res.signals[0].isConfirmedLeak).toBe(false);
    expect(res.signals[0].status).toBe('NEW');
  });

  it('Example 2: low baseline (< 0.5 bar) staying flat does NOT falsely trigger', () => {
    const res = evaluatePressureDropRule({
      zoneId: 'z1',
      zoneCode: 'DMA-1',
      meterId: 'm1',
      meterCode: 'PRS-1',
      sensorStatus: 'ACTIVE',
      baselinePoints: makePressureSeries([0.33, 0.35, 0.37, 0.35, 0.34, 0.36, 0.35]),
      observationPoints: makePressureSeries([0.35, 0.35], '2026-11-02T00:00:00.000Z'),
      dataOrigin: 'SENSOR_IOT',
    });
    expect(res.signals.length).toBe(0);
    expect(res.warnings.some((w) => w.code === 'CHRONIC_LOW_PRESSURE_CONTEXT')).toBe(true);
  });

  it('Example 3: rising pressure from low baseline does NOT trigger', () => {
    const res = evaluatePressureDropRule({
      zoneId: 'z1',
      zoneCode: 'DMA-1',
      meterId: 'm1',
      meterCode: 'PRS-1',
      sensorStatus: 'ACTIVE',
      baselinePoints: makePressureSeries([0.33, 0.35, 0.37, 0.35, 0.34, 0.36, 0.35]),
      observationPoints: makePressureSeries([0.45, 0.46], '2026-11-02T00:00:00.000Z'),
      dataOrigin: 'SENSOR_IOT',
    });
    expect(res.signals.length).toBe(0);
  });

  it('Example 4: single isolated dip followed by recovery does NOT trigger', () => {
    const res = evaluatePressureDropRule({
      zoneId: 'z1',
      zoneCode: 'DMA-1',
      meterId: 'm1',
      meterCode: 'PRS-1',
      sensorStatus: 'ACTIVE',
      baselinePoints: healthyBaseline,
      observationPoints: makePressureSeries([1.5, 2.35], '2026-11-02T00:00:00.000Z'),
      dataOrigin: 'SENSOR_IOT',
    });
    expect(res.signals.length).toBe(0);
  });

  it('breaks consecutive streak on MISSING_INTERPOLATED or SUSPECT readings', () => {
    const obs = [
      { recordedAt: new Date('2026-11-02T00:00:00.000Z'), pressureBar: 1.5, readingWindowMinutes: 60, qualityFlag: 'VERIFIED' as const },
      { recordedAt: new Date('2026-11-02T01:00:00.000Z'), pressureBar: 1.4, readingWindowMinutes: 60, qualityFlag: 'MISSING_INTERPOLATED' as const },
      { recordedAt: new Date('2026-11-02T02:00:00.000Z'), pressureBar: 1.45, readingWindowMinutes: 60, qualityFlag: 'VERIFIED' as const },
      { recordedAt: new Date('2026-11-02T03:00:00.000Z'), pressureBar: 1.4, readingWindowMinutes: 60, qualityFlag: 'SUSPECT' as const },
      { recordedAt: new Date('2026-11-02T04:00:00.000Z'), pressureBar: 1.42, readingWindowMinutes: 60, qualityFlag: 'VERIFIED' as const },
    ];
    const res = evaluatePressureDropRule({
      zoneId: 'z1',
      zoneCode: 'DMA-1',
      meterId: 'm1',
      meterCode: 'PRS-1',
      sensorStatus: 'ACTIVE',
      baselinePoints: healthyBaseline,
      observationPoints: obs,
      dataOrigin: 'SENSOR_IOT',
    });
    expect(res.signals.length).toBe(0);
  });

  it('suppresses FAULTY sensors, caps CALIBRATION_DUE at MEDIUM, and cross-tags FLOW_DECREASE without suppressing', () => {
    const faulty = evaluatePressureDropRule({
      zoneId: 'z1',
      zoneCode: 'DMA-1',
      meterId: 'm1',
      meterCode: 'PRS-1',
      sensorStatus: 'FAULTY',
      baselinePoints: healthyBaseline,
      observationPoints: makePressureSeries([0.8, 0.7], '2026-11-02T00:00:00.000Z'),
      dataOrigin: 'SENSOR_IOT',
    });
    expect(faulty.signals.length).toBe(0);
    expect(faulty.warnings[0].code).toBe('SENSOR_FAULTY_EXCLUDED');

    const calDue = evaluatePressureDropRule({
      zoneId: 'z1',
      zoneCode: 'DMA-1',
      meterId: 'm1',
      meterCode: 'PRS-1',
      sensorStatus: 'CALIBRATION_DUE',
      baselinePoints: healthyBaseline,
      observationPoints: makePressureSeries([0.8, 0.7], '2026-11-02T00:00:00.000Z'),
      dataOrigin: 'SENSOR_IOT',
      flowDecreaseActiveWindows: [
        {
          startMs: Date.parse('2026-11-02T00:00:00.000Z'),
          endMs: Date.parse('2026-11-02T01:00:00.000Z'),
        },
      ],
    });
    expect(calDue.signals.length).toBe(1);
    expect(calDue.signals[0].severity).toBe('MEDIUM');
    expect(calDue.signals[0].sensorCalibrationWarning).toBe(true);
    expect(calDue.signals[0].corroboratedSignals).toContain('FLOW_DECREASE');
  });
});

describe('Correction B — NIGHT_FLOW_SPIKE (approved 14-night P20 MNF specification)', () => {
  // 14 consecutive baseline nights: 2026-10-18..2026-10-31 UTC 20:00–22:00Z (= 2026-10-19..2026-11-01 IST 01:30–03:30)
  const baselineNights14 = makeDateRange('2026-10-18', 14);
  const fullDayContext: FlowSeriesPoint[] = [
    {
      recordedAt: new Date('2026-10-17T08:00:00.000Z'),
      flowRateLps: 45,
      volumeKl: 162,
      readingWindowMinutes: 60,
      qualityFlag: 'VERIFIED',
    },
  ];
  const nightBaseline14 = [...fullDayContext, ...makeNightHourlyPoints(baselineNights14, 18)];

  it('classifies 01:00–04:00 IST half-open window accurately and computes P20 accurately', () => {
    expect(NIGHT_FLOW_CONFIG.baselineLookbackNights).toBe(14);
    expect(NIGHT_FLOW_CONFIG.minConsecutiveNights).toBe(2);
    expect(NIGHT_FLOW_CONFIG.p20MultiplierThreshold).toBe(1.3);
    expect(NIGHT_FLOW_CONFIG.zScoreThreshold).toBe(2.5);

    expect(isInNightFlowWindowIst(new Date('2026-11-01T19:00:00.000Z'))).toBe(false); // 00:30 IST
    expect(isInNightFlowWindowIst(new Date('2026-11-01T19:30:00.000Z'))).toBe(true); // 01:00 IST
    expect(isInNightFlowWindowIst(new Date('2026-11-01T20:00:00.000Z'))).toBe(true); // 01:30 IST
    expect(isInNightFlowWindowIst(new Date('2026-11-01T22:00:00.000Z'))).toBe(true); // 03:30 IST
    expect(isInNightFlowWindowIst(new Date('2026-11-01T22:30:00.000Z'))).toBe(false); // 04:00 IST
    expect(isInNightFlowWindowIst(new Date('2026-11-01T02:00:00.000Z'))).toBe(false); // 07:30 IST

    // Type-7 P20 for 14 skewed values [10,10,10, 20 x 11]: idx = 0.2 * 13 = 2.6 -> 10 + 0.6 * 10 = 16
    expect(percentile([20, 20, 20, 10, 20, 20, 10, 20, 20, 20, 10, 20, 20, 20], 20)).toBeCloseTo(16, 6);
  });

  it('does NOT trigger on 2 hourly spikes within a single night or on 2 non-consecutive nights', () => {
    // All 3 hours spiked on a single night (only 1 breaching calendar night)
    const singleNightObs = makeNightHourlyPoints(['2026-11-01'], 36);
    const singleNightRes = evaluateFlowAnomalyRules({
      zoneId: 'z1',
      zoneCode: 'DMA-1',
      meterId: 'm1',
      meterCode: 'IN-1',
      meterStatus: 'ACTIVE',
      baselinePoints: nightBaseline14,
      observationPoints: singleNightObs,
      dataOrigin: 'SENSOR_IOT',
    });
    expect(singleNightRes.signals.filter((s) => s.ruleType === 'NIGHT_FLOW_SPIKE')).toHaveLength(0);

    // 2 breaching nights separated by a normal night (Nov 1 & Nov 3 spike; Nov 2 normal)
    const nonConsecutiveObs = [
      ...makeNightHourlyPoints(['2026-11-01'], 36),
      ...makeNightHourlyPoints(['2026-11-02'], 18),
      ...makeNightHourlyPoints(['2026-11-03'], 36),
    ];
    const nonConsecRes = evaluateFlowAnomalyRules({
      zoneId: 'z1',
      zoneCode: 'DMA-1',
      meterId: 'm1',
      meterCode: 'IN-1',
      meterStatus: 'ACTIVE',
      baselinePoints: nightBaseline14,
      observationPoints: nonConsecutiveObs,
      dataOrigin: 'SENSOR_IOT',
    });
    expect(nonConsecRes.signals.filter((s) => s.ruleType === 'NIGHT_FLOW_SPIKE')).toHaveLength(0);

    // 2 breaching nights separated by a missing night (Nov 1 & Nov 3 only)
    const missingMiddleObs = [
      ...makeNightHourlyPoints(['2026-11-01'], 36),
      ...makeNightHourlyPoints(['2026-11-03'], 36),
    ];
    const missingMiddleRes = evaluateFlowAnomalyRules({
      zoneId: 'z1',
      zoneCode: 'DMA-1',
      meterId: 'm1',
      meterCode: 'IN-1',
      meterStatus: 'ACTIVE',
      baselinePoints: nightBaseline14,
      observationPoints: missingMiddleObs,
      dataOrigin: 'SENSOR_IOT',
    });
    expect(missingMiddleRes.signals.filter((s) => s.ruleType === 'NIGHT_FLOW_SPIKE')).toHaveLength(0);
  });

  it('triggers on 2 consecutive calendar nights exceeding 1.3×P20 and z-score >= 2.5 with night-only baseline bounds', () => {
    // Skewed 14-night baseline: 3 nights at 10 L/s, 11 nights at 20 L/s -> P20 = 16 L/s (median = 20 L/s)
    // 1.3 * P20 = 20.8 L/s (whereas 1.3 * median = 26.0 L/s)
    const skewedBaseline = baselineNights14.flatMap((date, idx) =>
      makeNightHourlyPoints([date], idx < 3 ? 10 : 20),
    );
    // 24.0 L/s exceeds 1.3 * P20 (20.8) and z >= 2.5, even though it is only +20% above median (20)
    const obs = makeNightHourlyPoints(['2026-11-01', '2026-11-02'], 24);
    const res = evaluateFlowAnomalyRules({
      zoneId: 'z1',
      zoneCode: 'DMA-1',
      meterId: 'm1',
      meterCode: 'IN-1',
      meterStatus: 'ACTIVE',
      baselinePoints: [...fullDayContext, ...skewedBaseline],
      observationPoints: obs,
      dataOrigin: 'SENSOR_IOT',
    });
    const mnf = res.signals.find((s) => s.ruleType === 'NIGHT_FLOW_SPIKE');
    expect(mnf).toBeDefined();
    expect(mnf?.isConfirmedLeak).toBe(false);
    expect(mnf?.status).toBe('NEW');
    expect(mnf?.calculationBasis).toBe('MODEL_ESTIMATE');
    expect(mnf?.baselineValue).toBe(16);
    expect(mnf?.observedValue).toBe(24);
    // Must report night-only baseline bounds, NOT the 2026-10-17T08:00Z daytime reading
    expect(mnf?.baselineWindowStart).toBe('2026-10-18T20:00:00.000Z');
    expect(mnf?.baselineWindowEnd).toBe('2026-10-31T22:00:00.000Z');
  });

  it('enforces strict > 1.3×P20 boundary and z-score >= 2.5 threshold', () => {
    // Baseline 20 L/s -> P20 = 20, 1.3 * P20 = 26.0 exactly
    const flatBase20 = makeNightHourlyPoints(baselineNights14, 20);
    const exactBoundary = evaluateFlowAnomalyRules({
      zoneId: 'z1',
      zoneCode: 'DMA-1',
      meterId: 'm1',
      meterCode: 'IN-1',
      meterStatus: 'ACTIVE',
      baselinePoints: flatBase20,
      observationPoints: makeNightHourlyPoints(['2026-11-01', '2026-11-02'], 26.0),
      dataOrigin: 'SENSOR_IOT',
    });
    expect(exactBoundary.signals.filter((s) => s.ruleType === 'NIGHT_FLOW_SPIKE')).toHaveLength(0);

    const justAbove = evaluateFlowAnomalyRules({
      zoneId: 'z1',
      zoneCode: 'DMA-1',
      meterId: 'm1',
      meterCode: 'IN-1',
      meterStatus: 'ACTIVE',
      baselinePoints: flatBase20,
      observationPoints: makeNightHourlyPoints(['2026-11-01', '2026-11-02'], 26.1),
      dataOrigin: 'SENSOR_IOT',
    });
    expect(justAbove.signals.filter((s) => s.ruleType === 'NIGHT_FLOW_SPIKE')).toHaveLength(1);

    // Wide-dispersion baseline: P20 = 14.6, 1.3*P20 = 18.98, median = 20, MAD = 6, robustSigma ≈ 8.90
    // Observe 22.0 L/s (> 1.3*P20, but z ≈ 0.83 < 2.5) -> must NOT trigger
    const wideValues = [10, 12, 14, 15, 16, 17, 18, 22, 24, 26, 28, 30, 32, 34];
    const wideBaseline = baselineNights14.flatMap((date, idx) =>
      makeNightHourlyPoints([date], wideValues[idx]),
    );
    const lowZRes = evaluateFlowAnomalyRules({
      zoneId: 'z1',
      zoneCode: 'DMA-1',
      meterId: 'm1',
      meterCode: 'IN-1',
      meterStatus: 'ACTIVE',
      baselinePoints: wideBaseline,
      observationPoints: makeNightHourlyPoints(['2026-11-01', '2026-11-02'], 22),
      dataOrigin: 'SENSOR_IOT',
    });
    expect(lowZRes.signals.filter((s) => s.ruleType === 'NIGHT_FLOW_SPIKE')).toHaveLength(0);
  });

  it('suppresses NIGHT_FLOW_SPIKE for <14 valid baseline nights, daily-only telemetry, and scheduled interruptions', () => {
    // 6 raw night samples (2 nights < 14) -> INSUFFICIENT_NIGHT_BASELINE
    const twoNightBase = [
      ...Array.from({ length: 6 }, (_, i) => ({
        recordedAt: new Date(Date.parse('2026-10-30T08:00:00.000Z') + i * 3_600_000),
        flowRateLps: 40,
        volumeKl: 144,
        readingWindowMinutes: 60,
        qualityFlag: 'VERIFIED' as const,
      })),
      ...makeNightHourlyPoints(['2026-10-30', '2026-10-31'], 18),
    ];
    const twoNightRes = evaluateFlowAnomalyRules({
      zoneId: 'z1',
      zoneCode: 'DMA-1',
      meterId: 'm1',
      meterCode: 'IN-1',
      meterStatus: 'ACTIVE',
      baselinePoints: twoNightBase,
      observationPoints: makeNightHourlyPoints(['2026-11-01', '2026-11-02'], 38),
      dataOrigin: 'SENSOR_IOT',
    });
    expect(twoNightRes.signals.filter((s) => s.ruleType === 'NIGHT_FLOW_SPIKE')).toHaveLength(0);
    expect(twoNightRes.warnings.some((w) => w.code === 'INSUFFICIENT_NIGHT_BASELINE')).toBe(true);

    // 13 valid nights (< 14)
    const thirteenNightRes = evaluateFlowAnomalyRules({
      zoneId: 'z1',
      zoneCode: 'DMA-1',
      meterId: 'm1',
      meterCode: 'IN-1',
      meterStatus: 'ACTIVE',
      baselinePoints: makeNightHourlyPoints(makeDateRange('2026-10-19', 13), 18),
      observationPoints: makeNightHourlyPoints(['2026-11-01', '2026-11-02'], 38),
      dataOrigin: 'SENSOR_IOT',
    });
    expect(thirteenNightRes.signals.filter((s) => s.ruleType === 'NIGHT_FLOW_SPIKE')).toHaveLength(0);
    expect(thirteenNightRes.warnings.some((w) => w.code === 'INSUFFICIENT_NIGHT_BASELINE')).toBe(true);

    // 14 nights with 1 baseline night interrupted -> only 13 valid nights -> suppressed
    const interruptedBaselineRes = evaluateFlowAnomalyRules({
      zoneId: 'z1',
      zoneCode: 'DMA-1',
      meterId: 'm1',
      meterCode: 'IN-1',
      meterStatus: 'ACTIVE',
      baselinePoints: nightBaseline14,
      observationPoints: makeNightHourlyPoints(['2026-11-01', '2026-11-02'], 38),
      scheduledInterruptionWindows: [
        {
          startMs: Date.parse('2026-10-25T19:30:00.000Z'),
          endMs: Date.parse('2026-10-25T22:30:00.000Z'),
        },
      ],
      dataOrigin: 'SENSOR_IOT',
    });
    expect(interruptedBaselineRes.signals.filter((s) => s.ruleType === 'NIGHT_FLOW_SPIKE')).toHaveLength(0);
    expect(interruptedBaselineRes.warnings.some((w) => w.code === 'INSUFFICIENT_NIGHT_BASELINE')).toBe(true);

    // Daily-only telemetry
    const dailyBase = Array.from({ length: 14 }, (_, i) => ({
      recordedAt: new Date(Date.parse('2026-10-18T00:00:00.000Z') + i * 86_400_000),
      flowRateLps: 40,
      volumeKl: 3456,
      readingWindowMinutes: 1440,
      qualityFlag: 'VERIFIED' as const,
    }));
    const dailyRes = evaluateFlowAnomalyRules({
      zoneId: 'z1',
      zoneCode: 'DMA-1',
      meterId: 'm1',
      meterCode: 'IN-1',
      meterStatus: 'ACTIVE',
      baselinePoints: dailyBase,
      observationPoints: [
        { recordedAt: new Date('2026-11-01T00:00:00.000Z'), flowRateLps: 80, volumeKl: 6912, readingWindowMinutes: 1440, qualityFlag: 'VERIFIED' },
        { recordedAt: new Date('2026-11-02T00:00:00.000Z'), flowRateLps: 80, volumeKl: 6912, readingWindowMinutes: 1440, qualityFlag: 'VERIFIED' },
      ],
      dataOrigin: 'SENSOR_IOT',
    });
    expect(dailyRes.signals.filter((s) => s.ruleType === 'NIGHT_FLOW_SPIKE')).toHaveLength(0);
    expect(dailyRes.warnings.some((w) => w.code === 'NIGHT_FLOW_REQUIRES_SUB_DAILY')).toBe(true);

    // Scheduled supply interruption during one of the 2 observation nights
    const interruptedObsRes = evaluateFlowAnomalyRules({
      zoneId: 'z1',
      zoneCode: 'DMA-1',
      meterId: 'm1',
      meterCode: 'IN-1',
      meterStatus: 'ACTIVE',
      baselinePoints: nightBaseline14,
      observationPoints: makeNightHourlyPoints(['2026-11-01', '2026-11-02'], 40),
      scheduledInterruptionWindows: [
        {
          startMs: Date.parse('2026-11-02T19:30:00.000Z'),
          endMs: Date.parse('2026-11-02T22:30:00.000Z'),
        },
      ],
      dataOrigin: 'SENSOR_IOT',
    });
    expect(interruptedObsRes.signals.filter((s) => s.ruleType === 'NIGHT_FLOW_SPIKE')).toHaveLength(0);
    expect(interruptedObsRes.warnings.some((w) => w.code === 'NIGHT_FLOW_SCHEDULED_INTERRUPTION')).toBe(true);
  });

  it('excludes invalid/suspect readings from baseline and observation MNF and warns on missing slots', () => {
    const partialWithInvalid: FlowSeriesPoint[] = [
      { recordedAt: new Date('2026-11-01T20:00:00.000Z'), flowRateLps: 38, volumeKl: 136.8, readingWindowMinutes: 60, qualityFlag: 'VERIFIED' },
      { recordedAt: new Date('2026-11-01T21:00:00.000Z'), flowRateLps: 39, volumeKl: 140.4, readingWindowMinutes: 60, qualityFlag: 'SUSPECT' },
      // 22:00Z missing completely
    ];
    const partialRes = evaluateFlowAnomalyRules({
      zoneId: 'z1',
      zoneCode: 'DMA-1',
      meterId: 'm1',
      meterCode: 'IN-1',
      meterStatus: 'ACTIVE',
      baselinePoints: nightBaseline14,
      observationPoints: partialWithInvalid,
      dataOrigin: 'SENSOR_IOT',
    });
    expect(partialRes.signals.filter((s) => s.ruleType === 'NIGHT_FLOW_SPIKE')).toHaveLength(0);
    expect(partialRes.warnings.some((w) => w.code === 'NIGHT_FLOW_INVALID_READINGS_EXCLUDED')).toBe(true);
    expect(partialRes.warnings.some((w) => w.code === 'MISSING_NIGHT_OBSERVATIONS')).toBe(true);

    // Baseline SUSPECT low reading must NOT contaminate P20, and obs SUSPECT low reading must NOT mask spike
    const contaminatedBaseline = makeNightHourlyPoints(baselineNights14, 18, (date, hour) =>
      date === '2026-10-20' && hour === 21 ? { flowRateLps: 2, volumeKl: 7.2, qualityFlag: 'SUSPECT' } : {},
    );
    const obsWithSuspectLow = makeNightHourlyPoints(['2026-11-01', '2026-11-02'], 36, (date, hour) =>
      date === '2026-11-01' && hour === 21 ? { flowRateLps: 12, volumeKl: 43.2, qualityFlag: 'SUSPECT' } : {},
    );
    const cleanRes = evaluateFlowAnomalyRules({
      zoneId: 'z1',
      zoneCode: 'DMA-1',
      meterId: 'm1',
      meterCode: 'IN-1',
      meterStatus: 'ACTIVE',
      baselinePoints: contaminatedBaseline,
      observationPoints: obsWithSuspectLow,
      dataOrigin: 'SENSOR_IOT',
    });
    const mnf = cleanRes.signals.find((s) => s.ruleType === 'NIGHT_FLOW_SPIKE');
    expect(mnf).toBeDefined();
    expect(mnf?.baselineValue).toBe(18);
    expect(mnf?.observedValue).toBe(36);
    expect(cleanRes.warnings.some((w) => w.code === 'NIGHT_FLOW_INVALID_READINGS_EXCLUDED')).toBe(true);
  });

  it('excludes current observation nights from their own 14-night baseline', () => {
    const obs = makeNightHourlyPoints(['2026-11-01', '2026-11-02'], 36);
    // Deliberately leak current observation spikes into baselinePoints
    const pollutedBaseline = [...nightBaseline14, ...obs];
    const res = evaluateFlowAnomalyRules({
      zoneId: 'z1',
      zoneCode: 'DMA-1',
      meterId: 'm1',
      meterCode: 'IN-1',
      meterStatus: 'ACTIVE',
      baselinePoints: pollutedBaseline,
      observationPoints: obs,
      dataOrigin: 'SENSOR_IOT',
    });
    const mnf = res.signals.find((s) => s.ruleType === 'NIGHT_FLOW_SPIKE');
    expect(mnf).toBeDefined();
    expect(mnf?.baselineValue).toBe(18);
    expect(mnf?.baselineWindowStart).toBe('2026-10-18T20:00:00.000Z');
    expect(mnf?.baselineWindowEnd).toBe('2026-10-31T22:00:00.000Z');
  });

  it('downgrades DEMAND_PATTERN_SHIFT severity and confidence when supply-schedule context is unavailable', () => {
    const basePoints = [
      ...makeDayHourlyPoints(baselineNights14, 40),
      ...makeNightHourlyPoints(baselineNights14, 18),
    ];
    const obsDates = ['2026-11-01', '2026-11-02'];
    const obsPoints = [
      ...makeDayHourlyPoints(obsDates, 40),
      ...makeNightHourlyPoints(obsDates, 32), // night/day ratio jumps from 45% to 80% (+77.8%)
    ];

    const noScheduleRes = evaluateFlowAnomalyRules({
      zoneId: 'z1',
      zoneCode: 'DMA-1',
      meterId: 'm1',
      meterCode: 'IN-1',
      meterStatus: 'ACTIVE',
      baselinePoints: basePoints,
      observationPoints: obsPoints,
      dataOrigin: 'SENSOR_IOT',
    });
    const downgraded = noScheduleRes.signals.find((s) => s.ruleType === 'DEMAND_PATTERN_SHIFT');
    expect(downgraded).toBeDefined();
    expect(downgraded?.isConfirmedLeak).toBe(false);
    expect(downgraded?.severity).toBe('LOW');
    expect(downgraded?.confidenceScore).toBeLessThanOrEqual(45);
    expect(downgraded?.confidenceBand).toBe('LOW');
    expect(
      noScheduleRes.warnings.some(
        (w) => w.code === 'DEMAND_PATTERN_SHIFT_SCHEDULE_CONTEXT_MISSING',
      ),
    ).toBe(true);

    const withScheduleRes = evaluateFlowAnomalyRules({
      zoneId: 'z1',
      zoneCode: 'DMA-1',
      meterId: 'm1',
      meterCode: 'IN-1',
      meterStatus: 'ACTIVE',
      baselinePoints: basePoints,
      observationPoints: obsPoints,
      scheduledInterruptionWindows: [],
      dataOrigin: 'SENSOR_IOT',
    });
    const withSchedule = withScheduleRes.signals.find((s) => s.ruleType === 'DEMAND_PATTERN_SHIFT');
    expect(withSchedule).toBeDefined();
    expect(withSchedule?.isConfirmedLeak).toBe(false);
    expect(withSchedule?.severity).not.toBe('LOW');
    expect(withSchedule?.confidenceScore).toBeGreaterThan(45);
    expect(
      withScheduleRes.warnings.some(
        (w) => w.code === 'DEMAND_PATTERN_SHIFT_SCHEDULE_CONTEXT_MISSING',
      ),
    ).toBe(false);
  });
});

describe('Correction C — daily-normalised, uncertainty-aware CONSUMPTION_DEVIATION', () => {
  it('treats 30-day vs 31-day periods with identical daily rate as 0% deviation', () => {
    const signals = evaluateBalanceAnomalyRules({
      zoneId: 'z1',
      zoneCode: 'DMA-1',
      periodStart: '2026-10-01',
      periodEnd: '2026-10-31', // 31 days -> 93,000 / 31 = 3,000 kL/day
      ufwKl: 1000,
      estimatedResidualRealLossKl: 500,
      uncertaintyMarginKl: 3000,
      authorisedConsumptionKl: 93000,
      historicalPeriods: [
        { periodStart: '2026-08-01', periodEnd: '2026-08-31', authorisedConsumptionKl: 93000, uncertaintyMarginKl: 3000, dataCompletenessPct: 95, dataOrigin: 'SENSOR_IOT' },
        { periodStart: '2026-09-01', periodEnd: '2026-09-30', authorisedConsumptionKl: 90000, uncertaintyMarginKl: 3000, dataCompletenessPct: 95, dataOrigin: 'SENSOR_IOT' },
      ],
      dataCompletenessPct: 95,
      dataOrigin: 'SENSOR_IOT',
    });
    expect(signals.filter((s) => s.ruleType === 'CONSUMPTION_DEVIATION')).toHaveLength(0);
  });

  it('detects genuine daily-rate increases and decreases in kL/day exceeding uncertainty', () => {
    const prior = [
      { periodStart: '2026-08-01', periodEnd: '2026-08-31', authorisedConsumptionKl: 93000, uncertaintyMarginKl: 3100, dataCompletenessPct: 95, dataOrigin: 'SYNTHETIC_DEMO' as const },
      { periodStart: '2026-09-01', periodEnd: '2026-09-30', authorisedConsumptionKl: 90000, uncertaintyMarginKl: 3000, dataCompletenessPct: 95, dataOrigin: 'SYNTHETIC_DEMO' as const },
    ];
    const inc = evaluateBalanceAnomalyRules({
      zoneId: 'z1',
      zoneCode: 'DMA-1',
      periodStart: '2026-11-01',
      periodEnd: '2026-11-30', // 30 days -> 4,500 kL/day (+50%)
      ufwKl: 45000,
      estimatedResidualRealLossKl: -1200,
      uncertaintyMarginKl: 3000,
      authorisedConsumptionKl: 135000,
      historicalPeriods: prior,
      dataCompletenessPct: 95,
      dataOrigin: 'SYNTHETIC_DEMO',
    });
    const incSig = inc.find((s) => s.ruleType === 'CONSUMPTION_DEVIATION');
    expect(incSig).toBeDefined();
    expect(incSig?.unit).toBe('kL/day');
    expect(incSig?.observedValue).toBe(4500);
    expect(incSig?.baselineValue).toBe(3000);
    expect(incSig?.deltaPct).toBe(50);
    expect(inc.some((s) => s.ruleType === 'MASS_BALANCE_GAP')).toBe(true);
    expect(inc.every((s) => s.isConfirmedLeak === false)).toBe(true);

    const dec = evaluateBalanceAnomalyRules({
      zoneId: 'z1',
      zoneCode: 'DMA-1',
      periodStart: '2026-11-01',
      periodEnd: '2026-11-30', // 30 days -> 2,000 kL/day (-33.33%)
      ufwKl: 5000,
      estimatedResidualRealLossKl: 1000,
      uncertaintyMarginKl: 3000,
      authorisedConsumptionKl: 60000,
      historicalPeriods: prior,
      dataCompletenessPct: 95,
      dataOrigin: 'SYNTHETIC_DEMO',
    });
    const decSig = dec.find((s) => s.ruleType === 'CONSUMPTION_DEVIATION');
    expect(decSig).toBeDefined();
    expect(decSig?.deltaPct).toBe(-33.33);
  });

  it('suppresses deviations within uncertainty, across different origins, with missing history, or unequal/incomplete coverage', () => {
    // Within uncertainty margin (diff 900 kL/day vs combined uncertainty > 1,400 kL/day)
    const withinUnc = evaluateBalanceAnomalyRules({
      zoneId: 'z1',
      zoneCode: 'DMA-1',
      periodStart: '2026-11-01',
      periodEnd: '2026-11-30',
      ufwKl: 1000,
      estimatedResidualRealLossKl: 100,
      uncertaintyMarginKl: 35000,
      authorisedConsumptionKl: 117000, // 3,900 kL/day (+30%)
      historicalPeriods: [
        { periodStart: '2026-09-01', periodEnd: '2026-09-30', authorisedConsumptionKl: 90000, uncertaintyMarginKl: 30000, dataCompletenessPct: 95, dataOrigin: 'SENSOR_IOT' },
        { periodStart: '2026-10-01', periodEnd: '2026-10-31', authorisedConsumptionKl: 93000, uncertaintyMarginKl: 30000, dataCompletenessPct: 95, dataOrigin: 'SENSOR_IOT' },
      ],
      dataCompletenessPct: 95,
      dataOrigin: 'SENSOR_IOT',
    });
    expect(withinUnc.filter((s) => s.ruleType === 'CONSUMPTION_DEVIATION')).toHaveLength(0);

    // Different data origins (never mix)
    const mixedOrigin = evaluateBalanceAnomalyRules({
      zoneId: 'z1',
      zoneCode: 'DMA-1',
      periodStart: '2026-11-01',
      periodEnd: '2026-11-30',
      ufwKl: 1000,
      estimatedResidualRealLossKl: 100,
      uncertaintyMarginKl: 1000,
      authorisedConsumptionKl: 150000,
      historicalPeriods: [
        { periodStart: '2026-09-01', periodEnd: '2026-09-30', authorisedConsumptionKl: 90000, uncertaintyMarginKl: 1000, dataCompletenessPct: 95, dataOrigin: 'SYNTHETIC_DEMO' },
        { periodStart: '2026-10-01', periodEnd: '2026-10-31', authorisedConsumptionKl: 93000, uncertaintyMarginKl: 1000, dataCompletenessPct: 95, dataOrigin: 'SYNTHETIC_DEMO' },
      ],
      dataCompletenessPct: 95,
      dataOrigin: 'SENSOR_IOT',
    });
    expect(mixedOrigin.filter((s) => s.ruleType === 'CONSUMPTION_DEVIATION')).toHaveLength(0);

    // Missing historical periods (< 2) and unequal/incomplete coverage
    const partialHist = evaluateBalanceAnomalyRules({
      zoneId: 'z1',
      zoneCode: 'DMA-1',
      periodStart: '2026-11-01',
      periodEnd: '2026-11-30',
      ufwKl: 1000,
      estimatedResidualRealLossKl: 100,
      uncertaintyMarginKl: 1000,
      authorisedConsumptionKl: 150000,
      historicalPeriods: [
        { periodStart: '2026-09-01', periodEnd: '2026-09-05', authorisedConsumptionKl: 15000, uncertaintyMarginKl: 500, dataCompletenessPct: 95, dataOrigin: 'SENSOR_IOT' }, // 5-day span excluded
        { periodStart: '2026-10-01', periodEnd: '2026-10-31', authorisedConsumptionKl: 93000, uncertaintyMarginKl: 1000, dataCompletenessPct: 50, dataOrigin: 'SENSOR_IOT' }, // incomplete <70% excluded
      ],
      dataCompletenessPct: 95,
      dataOrigin: 'SENSOR_IOT',
    });
    expect(partialHist.filter((s) => s.ruleType === 'CONSUMPTION_DEVIATION')).toHaveLength(0);
  });
});

describe('Correction D — missing telemetry gaps, schedule changes, and flow streaks', () => {
  const hourlyBaseline: FlowSeriesPoint[] = Array.from({ length: 10 }, (_, i) => ({
    recordedAt: new Date(Date.parse('2026-11-01T00:00:00.000Z') + i * 3_600_000),
    flowRateLps: 40,
    volumeKl: 144,
    readingWindowMinutes: 60,
    qualityFlag: 'VERIFIED' as const,
  }));

  it('emits FLOW_DECREASE as rule-level only (persistedAnomalyType=null) and deterministic dedup keys', () => {
    const obs = [0, 1].map((i) => ({
      recordedAt: new Date(Date.parse('2026-11-02T00:00:00.000Z') + i * 3_600_000),
      flowRateLps: 20,
      volumeKl: 72,
      readingWindowMinutes: 60,
      qualityFlag: 'VERIFIED' as const,
    }));
    const res = evaluateFlowAnomalyRules({
      zoneId: 'z1',
      zoneCode: 'DMA-1',
      meterId: 'm1',
      meterCode: 'IN-1',
      meterStatus: 'ACTIVE',
      baselinePoints: hourlyBaseline,
      observationPoints: obs,
      dataOrigin: 'SENSOR_IOT',
    });
    const flowDec = res.signals.find((s) => s.ruleType === 'FLOW_DECREASE');
    expect(flowDec).toBeDefined();
    expect(flowDec?.persistedAnomalyType).toBeNull();
    expect(flowDec?.isConfirmedLeak).toBe(false);
    expect(
      buildAnomalyDedupKey({
        zoneId: 'z1',
        meterId: 'm1',
        ruleType: 'FLOW_DECREASE',
        dataOrigin: 'SENSOR_IOT',
        windowStartIso: '2026-11-02T00:00:00.000Z',
        windowEndIso: '2026-11-02T01:00:00.000Z',
      }),
    ).toBe(flowDec?.dedupKey);
    expect(
      buildAnomalyDedupKey({
        zoneId: 'z1',
        meterId: 'm1',
        ruleType: 'FLOW_DECREASE',
        dataOrigin: 'SYNTHETIC_DEMO',
        windowStartIso: '2026-11-02T00:00:00.000Z',
        windowEndIso: '2026-11-02T01:00:00.000Z',
      }),
    ).not.toBe(flowDec?.dedupKey);
  });

  it('resets FLOW_DECREASE, STEP_INCREASE, and PRESSURE_DROP streaks across missing expected timestamp gaps', () => {
    // 1 missing expected hour (01:00Z absent) and multi-hour gap (04:00Z..06:00Z absent)
    const gappedFlowObs: FlowSeriesPoint[] = [
      { recordedAt: new Date('2026-11-02T00:00:00.000Z'), flowRateLps: 20, volumeKl: 72, readingWindowMinutes: 60, qualityFlag: 'VERIFIED' },
      { recordedAt: new Date('2026-11-02T02:00:00.000Z'), flowRateLps: 20, volumeKl: 72, readingWindowMinutes: 60, qualityFlag: 'VERIFIED' },
      { recordedAt: new Date('2026-11-02T03:00:00.000Z'), flowRateLps: 65, volumeKl: 234, readingWindowMinutes: 60, qualityFlag: 'VERIFIED' },
      { recordedAt: new Date('2026-11-02T07:00:00.000Z'), flowRateLps: 65, volumeKl: 234, readingWindowMinutes: 60, qualityFlag: 'VERIFIED' },
    ];
    const flowRes = evaluateFlowAnomalyRules({
      zoneId: 'z1',
      zoneCode: 'DMA-1',
      meterId: 'm1',
      meterCode: 'IN-1',
      meterStatus: 'ACTIVE',
      baselinePoints: hourlyBaseline,
      observationPoints: gappedFlowObs,
      dataOrigin: 'SENSOR_IOT',
    });
    expect(flowRes.signals.filter((s) => s.ruleType === 'FLOW_DECREASE')).toHaveLength(0);
    expect(flowRes.signals.filter((s) => s.ruleType === 'STEP_INCREASE')).toHaveLength(0);

    const pBase = makePressureSeries([2.4, 2.42, 2.38, 2.4, 2.41, 2.39, 2.4]);
    const gappedPressureObs: PressureSeriesPoint[] = [
      { recordedAt: new Date('2026-11-02T00:00:00.000Z'), pressureBar: 1.4, readingWindowMinutes: 60, qualityFlag: 'VERIFIED' },
      { recordedAt: new Date('2026-11-02T02:00:00.000Z'), pressureBar: 1.4, readingWindowMinutes: 60, qualityFlag: 'VERIFIED' },
    ];
    const presRes = evaluatePressureDropRule({
      zoneId: 'z1',
      zoneCode: 'DMA-1',
      meterId: 'p1',
      meterCode: 'PRS-1',
      sensorStatus: 'ACTIVE',
      baselinePoints: pBase,
      observationPoints: gappedPressureObs,
      dataOrigin: 'SENSOR_IOT',
    });
    expect(presRes.signals).toHaveLength(0);
  });

  it('respects reading-window schedule transition (1440 -> 60 min) accurately', () => {
    const schedules = [
      {
        meterId: 'm1',
        readingWindowMinutes: 1440,
        effectiveFrom: new Date('2026-11-01T00:00:00.000Z'),
        effectiveTo: new Date('2026-11-10T00:00:00.000Z'),
      },
      {
        meterId: 'm1',
        readingWindowMinutes: 60,
        effectiveFrom: new Date('2026-11-10T00:00:00.000Z'),
        effectiveTo: null,
      },
    ];
    const base = Array.from({ length: 8 }, (_, i) => ({
      recordedAt: new Date(Date.parse('2026-11-01T00:00:00.000Z') + i * 86_400_000),
      flowRateLps: 40,
      volumeKl: 3456,
      readingWindowMinutes: 1440,
      qualityFlag: 'VERIFIED' as const,
    }));

    // Exact transition boundary (Nov 9 00:00 daily -> Nov 10 00:00 hourly = 24h) stays contiguous
    const contiguousObs: FlowSeriesPoint[] = [
      { recordedAt: new Date('2026-11-09T00:00:00.000Z'), flowRateLps: 65, volumeKl: 5616, readingWindowMinutes: 1440, qualityFlag: 'VERIFIED' },
      { recordedAt: new Date('2026-11-10T00:00:00.000Z'), flowRateLps: 65, volumeKl: 234, readingWindowMinutes: 60, qualityFlag: 'VERIFIED' },
    ];
    const okRes = evaluateFlowAnomalyRules({
      zoneId: 'z1',
      zoneCode: 'DMA-1',
      meterId: 'm1',
      meterCode: 'IN-1',
      meterStatus: 'ACTIVE',
      baselinePoints: base,
      observationPoints: contiguousObs,
      schedules,
      dataOrigin: 'SENSOR_IOT',
    });
    expect(okRes.signals.filter((s) => s.ruleType === 'STEP_INCREASE')).toHaveLength(1);

    // Missing first hourly slot (Nov 10 01:00Z instead of 00:00Z = 25h gap) resets streak
    const missedBoundaryObs: FlowSeriesPoint[] = [
      { recordedAt: new Date('2026-11-09T00:00:00.000Z'), flowRateLps: 65, volumeKl: 5616, readingWindowMinutes: 1440, qualityFlag: 'VERIFIED' },
      { recordedAt: new Date('2026-11-10T01:00:00.000Z'), flowRateLps: 65, volumeKl: 234, readingWindowMinutes: 60, qualityFlag: 'VERIFIED' },
    ];
    const missRes = evaluateFlowAnomalyRules({
      zoneId: 'z1',
      zoneCode: 'DMA-1',
      meterId: 'm1',
      meterCode: 'IN-1',
      meterStatus: 'ACTIVE',
      baselinePoints: base,
      observationPoints: missedBoundaryObs,
      schedules,
      dataOrigin: 'SENSOR_IOT',
    });
    expect(missRes.signals.filter((s) => s.ruleType === 'STEP_INCREASE')).toHaveLength(0);
  });

  it('breaks STEP_INCREASE and FLOW_DECREASE streaks across interpolated or suspect readings', () => {
    const obs: FlowSeriesPoint[] = [
      { recordedAt: new Date('2026-11-02T00:00:00.000Z'), flowRateLps: 20, volumeKl: 72, readingWindowMinutes: 60, qualityFlag: 'VERIFIED' },
      { recordedAt: new Date('2026-11-02T01:00:00.000Z'), flowRateLps: 20, volumeKl: 72, readingWindowMinutes: 60, qualityFlag: 'MISSING_INTERPOLATED' },
      { recordedAt: new Date('2026-11-02T02:00:00.000Z'), flowRateLps: 20, volumeKl: 72, readingWindowMinutes: 60, qualityFlag: 'VERIFIED' },
      { recordedAt: new Date('2026-11-02T03:00:00.000Z'), flowRateLps: 65, volumeKl: 234, readingWindowMinutes: 60, qualityFlag: 'VERIFIED' },
      { recordedAt: new Date('2026-11-02T04:00:00.000Z'), flowRateLps: 65, volumeKl: 234, readingWindowMinutes: 60, qualityFlag: 'SUSPECT' },
      { recordedAt: new Date('2026-11-02T05:00:00.000Z'), flowRateLps: 65, volumeKl: 234, readingWindowMinutes: 60, qualityFlag: 'VERIFIED' },
    ];
    const res = evaluateFlowAnomalyRules({
      zoneId: 'z1',
      zoneCode: 'DMA-1',
      meterId: 'm1',
      meterCode: 'IN-1',
      meterStatus: 'ACTIVE',
      baselinePoints: hourlyBaseline,
      observationPoints: obs,
      dataOrigin: 'SENSOR_IOT',
    });
    expect(res.signals.filter((s) => s.ruleType === 'FLOW_DECREASE')).toHaveLength(0);
    expect(res.signals.filter((s) => s.ruleType === 'STEP_INCREASE')).toHaveLength(0);
  });
});
