import type { DataOrigin, QualityFlag, SeverityLevel } from './enums.ts';
import {
  buildWindowSegments,
  type MeterWindowScheduleInput,
  type WindowSegment,
} from './telemetry-quality.ts';
import type { ConfidenceBand } from './water-balance.ts';
import { round2 } from './water-balance.ts';
import type { DetectedAnomalySignalDto } from './water-intelligence.ts';

export const ANOMALY_ENGINE_NAME = 'neerguard-wi-rules' as const;
export const ANOMALY_ENGINE_VERSION = 'WI-RULES-1.2.0' as const;

const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 86_400_000;
const INTERVAL_TOLERANCE_MS = 1_000;

export const IST_OFFSET_MINUTES = 330 as const; // UTC+05:30 (Asia/Kolkata, no DST)

export const PRESSURE_DROP_CONFIG = {
  minBaselineSamples: 7,
  madFloorBar: 0.05,
  pctDropThreshold: -30.0,
  zScoreThreshold: -2.5,
  healthyBaselineMinBar: 1.0,
  absoluteLowFloorBar: 0.5,
  minConsecutiveIntervals: 2,
} as const;

export const NIGHT_FLOW_CONFIG = {
  istOffsetMinutes: IST_OFFSET_MINUTES,
  windowStartMinuteIst: 60, // 01:00 IST
  windowEndMinuteIst: 240, // 04:00 IST (half-open [01:00, 04:00) IST)
  maxReadingWindowMinutes: 60,
  baselineLookbackNights: 14, // Approved 14-night historical baseline
  minConsecutiveNights: 2, // Minimum 2 consecutive calendar nights breaching thresholds
  p20MultiplierThreshold: 1.3, // Strictly current night flow > 1.3 * P20
  zScoreThreshold: 2.5, // Statistical threshold: z-score >= 2.5
  madFloorLps: 0.5,
} as const;

export const CONSUMPTION_DEVIATION_CONFIG = {
  minHistoricalPeriods: 2,
  minCompletenessPct: 70,
  minDurationRatio: 0.5,
  maxDurationRatio: 2.0,
  pctDeviationThreshold: 25.0,
} as const;

export interface TimeWindowRange {
  startMs: number;
  endMs: number;
}

export interface PressureSeriesPoint {
  recordedAt: Date;
  pressureBar: number | null;
  readingWindowMinutes?: number;
  qualityFlag: QualityFlag;
}

export interface FlowSeriesPoint {
  recordedAt: Date;
  flowRateLps: number | null;
  volumeKl: number | null;
  readingWindowMinutes: number;
  qualityFlag: QualityFlag;
}

export interface HistoricalConsumptionPeriodInput {
  periodStart: string;
  periodEnd: string;
  authorisedConsumptionKl: number;
  uncertaintyMarginKl?: number;
  dataCompletenessPct?: number;
  dataOrigin: DataOrigin;
}

export interface ContextWarning {
  zoneCode: string;
  meterCode: string | null;
  code: string;
  message: string;
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }
  return sorted[mid];
}

/**
 * Linear-interpolated percentile (Type-7 quantile) over finite numeric values.
 */
export function percentile(values: readonly number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length === 0) {
    return 0;
  }
  if (sorted.length === 1) {
    return sorted[0];
  }
  const clampedP = Math.max(0, Math.min(100, p));
  const idx = (clampedP / 100) * (sorted.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) {
    return sorted[lo];
  }
  const frac = idx - lo;
  return sorted[lo] + frac * (sorted[hi] - sorted[lo]);
}

function computeRobustDispersion(samples: readonly number[], floor: number): {
  med: number;
  mad: number;
  robustSigma: number;
} {
  const med = median(samples);
  const absDevs = samples.map((v) => Math.abs(v - med));
  const mad = median(absDevs);
  return {
    med,
    mad,
    robustSigma: Math.max(1.4826 * mad, floor),
  };
}

interface NightSummary {
  istDateKey: string;
  dayIndex: number;
  nightFlowLps: number; // Minimum valid flow inside [01:00, 04:00) IST for that night
  startMs: number;
  endMs: number;
  sampleCount: number;
}

function getIstDateKey(date: Date): string {
  return new Date(date.getTime() + IST_OFFSET_MINUTES * MS_PER_MINUTE).toISOString().slice(0, 10);
}

function aggregateNightlyMnf(points: readonly FlowSeriesPoint[]): NightSummary[] {
  const buckets = new Map<string, { values: number[]; startMs: number; endMs: number }>();
  for (const pt of points) {
    const key = getIstDateKey(pt.recordedAt);
    const tsMs = pt.recordedAt.getTime();
    const existing = buckets.get(key);
    if (existing) {
      existing.values.push(pt.flowRateLps!);
      if (tsMs < existing.startMs) existing.startMs = tsMs;
      if (tsMs > existing.endMs) existing.endMs = tsMs;
    } else {
      buckets.set(key, { values: [pt.flowRateLps!], startMs: tsMs, endMs: tsMs });
    }
  }

  return [...buckets.entries()]
    .map(([istDateKey, b]) => ({
      istDateKey,
      dayIndex: Math.floor(Date.parse(`${istDateKey}T00:00:00.000Z`) / MS_PER_DAY),
      nightFlowLps: Math.min(...b.values),
      startMs: b.startMs,
      endMs: b.endMs,
      sampleCount: b.values.length,
    }))
    .sort((a, b) => a.dayIndex - b.dayIndex);
}

/**
 * Returns local IST (UTC+05:30) minute-of-day in [0, 1439] for a UTC timestamp.
 */
export function getIstMinuteOfDay(date: Date): number {
  const ist = new Date(date.getTime() + IST_OFFSET_MINUTES * MS_PER_MINUTE);
  return ist.getUTCHours() * 60 + ist.getUTCMinutes();
}

/**
 * Approved Stage 7 Minimum Night Flow window: half-open [01:00, 04:00) IST.
 */
export function isInNightFlowWindowIst(date: Date): boolean {
  const minute = getIstMinuteOfDay(date);
  return (
    minute >= NIGHT_FLOW_CONFIG.windowStartMinuteIst &&
    minute < NIGHT_FLOW_CONFIG.windowEndMinuteIst
  );
}

/**
 * Daytime window aligned cleanly to IST: [06:00, 20:00] IST (non-overlapping with MNF window).
 */
export function isInDaytimeWindowIst(date: Date): boolean {
  const minute = getIstMinuteOfDay(date);
  return minute >= 360 && minute <= 1200;
}

function isTimestampInRange(tsMs: number, ranges?: readonly TimeWindowRange[]): boolean {
  if (!ranges || ranges.length === 0) {
    return false;
  }
  return ranges.some((r) => tsMs >= r.startMs && tsMs < r.endMs);
}

function countPeriodDaysInclusive(periodStart: string, periodEnd: string): number {
  const startMs = Date.parse(`${periodStart}T00:00:00.000Z`);
  const endMs = Date.parse(`${periodEnd}T00:00:00.000Z`);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) {
    return 0;
  }
  return Math.round((endMs - startMs) / MS_PER_DAY) + 1;
}

function buildScheduleSegmentsForSeries(
  timestampsMs: readonly number[],
  schedules: readonly MeterWindowScheduleInput[] | undefined,
  fallbackWindowMinutes: number,
): WindowSegment[] {
  if (!schedules || schedules.length === 0 || timestampsMs.length === 0) {
    return [];
  }
  const minMs = Math.min(...timestampsMs);
  const maxMs = Math.max(...timestampsMs) + Math.max(1, fallbackWindowMinutes) * MS_PER_MINUTE;
  const resolution = buildWindowSegments({
    meterId: schedules[0].meterId,
    effectiveStartMs: minMs,
    effectiveEndMs: maxMs,
    schedules,
    readings: [],
    defaultWindowMinutes: fallbackWindowMinutes,
  });
  return resolution.segments;
}

/**
 * Resolves the authoritative expected reading window (minutes) at `timestampMs`.
 * Returns `null` if the timestamp falls inside an overlapping conflicting schedule interval
 * or if the reported reading window contradicts an active non-conflicted schedule.
 */
export function resolveExpectedWindowMinutesAt(params: {
  timestampMs: number;
  segments: readonly WindowSegment[];
  reportedWindowMinutes?: number;
  fallbackWindowMinutes: number;
}): number | null {
  const { timestampMs, segments, reportedWindowMinutes, fallbackWindowMinutes } = params;

  if (segments.length > 0) {
    const active = segments.find((s) => timestampMs >= s.startMs && timestampMs < s.endMs);
    if (active) {
      if (active.conflicted) {
        return null;
      }
      if (!active.assumedDefault) {
        if (
          reportedWindowMinutes !== undefined &&
          reportedWindowMinutes !== active.windowMinutes
        ) {
          return null;
        }
        return active.windowMinutes;
      }
    }
  }

  const fallback = reportedWindowMinutes ?? fallbackWindowMinutes;
  return Number.isFinite(fallback) && fallback > 0 ? fallback : null;
}

/**
 * Shared continuity check used by PRESSURE_DROP, STEP_INCREASE, and FLOW_DECREASE
 * so missing expected intervals, schedule conflicts, and schedule transitions are
 * evaluated identically across all streak-based anomaly rules.
 */
export function areConsecutiveExpectedIntervals(params: {
  prevMs: number;
  currMs: number;
  prevWindowMinutes?: number;
  currWindowMinutes?: number;
  segments: readonly WindowSegment[];
  fallbackWindowMinutes?: number;
}): boolean {
  const fallback = params.fallbackWindowMinutes ?? 60;
  const gapMs = params.currMs - params.prevMs;
  if (!Number.isFinite(gapMs) || gapMs <= 0) {
    return false;
  }

  const expectedPrevWindow = resolveExpectedWindowMinutesAt({
    timestampMs: params.prevMs,
    segments: params.segments,
    reportedWindowMinutes: params.prevWindowMinutes,
    fallbackWindowMinutes: fallback,
  });
  const expectedCurrWindow = resolveExpectedWindowMinutesAt({
    timestampMs: params.currMs,
    segments: params.segments,
    reportedWindowMinutes: params.currWindowMinutes,
    fallbackWindowMinutes: fallback,
  });

  if (expectedPrevWindow === null || expectedCurrWindow === null) {
    return false;
  }

  const expectedStepMs = expectedPrevWindow * MS_PER_MINUTE;
  return Math.abs(gapMs - expectedStepMs) <= INTERVAL_TOLERANCE_MS;
}

/**
 * Portable synchronous FNV-1a + key fingerprint so pure shared code runs identically
 * in browser tests, unit tests, and Node backend without pulling node:crypto into client bundles.
 */
export function buildAnomalyDedupKey(params: {
  zoneId: string;
  meterId: string | null;
  ruleType: string;
  dataOrigin: DataOrigin;
  windowStartIso: string;
  windowEndIso: string;
  engineVersion?: string;
}): string {
  const raw = [
    params.zoneId,
    params.meterId ?? 'ZONE',
    params.ruleType,
    params.dataOrigin,
    params.windowStartIso,
    params.windowEndIso,
    params.engineVersion ?? ANOMALY_ENGINE_VERSION,
  ].join('|');
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `wi-${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

function classifySeverity(absDeltaPct: number, zAbs: number, calibratedDue: boolean): SeverityLevel {
  let severity: SeverityLevel = 'LOW';
  if (absDeltaPct >= 50 || zAbs >= 6) {
    severity = 'CRITICAL';
  } else if (absDeltaPct >= 35 || zAbs >= 4) {
    severity = 'HIGH';
  } else if (absDeltaPct >= 20 || zAbs >= 2.5) {
    severity = 'MEDIUM';
  }

  // Calibration-due sensors stay observable, capped at MEDIUM until verified
  if (calibratedDue && (severity === 'HIGH' || severity === 'CRITICAL')) {
    return 'MEDIUM';
  }
  return severity;
}

function scoreConfidence(baselineCount: number, calibratedDue: boolean): {
  score: number;
  band: ConfidenceBand;
} {
  let score = Math.min(92, 55 + baselineCount * 2.2);
  if (calibratedDue) {
    score = Math.min(score, 60);
  }
  score = round2(score);
  const band: ConfidenceBand = score >= 75 ? 'HIGH' : score >= 50 ? 'MEDIUM' : 'LOW';
  return { score, band };
}

function isQualityValid(flag: QualityFlag): boolean {
  return flag !== 'MISSING_INTERPOLATED' && flag !== 'SUSPECT';
}

/**
 * Evaluates the corrected Stage 7 PRESSURE_DROP rule:
 *
 *   intervalBreach =
 *     (baselineCount >= 7)
 *     AND isValidInterval
 *     AND (
 *       ((deltaPct IS NOT NULL) AND (deltaPct <= -30.0) AND (zScore <= -2.5))
 *       OR (
 *         (baselineMedianBar >= 1.0)
 *         AND (P_obs < 0.5)
 *         AND (P_obs < baselineMedianBar)
 *       )
 *     )
 *
 *   pressureDropTrigger = consecutiveExpectedIntervals(intervalBreach) >= 2
 */
export function evaluatePressureDropRule(params: {
  zoneId: string;
  zoneCode: string;
  meterId: string;
  meterCode: string;
  sensorStatus: 'ACTIVE' | 'CALIBRATION_DUE' | 'FAULTY' | 'DECOMMISSIONED';
  baselinePoints: readonly PressureSeriesPoint[];
  observationPoints: readonly PressureSeriesPoint[];
  schedules?: readonly MeterWindowScheduleInput[];
  dataOrigin: DataOrigin;
  flowDecreaseActiveWindows?: readonly { startMs: number; endMs: number }[];
}): {
  signals: DetectedAnomalySignalDto[];
  warnings: ContextWarning[];
} {
  const warnings: ContextWarning[] = [];
  const signals: DetectedAnomalySignalDto[] = [];

  if (params.sensorStatus === 'FAULTY' || params.sensorStatus === 'DECOMMISSIONED') {
    warnings.push({
      zoneCode: params.zoneCode,
      meterCode: params.meterCode,
      code: params.sensorStatus === 'FAULTY' ? 'SENSOR_FAULTY_EXCLUDED' : 'SENSOR_DECOMMISSIONED_EXCLUDED',
      message: `Pressure sensor ${params.meterCode} (${params.sensorStatus}) excluded from PRESSURE_DROP evaluation.`,
    });
    return { signals, warnings };
  }

  const validBaseline = params.baselinePoints
    .filter((p) => p.pressureBar !== null && p.pressureBar >= 0 && isQualityValid(p.qualityFlag))
    .map((p) => ({ recordedAt: p.recordedAt, value: p.pressureBar! }));

  if (validBaseline.length < PRESSURE_DROP_CONFIG.minBaselineSamples) {
    warnings.push({
      zoneCode: params.zoneCode,
      meterCode: params.meterCode,
      code: 'INSUFFICIENT_BASELINE',
      message: `Pressure sensor ${params.meterCode} has ${validBaseline.length} valid baseline samples (minimum ${PRESSURE_DROP_CONFIG.minBaselineSamples}).`,
    });
    return { signals, warnings };
  }

  const { med: baselineMedianBar, robustSigma: robustSigmaBar } = computeRobustDispersion(
    validBaseline.map((b) => b.value),
    PRESSURE_DROP_CONFIG.madFloorBar,
  );

  if (baselineMedianBar < PRESSURE_DROP_CONFIG.healthyBaselineMinBar) {
    warnings.push({
      zoneCode: params.zoneCode,
      meterCode: params.meterCode,
      code: 'CHRONIC_LOW_PRESSURE_CONTEXT',
      message: `Baseline median pressure (${round2(baselineMedianBar)} bar) is below ${PRESSURE_DROP_CONFIG.healthyBaselineMinBar} bar; absolute floor clause disabled to avoid false drops.`,
    });
  }

  const sortedObs = [...params.observationPoints].sort(
    (a, b) => a.recordedAt.getTime() - b.recordedAt.getTime(),
  );
  const scheduleSegments = buildScheduleSegmentsForSeries(
    sortedObs.map((p) => p.recordedAt.getTime()),
    params.schedules,
    60,
  );
  const baselineStartIso = new Date(
    Math.min(...validBaseline.map((b) => b.recordedAt.getTime())),
  ).toISOString();
  const baselineEndIso = new Date(
    Math.max(...validBaseline.map((b) => b.recordedAt.getTime())),
  ).toISOString();

  const calibrationDue = params.sensorStatus === 'CALIBRATION_DUE';
  let streak: { point: PressureSeriesPoint; deltaPct: number | null; zScore: number }[] = [];

  const flushStreak = () => {
    if (streak.length < PRESSURE_DROP_CONFIG.minConsecutiveIntervals) {
      streak = [];
      return;
    }

    const worst = streak.reduce((acc, cur) =>
      (cur.point.pressureBar ?? Infinity) < (acc.point.pressureBar ?? Infinity) ? cur : acc,
    );
    const windowStartIso = streak[0].point.recordedAt.toISOString();
    const windowEndIso = streak[streak.length - 1].point.recordedAt.toISOString();
    const startMs = streak[0].point.recordedAt.getTime();
    const endMs = streak[streak.length - 1].point.recordedAt.getTime();

    const hasFlowDecreaseCrossTag = (params.flowDecreaseActiveWindows ?? []).some(
      (fw) => fw.startMs <= endMs && fw.endMs >= startMs,
    );
    const corroboratedSignals = hasFlowDecreaseCrossTag ? ['FLOW_DECREASE'] : [];
    const diagnosticNotes = [
      `Sustained across ${streak.length} consecutive valid expected intervals.`,
      calibrationDue
        ? 'Sensor CALIBRATION_DUE: severity capped at MEDIUM pending verification.'
        : 'Sensor status ACTIVE.',
    ];
    if (hasFlowDecreaseCrossTag) {
      diagnosticNotes.push(
        'Corroborated with concurrent FLOW_DECREASE rule signal (non-suppressive cross-tag).',
      );
    }

    const conf = scoreConfidence(validBaseline.length, calibrationDue);
    signals.push({
      dedupKey: buildAnomalyDedupKey({
        zoneId: params.zoneId,
        meterId: params.meterId,
        ruleType: 'PRESSURE_DROP',
        dataOrigin: params.dataOrigin,
        windowStartIso,
        windowEndIso,
      }),
      zoneId: params.zoneId,
      zoneCode: params.zoneCode,
      meterId: params.meterId,
      meterCode: params.meterCode,
      ruleType: 'PRESSURE_DROP',
      persistedAnomalyType: 'PRESSURE_DROP',
      severity: classifySeverity(
        Math.abs(worst.deltaPct ?? 0),
        Math.abs(worst.zScore),
        calibrationDue,
      ),
      confidenceScore: conf.score,
      confidenceBand: conf.band,
      status: 'NEW',
      isConfirmedLeak: false,
      observationWindowStart: windowStartIso,
      observationWindowEnd: windowEndIso,
      baselineWindowStart: baselineStartIso,
      baselineWindowEnd: baselineEndIso,
      observedValue: round2(worst.point.pressureBar ?? 0),
      baselineValue: round2(baselineMedianBar),
      deltaPct: worst.deltaPct !== null ? round2(worst.deltaPct) : null,
      zScore: round2(worst.zScore),
      unit: 'bar',
      engineName: ANOMALY_ENGINE_NAME,
      engineVersion: ANOMALY_ENGINE_VERSION,
      corroboratedSignals,
      sensorCalibrationWarning: calibrationDue,
      diagnosticNotes,
      calculationBasis: 'MODEL_ESTIMATE',
      dataOrigin: params.dataOrigin,
    });
    streak = [];
  };

  for (const point of sortedObs) {
    const isValidInterval =
      point.pressureBar !== null && point.pressureBar >= 0 && isQualityValid(point.qualityFlag);

    if (!isValidInterval) {
      // Missing, interpolated, or SUSPECT readings break the streak immediately
      flushStreak();
      continue;
    }

    if (streak.length > 0) {
      const prev = streak[streak.length - 1].point;
      const contiguous = areConsecutiveExpectedIntervals({
        prevMs: prev.recordedAt.getTime(),
        currMs: point.recordedAt.getTime(),
        prevWindowMinutes: prev.readingWindowMinutes,
        currWindowMinutes: point.readingWindowMinutes,
        segments: scheduleSegments,
        fallbackWindowMinutes: 60,
      });
      if (!contiguous) {
        flushStreak();
      }
    }

    const pObs = point.pressureBar!;
    const deltaPct =
      baselineMedianBar > 0 ? ((pObs - baselineMedianBar) / baselineMedianBar) * 100 : null;
    const zScore = (pObs - baselineMedianBar) / robustSigmaBar;

    const relativeClause =
      deltaPct !== null &&
      deltaPct <= PRESSURE_DROP_CONFIG.pctDropThreshold &&
      zScore <= PRESSURE_DROP_CONFIG.zScoreThreshold;

    const floorClause =
      baselineMedianBar >= PRESSURE_DROP_CONFIG.healthyBaselineMinBar &&
      pObs < PRESSURE_DROP_CONFIG.absoluteLowFloorBar &&
      pObs < baselineMedianBar;

    if (relativeClause || floorClause) {
      streak.push({ point, deltaPct, zScore });
    } else {
      flushStreak();
    }
  }
  flushStreak();

  return { signals, warnings };
}

/**
 * Evaluates flow-based anomaly rules:
 *  - STEP_INCREASE (persisted enum; checks schedule-aware consecutive intervals)
 *  - FLOW_DECREASE (rule-level signal ONLY; checks schedule-aware consecutive intervals)
 *  - NIGHT_FLOW_SPIKE (01:00–04:00 IST window; sub-daily only; excludes self from baseline;
 *    requires sufficient night baseline and repeated spikes; respects supply interruptions)
 *  - DEMAND_PATTERN_SHIFT (daytime vs night ratio shift in IST when sub-daily history supports it)
 */
export function evaluateFlowAnomalyRules(params: {
  zoneId: string;
  zoneCode: string;
  meterId: string;
  meterCode: string;
  meterStatus: 'ACTIVE' | 'CALIBRATION_DUE' | 'FAULTY' | 'DECOMMISSIONED';
  baselinePoints: readonly FlowSeriesPoint[];
  observationPoints: readonly FlowSeriesPoint[];
  schedules?: readonly MeterWindowScheduleInput[];
  scheduledInterruptionWindows?: readonly TimeWindowRange[];
  activeSupplyWindows?: readonly TimeWindowRange[];
  dataOrigin: DataOrigin;
}): {
  signals: DetectedAnomalySignalDto[];
  flowDecreaseWindows: { startMs: number; endMs: number }[];
  warnings: ContextWarning[];
} {
  const signals: DetectedAnomalySignalDto[] = [];
  const flowDecreaseWindows: { startMs: number; endMs: number }[] = [];
  const warnings: ContextWarning[] = [];

  if (params.meterStatus === 'FAULTY' || params.meterStatus === 'DECOMMISSIONED') {
    return { signals, flowDecreaseWindows, warnings };
  }

  const calibrationDue = params.meterStatus === 'CALIBRATION_DUE';
  const validBaseline = params.baselinePoints.filter(
    (p) => p.flowRateLps !== null && p.flowRateLps >= 0 && isQualityValid(p.qualityFlag),
  );
  const sortedObs = [...params.observationPoints].sort(
    (a, b) => a.recordedAt.getTime() - b.recordedAt.getTime(),
  );
  const validObs = sortedObs.filter(
    (p) => p.flowRateLps !== null && p.flowRateLps >= 0 && isQualityValid(p.qualityFlag),
  );

  if (validBaseline.length < 7 || validObs.length === 0) {
    return { signals, flowDecreaseWindows, warnings };
  }

  const allTimestampsMs = [
    ...params.baselinePoints.map((p) => p.recordedAt.getTime()),
    ...sortedObs.map((p) => p.recordedAt.getTime()),
  ];
  const fallbackFlowWindow = sortedObs[0]?.readingWindowMinutes ?? 60;
  const scheduleSegments = buildScheduleSegmentsForSeries(
    allTimestampsMs,
    params.schedules,
    fallbackFlowWindow,
  );

  const { med: baseMed, robustSigma } = computeRobustDispersion(
    validBaseline.map((p) => p.flowRateLps!),
    0.5,
  );
  const baselineStartIso = new Date(
    Math.min(...validBaseline.map((b) => b.recordedAt.getTime())),
  ).toISOString();
  const baselineEndIso = new Date(
    Math.max(...validBaseline.map((b) => b.recordedAt.getTime())),
  ).toISOString();
  const conf = scoreConfidence(validBaseline.length, calibrationDue);

  // 1. STEP_INCREASE & FLOW_DECREASE (2 consecutive valid expected intervals)
  let upStreak: FlowSeriesPoint[] = [];
  let downStreak: FlowSeriesPoint[] = [];

  const emitFlowStreak = (
    kind: 'STEP_INCREASE' | 'FLOW_DECREASE',
    points: FlowSeriesPoint[],
  ) => {
    if (points.length < 2 || baseMed <= 0) {
      return;
    }
    const avgObs = points.reduce((s, p) => s + p.flowRateLps!, 0) / points.length;
    const deltaPct = ((avgObs - baseMed) / baseMed) * 100;
    const zScore = (avgObs - baseMed) / robustSigma;
    const windowStartIso = points[0].recordedAt.toISOString();
    const windowEndIso = points[points.length - 1].recordedAt.toISOString();

    if (kind === 'FLOW_DECREASE') {
      flowDecreaseWindows.push({
        startMs: points[0].recordedAt.getTime(),
        endMs: points[points.length - 1].recordedAt.getTime(),
      });
    }

    signals.push({
      dedupKey: buildAnomalyDedupKey({
        zoneId: params.zoneId,
        meterId: params.meterId,
        ruleType: kind,
        dataOrigin: params.dataOrigin,
        windowStartIso,
        windowEndIso,
      }),
      zoneId: params.zoneId,
      zoneCode: params.zoneCode,
      meterId: params.meterId,
      meterCode: params.meterCode,
      ruleType: kind,
      // FLOW_DECREASE stays rule-level only (never added to PostgreSQL anomaly_type enum)
      persistedAnomalyType: kind === 'STEP_INCREASE' ? 'STEP_INCREASE' : null,
      severity: classifySeverity(Math.abs(deltaPct), Math.abs(zScore), calibrationDue),
      confidenceScore: conf.score,
      confidenceBand: conf.band,
      status: 'NEW',
      isConfirmedLeak: false,
      observationWindowStart: windowStartIso,
      observationWindowEnd: windowEndIso,
      baselineWindowStart: baselineStartIso,
      baselineWindowEnd: baselineEndIso,
      observedValue: round2(avgObs),
      baselineValue: round2(baseMed),
      deltaPct: round2(deltaPct),
      zScore: round2(zScore),
      unit: 'L/s',
      engineName: ANOMALY_ENGINE_NAME,
      engineVersion: ANOMALY_ENGINE_VERSION,
      corroboratedSignals: [],
      sensorCalibrationWarning: calibrationDue,
      diagnosticNotes: [
        kind === 'FLOW_DECREASE'
          ? 'Rule-level FLOW_DECREASE signal (not persisted as a separate DB enum).'
          : `Sustained step increase across ${points.length} consecutive valid expected intervals.`,
      ],
      calculationBasis: 'MODEL_ESTIMATE',
      dataOrigin: params.dataOrigin,
    });
  };

  for (const pt of sortedObs) {
    const isValidInterval =
      pt.flowRateLps !== null && pt.flowRateLps >= 0 && isQualityValid(pt.qualityFlag);
    if (!isValidInterval) {
      // Missing, interpolated, or SUSPECT readings break consecutive streaks immediately
      emitFlowStreak('STEP_INCREASE', upStreak);
      emitFlowStreak('FLOW_DECREASE', downStreak);
      upStreak = [];
      downStreak = [];
      continue;
    }

    // Check expected interval gap from active schedule before extending either streak
    if (upStreak.length > 0) {
      const prev = upStreak[upStreak.length - 1];
      if (
        !areConsecutiveExpectedIntervals({
          prevMs: prev.recordedAt.getTime(),
          currMs: pt.recordedAt.getTime(),
          prevWindowMinutes: prev.readingWindowMinutes,
          currWindowMinutes: pt.readingWindowMinutes,
          segments: scheduleSegments,
          fallbackWindowMinutes: fallbackFlowWindow,
        })
      ) {
        emitFlowStreak('STEP_INCREASE', upStreak);
        upStreak = [];
      }
    }
    if (downStreak.length > 0) {
      const prev = downStreak[downStreak.length - 1];
      if (
        !areConsecutiveExpectedIntervals({
          prevMs: prev.recordedAt.getTime(),
          currMs: pt.recordedAt.getTime(),
          prevWindowMinutes: prev.readingWindowMinutes,
          currWindowMinutes: pt.readingWindowMinutes,
          segments: scheduleSegments,
          fallbackWindowMinutes: fallbackFlowWindow,
        })
      ) {
        emitFlowStreak('FLOW_DECREASE', downStreak);
        downStreak = [];
      }
    }

    const val = pt.flowRateLps!;
    const deltaPct = baseMed > 0 ? ((val - baseMed) / baseMed) * 100 : 0;
    const zScore = (val - baseMed) / robustSigma;

    if (deltaPct >= 25 && zScore >= 2.5) {
      upStreak.push(pt);
      emitFlowStreak('FLOW_DECREASE', downStreak);
      downStreak = [];
    } else if (deltaPct <= -25 && zScore <= -2.5) {
      downStreak.push(pt);
      emitFlowStreak('STEP_INCREASE', upStreak);
      upStreak = [];
    } else {
      emitFlowStreak('STEP_INCREASE', upStreak);
      emitFlowStreak('FLOW_DECREASE', downStreak);
      upStreak = [];
      downStreak = [];
    }
  }
  emitFlowStreak('STEP_INCREASE', upStreak);
  emitFlowStreak('FLOW_DECREASE', downStreak);

  // 2. NIGHT_FLOW_SPIKE (strictly sub-daily <= 60 min in [01:00, 04:00) IST)
  const isSubDailyConsistent = (pt: FlowSeriesPoint): boolean => {
    if (pt.readingWindowMinutes <= 0 || pt.readingWindowMinutes > NIGHT_FLOW_CONFIG.maxReadingWindowMinutes) {
      return false;
    }
    if (scheduleSegments.length > 0) {
      const resolved = resolveExpectedWindowMinutesAt({
        timestampMs: pt.recordedAt.getTime(),
        segments: scheduleSegments,
        reportedWindowMinutes: pt.readingWindowMinutes,
        fallbackWindowMinutes: pt.readingWindowMinutes,
      });
      if (resolved === null || resolved > NIGHT_FLOW_CONFIG.maxReadingWindowMinutes) {
        return false;
      }
    }
    return true;
  };

  const hasAnySubDaily =
    params.baselinePoints.some(
      (p) => p.readingWindowMinutes > 0 && p.readingWindowMinutes <= NIGHT_FLOW_CONFIG.maxReadingWindowMinutes,
    ) ||
    sortedObs.some(
      (p) => p.readingWindowMinutes > 0 && p.readingWindowMinutes <= NIGHT_FLOW_CONFIG.maxReadingWindowMinutes,
    );

  const isSupplyInterpretable = (tsMs: number): boolean => {
    if (isTimestampInRange(tsMs, params.scheduledInterruptionWindows)) {
      return false;
    }
    if (params.activeSupplyWindows && params.activeSupplyWindows.length > 0) {
      return isTimestampInRange(tsMs, params.activeSupplyWindows);
    }
    return true;
  };

  const rawNightObs = sortedObs.filter(
    (p) =>
      p.readingWindowMinutes > 0 &&
      p.readingWindowMinutes <= NIGHT_FLOW_CONFIG.maxReadingWindowMinutes &&
      isInNightFlowWindowIst(p.recordedAt),
  );

  const hasNightScheduleConflict = rawNightObs.some((p) => {
    if (scheduleSegments.length === 0) return false;
    const seg = scheduleSegments.find(
      (s) => p.recordedAt.getTime() >= s.startMs && p.recordedAt.getTime() < s.endMs,
    );
    return Boolean(seg?.conflicted);
  });

  if (hasNightScheduleConflict) {
    warnings.push({
      zoneCode: params.zoneCode,
      meterCode: params.meterCode,
      code: 'NIGHT_FLOW_SCHEDULE_CONFLICT',
      message: `Overlapping reading-window schedule overlaps night window (01:00–04:00 IST) for ${params.meterCode}; conflicted night observations excluded.`,
    });
  }

  let interruptedNightCount = 0;
  let invalidNightCount = 0;
  for (const pt of rawNightObs) {
    if (!isSupplyInterpretable(pt.recordedAt.getTime())) {
      interruptedNightCount += 1;
    } else if (pt.flowRateLps === null || pt.flowRateLps < 0 || !isQualityValid(pt.qualityFlag)) {
      invalidNightCount += 1;
    }
  }

  if (interruptedNightCount > 0) {
    warnings.push({
      zoneCode: params.zoneCode,
      meterCode: params.meterCode,
      code: 'NIGHT_FLOW_SCHEDULED_INTERRUPTION',
      message: `${interruptedNightCount} night-window observation(s) fell during a scheduled supply interruption and were excluded from NIGHT_FLOW_SPIKE.`,
    });
  }
  if (invalidNightCount > 0) {
    warnings.push({
      zoneCode: params.zoneCode,
      meterCode: params.meterCode,
      code: 'NIGHT_FLOW_INVALID_READINGS_EXCLUDED',
      message: `${invalidNightCount} invalid, interpolated, or suspect night-window reading(s) excluded from NIGHT_FLOW_SPIKE.`,
    });
  }

  const nightBaseline = validBaseline.filter(
    (p) =>
      isSubDailyConsistent(p) &&
      isInNightFlowWindowIst(p.recordedAt) &&
      isSupplyInterpretable(p.recordedAt.getTime()),
  );
  const nightObs = validObs.filter(
    (p) =>
      isSubDailyConsistent(p) &&
      isInNightFlowWindowIst(p.recordedAt) &&
      isSupplyInterpretable(p.recordedAt.getTime()),
  );

  const baselineNightSummaries = aggregateNightlyMnf(nightBaseline);
  const obsNightSummaries = aggregateNightlyMnf(nightObs);

  if (!hasAnySubDaily) {
    warnings.push({
      zoneCode: params.zoneCode,
      meterCode: params.meterCode,
      code: 'NIGHT_FLOW_REQUIRES_SUB_DAILY',
      message: `Meter ${params.meterCode} has daily-only telemetry; NIGHT_FLOW_SPIKE cannot be inferred without sub-daily (<=60 min) readings.`,
    });
  } else {
    // Check if any expected hourly/sub-daily night slots are missing across observed nights
    if (nightObs.length > 0 && rawNightObs.length > 0) {
      const obsWindowMin = Math.min(...nightObs.map((p) => p.readingWindowMinutes));
      const obsDaysIst = new Set(rawNightObs.map((p) => getIstDateKey(p.recordedAt)));
      const expectedSlotsPerNight = Math.floor(
        (NIGHT_FLOW_CONFIG.windowEndMinuteIst - NIGHT_FLOW_CONFIG.windowStartMinuteIst) /
          obsWindowMin,
      );
      const expectedNightSlots = obsDaysIst.size * expectedSlotsPerNight;
      if (nightObs.length < expectedNightSlots && interruptedNightCount === 0) {
        warnings.push({
          zoneCode: params.zoneCode,
          meterCode: params.meterCode,
          code: 'MISSING_NIGHT_OBSERVATIONS',
          message: `Observed ${nightObs.length} valid night-window slot(s) of ${expectedNightSlots} expected in 01:00–04:00 IST.`,
        });
      }
    }

    // Approved MNF specification:
    //   - 14-night historical baseline (strictly preceding observation window, zero overlap)
    //   - Baseline statistic: 20th percentile (P20)
    //   - Spike condition: currentNightFlow > 1.3 * P20 AND z-score >= 2.5
    //   - Consecutive-night trigger: >= 2 consecutive calendar nights
    if (obsNightSummaries.length === 0) {
      if (baselineNightSummaries.length < NIGHT_FLOW_CONFIG.baselineLookbackNights) {
        warnings.push({
          zoneCode: params.zoneCode,
          meterCode: params.meterCode,
          code: 'INSUFFICIENT_NIGHT_BASELINE',
          message: `Meter ${params.meterCode} has ${baselineNightSummaries.length} valid baseline night(s) in 01:00–04:00 IST (required: ${NIGHT_FLOW_CONFIG.baselineLookbackNights} nights).`,
        });
      }
    } else {
      const obsWindowFirstDayIndex = obsNightSummaries[0].dayIndex;
      const windowStartDayIndex = obsWindowFirstDayIndex - NIGHT_FLOW_CONFIG.baselineLookbackNights;
      const prior14Nights = baselineNightSummaries.filter(
        (n) => n.dayIndex >= windowStartDayIndex && n.dayIndex < obsWindowFirstDayIndex,
      );

      if (prior14Nights.length < NIGHT_FLOW_CONFIG.baselineLookbackNights) {
        warnings.push({
          zoneCode: params.zoneCode,
          meterCode: params.meterCode,
          code: 'INSUFFICIENT_NIGHT_BASELINE',
          message: `Meter ${params.meterCode} has ${prior14Nights.length} valid baseline night(s) in the preceding ${NIGHT_FLOW_CONFIG.baselineLookbackNights}-night window (01:00–04:00 IST); full ${NIGHT_FLOW_CONFIG.baselineLookbackNights}-night baseline required.`,
        });
      } else if (obsNightSummaries.length >= NIGHT_FLOW_CONFIG.minConsecutiveNights) {
        const baselineValues = prior14Nights.map((n) => n.nightFlowLps);
        const baselineP20 = percentile(baselineValues, 20);
        const { robustSigma: nightRobustSigma } = computeRobustDispersion(
          baselineValues,
          NIGHT_FLOW_CONFIG.madFloorLps,
        );
        const nightBaselineStartIso = new Date(prior14Nights[0].startMs).toISOString();
        const nightBaselineEndIso = new Date(
          prior14Nights[prior14Nights.length - 1].endMs,
        ).toISOString();

        interface NightBreach {
          night: NightSummary;
          deltaPct: number;
          zScore: number;
        }
        let streak: NightBreach[] = [];

        const flushNightStreak = () => {
          if (streak.length < NIGHT_FLOW_CONFIG.minConsecutiveNights) {
            streak = [];
            return;
          }
          const worst = streak.reduce((a, b) =>
            b.night.nightFlowLps > a.night.nightFlowLps ? b : a,
          );
          const wStart = new Date(streak[0].night.startMs).toISOString();
          const wEnd = new Date(streak[streak.length - 1].night.endMs).toISOString();
          const nightConf = scoreConfidence(prior14Nights.length, calibrationDue);

          signals.push({
            dedupKey: buildAnomalyDedupKey({
              zoneId: params.zoneId,
              meterId: params.meterId,
              ruleType: 'NIGHT_FLOW_SPIKE',
              dataOrigin: params.dataOrigin,
              windowStartIso: wStart,
              windowEndIso: wEnd,
            }),
            zoneId: params.zoneId,
            zoneCode: params.zoneCode,
            meterId: params.meterId,
            meterCode: params.meterCode,
            ruleType: 'NIGHT_FLOW_SPIKE',
            persistedAnomalyType: 'NIGHT_FLOW_SPIKE',
            severity: classifySeverity(
              Math.abs(worst.deltaPct),
              Math.abs(worst.zScore),
              calibrationDue,
            ),
            confidenceScore: nightConf.score,
            confidenceBand: nightConf.band,
            status: 'NEW',
            isConfirmedLeak: false,
            observationWindowStart: wStart,
            observationWindowEnd: wEnd,
            baselineWindowStart: nightBaselineStartIso,
            baselineWindowEnd: nightBaselineEndIso,
            observedValue: round2(worst.night.nightFlowLps),
            baselineValue: round2(baselineP20),
            deltaPct: round2(worst.deltaPct),
            zScore: round2(worst.zScore),
            unit: 'L/s',
            engineName: ANOMALY_ENGINE_NAME,
            engineVersion: ANOMALY_ENGINE_VERSION,
            corroboratedSignals: [],
            sensorCalibrationWarning: calibrationDue,
            diagnosticNotes: [
              `Minimum night flow (01:00–04:00 IST) exceeded 1.3×P20 (${round2(NIGHT_FLOW_CONFIG.p20MultiplierThreshold * baselineP20)} L/s) and z-score ≥ ${NIGHT_FLOW_CONFIG.zScoreThreshold} across ${streak.length} consecutive night(s) vs preceding 14-night P20 baseline (${round2(baselineP20)} L/s).`,
            ],
            calculationBasis: 'MODEL_ESTIMATE',
            dataOrigin: params.dataOrigin,
          });
          streak = [];
        };

        for (const night of obsNightSummaries) {
          // Strict calendar-night continuity: missing or interrupted nights break the streak
          if (streak.length > 0 && night.dayIndex !== streak[streak.length - 1].night.dayIndex + 1) {
            flushNightStreak();
          }

          const deltaPct =
            baselineP20 > 0 ? ((night.nightFlowLps - baselineP20) / baselineP20) * 100 : 0;
          const zScore = (night.nightFlowLps - baselineP20) / nightRobustSigma;
          const exceedsP20 =
            baselineP20 > 0 &&
            night.nightFlowLps > NIGHT_FLOW_CONFIG.p20MultiplierThreshold * baselineP20;
          const exceedsZ = zScore >= NIGHT_FLOW_CONFIG.zScoreThreshold;

          if (exceedsP20 && exceedsZ) {
            streak.push({ night, deltaPct, zScore });
          } else {
            flushNightStreak();
          }
        }
        flushNightStreak();
      }
    }
  }

  // 3. DEMAND_PATTERN_SHIFT (night-to-day ratio shift in IST on sub-daily readings)
  // Without explicit supply-schedule context, scheduled supply rotations cannot be ruled out;
  // downgrade severity & confidence honestly rather than asserting operational certainty.
  const hasSupplyScheduleContext =
    params.scheduledInterruptionWindows !== undefined ||
    (params.activeSupplyWindows !== undefined && params.activeSupplyWindows.length > 0);
  const dayBaseline = validBaseline.filter(
    (p) =>
      isSubDailyConsistent(p) &&
      isInDaytimeWindowIst(p.recordedAt) &&
      isSupplyInterpretable(p.recordedAt.getTime()),
  );
  const dayObs = validObs.filter(
    (p) =>
      isSubDailyConsistent(p) &&
      isInDaytimeWindowIst(p.recordedAt) &&
      isSupplyInterpretable(p.recordedAt.getTime()),
  );
  if (
    baselineNightSummaries.length >= NIGHT_FLOW_CONFIG.baselineLookbackNights &&
    dayBaseline.length >= 8 &&
    obsNightSummaries.length >= NIGHT_FLOW_CONFIG.minConsecutiveNights &&
    dayObs.length >= 4
  ) {
    const obsWindowFirstDayIndex = obsNightSummaries[0].dayIndex;
    const priorShiftNights = baselineNightSummaries.filter(
      (n) =>
        n.dayIndex >= obsWindowFirstDayIndex - NIGHT_FLOW_CONFIG.baselineLookbackNights &&
        n.dayIndex < obsWindowFirstDayIndex,
    );
    if (priorShiftNights.length >= NIGHT_FLOW_CONFIG.baselineLookbackNights) {
      const baseNightMed = median(priorShiftNights.map((n) => n.nightFlowLps));
      const baseDayMed = median(dayBaseline.map((p) => p.flowRateLps!));
      const obsNightMed = median(obsNightSummaries.map((n) => n.nightFlowLps));
      const obsDayMed = median(dayObs.map((p) => p.flowRateLps!));
      if (baseDayMed > 0 && obsDayMed > 0) {
        const baseRatio = baseNightMed / baseDayMed;
        const obsRatio = obsNightMed / obsDayMed;
        const ratioShiftPct = baseRatio > 0 ? ((obsRatio - baseRatio) / baseRatio) * 100 : 0;
        if (Math.abs(ratioShiftPct) >= 30) {
          const wStart = validObs[0].recordedAt.toISOString();
          const wEnd = validObs[validObs.length - 1].recordedAt.toISOString();
          const rawSeverity = classifySeverity(Math.abs(ratioShiftPct), 2.5, calibrationDue);
          const effectiveSeverity: SeverityLevel = hasSupplyScheduleContext ? rawSeverity : 'LOW';
          const effectiveConfScore = hasSupplyScheduleContext
            ? Math.min(conf.score, 72)
            : Math.min(conf.score, 45);
          const effectiveConfBand: ConfidenceBand = hasSupplyScheduleContext
            ? effectiveConfScore >= 50
              ? 'MEDIUM'
              : 'LOW'
            : 'LOW';

          const notes = [
            `Night-to-day flow ratio (IST) shifted from ${round2(baseRatio * 100)}% to ${round2(obsRatio * 100)}%.`,
          ];
          if (!hasSupplyScheduleContext) {
            warnings.push({
              zoneCode: params.zoneCode,
              meterCode: params.meterCode,
              code: 'DEMAND_PATTERN_SHIFT_SCHEDULE_CONTEXT_MISSING',
              message: `Supply-schedule context is unavailable for ${params.meterCode}; scheduled supply changes or valve rotations cannot be ruled out. DEMAND_PATTERN_SHIFT downgraded to LOW severity/confidence.`,
            });
            notes.push(
              'Supply-schedule context unavailable: downgraded to LOW severity and confidence because scheduled supply interruptions or rotations cannot be excluded.',
            );
          }

          signals.push({
            dedupKey: buildAnomalyDedupKey({
              zoneId: params.zoneId,
              meterId: params.meterId,
              ruleType: 'DEMAND_PATTERN_SHIFT',
              dataOrigin: params.dataOrigin,
              windowStartIso: wStart,
              windowEndIso: wEnd,
            }),
            zoneId: params.zoneId,
            zoneCode: params.zoneCode,
            meterId: params.meterId,
            meterCode: params.meterCode,
            ruleType: 'DEMAND_PATTERN_SHIFT',
            persistedAnomalyType: 'DEMAND_PATTERN_SHIFT',
            severity: effectiveSeverity,
            confidenceScore: effectiveConfScore,
            confidenceBand: effectiveConfBand,
            status: 'NEW',
            isConfirmedLeak: false,
            observationWindowStart: wStart,
            observationWindowEnd: wEnd,
            baselineWindowStart: baselineStartIso,
            baselineWindowEnd: baselineEndIso,
            observedValue: round2(obsRatio * 100),
            baselineValue: round2(baseRatio * 100),
            deltaPct: round2(ratioShiftPct),
            zScore: null,
            unit: '% night/day ratio',
            engineName: ANOMALY_ENGINE_NAME,
            engineVersion: ANOMALY_ENGINE_VERSION,
            corroboratedSignals: [],
            sensorCalibrationWarning: calibrationDue,
            diagnosticNotes: notes,
            calculationBasis: 'MODEL_ESTIMATE',
            dataOrigin: params.dataOrigin,
          });
        }
      }
    }
  }

  return { signals, flowDecreaseWindows, warnings };
}

/**
 * Evaluates balance-level anomaly rules:
 *  1. MASS_BALANCE_GAP: residual exceeds 1-sigma uncertainty (when completeness >= 70%)
 *     or negative residual indicating over-accounted consumption / metering error.
 *  2. CONSUMPTION_DEVIATION (daily-rate normalised, uncertainty-aware):
 *       currentDailyRateKl  = authorisedConsumptionKl / periodDays          (kL/day)
 *       baselineDailyRateKl = median(h.authorisedConsumptionKl / h.periodDays) (kL/day)
 *       deltaPct            = ((currentDailyRateKl - baselineDailyRateKl) / baselineDailyRateKl) * 100
 *       combinedUncDailyKl  = sqrt((u_curr / d_curr)^2 + median(u_h / d_h)^2) (kL/day)
 *     Only comparable, strictly prior, non-overlapping periods with matching `dataOrigin`,
 *     duration ratio in [0.5, 2.0], and completeness >= 70% enter the baseline.
 *     Triggers only when |deltaPct| >= 25% AND |currentDailyRateKl - baselineDailyRateKl| > combinedUncDailyKl.
 */
export function evaluateBalanceAnomalyRules(params: {
  zoneId: string;
  zoneCode: string;
  periodStart: string;
  periodEnd: string;
  ufwKl: number;
  estimatedResidualRealLossKl: number;
  uncertaintyMarginKl: number;
  authorisedConsumptionKl: number;
  consumptionUncertaintyKl?: number;
  historicalPeriods: readonly HistoricalConsumptionPeriodInput[];
  dataCompletenessPct: number;
  dataOrigin: DataOrigin;
}): DetectedAnomalySignalDto[] {
  const signals: DetectedAnomalySignalDto[] = [];
  const windowStartIso = `${params.periodStart}T00:00:00.000Z`;
  const windowEndIso = `${params.periodEnd}T23:59:59.999Z`;

  if (
    params.estimatedResidualRealLossKl < 0 ||
    (params.estimatedResidualRealLossKl > params.uncertaintyMarginKl &&
      params.dataCompletenessPct >= CONSUMPTION_DEVIATION_CONFIG.minCompletenessPct)
  ) {
    const isOverAccounted = params.estimatedResidualRealLossKl < 0;
    const baseRef = Math.max(1, params.uncertaintyMarginKl);
    const ratioPct = (params.estimatedResidualRealLossKl / baseRef) * 100;
    signals.push({
      dedupKey: buildAnomalyDedupKey({
        zoneId: params.zoneId,
        meterId: null,
        ruleType: 'MASS_BALANCE_GAP',
        dataOrigin: params.dataOrigin,
        windowStartIso,
        windowEndIso,
      }),
      zoneId: params.zoneId,
      zoneCode: params.zoneCode,
      meterId: null,
      meterCode: null,
      ruleType: 'MASS_BALANCE_GAP',
      persistedAnomalyType: 'MASS_BALANCE_GAP',
      severity: isOverAccounted
        ? 'HIGH'
        : params.estimatedResidualRealLossKl > params.uncertaintyMarginKl * 2
          ? 'HIGH'
          : 'MEDIUM',
      confidenceScore: isOverAccounted ? 40 : round2(Math.min(80, params.dataCompletenessPct * 0.85)),
      confidenceBand: isOverAccounted ? 'LOW' : params.dataCompletenessPct >= 80 ? 'HIGH' : 'MEDIUM',
      status: 'NEW',
      isConfirmedLeak: false,
      observationWindowStart: windowStartIso,
      observationWindowEnd: windowEndIso,
      baselineWindowStart: null,
      baselineWindowEnd: null,
      observedValue: round2(params.estimatedResidualRealLossKl),
      baselineValue: round2(params.uncertaintyMarginKl),
      deltaPct: round2(ratioPct),
      zScore: null,
      unit: 'kL',
      engineName: ANOMALY_ENGINE_NAME,
      engineVersion: ANOMALY_ENGINE_VERSION,
      corroboratedSignals: [],
      sensorCalibrationWarning: false,
      diagnosticNotes: [
        isOverAccounted
          ? 'Negative residual indicates over-accounted consumption or inlet under-registration; NOT confirmed leakage.'
          : 'Estimated residual real loss exceeds 1-sigma uncertainty margin; field inspection required to confirm cause.',
      ],
      calculationBasis: 'DERIVED_BALANCE',
      dataOrigin: params.dataOrigin,
    });
  }

  const currentPeriodDays = countPeriodDaysInclusive(params.periodStart, params.periodEnd);
  if (
    currentPeriodDays >= 1 &&
    params.dataCompletenessPct >= CONSUMPTION_DEVIATION_CONFIG.minCompletenessPct
  ) {
    const comparablePrior = params.historicalPeriods
      .map((h) => {
        const periodDays = countPeriodDaysInclusive(h.periodStart, h.periodEnd);
        return { ...h, periodDays };
      })
      .filter((h) => {
        if (h.dataOrigin !== params.dataOrigin) return false;
        if (h.periodEnd >= params.periodStart) return false;
        if (h.periodDays < 1) return false;
        if (
          h.dataCompletenessPct !== undefined &&
          h.dataCompletenessPct < CONSUMPTION_DEVIATION_CONFIG.minCompletenessPct
        ) {
          return false;
        }
        const ratio = h.periodDays / currentPeriodDays;
        return (
          ratio >= CONSUMPTION_DEVIATION_CONFIG.minDurationRatio &&
          ratio <= CONSUMPTION_DEVIATION_CONFIG.maxDurationRatio
        );
      });

    if (comparablePrior.length >= CONSUMPTION_DEVIATION_CONFIG.minHistoricalPeriods) {
      const currentDailyRateKl = params.authorisedConsumptionKl / currentPeriodDays;
      const priorDailyRatesKl = comparablePrior.map(
        (h) => h.authorisedConsumptionKl / h.periodDays,
      );
      const baselineDailyRateKl = median(priorDailyRatesKl);

      if (baselineDailyRateKl > 0) {
        const diffDailyKl = currentDailyRateKl - baselineDailyRateKl;
        const deltaPct = (diffDailyKl / baselineDailyRateKl) * 100;

        const currentUncKl = Math.max(
          0,
          params.consumptionUncertaintyKl ?? params.uncertaintyMarginKl,
        );
        const currentUncDailyKl = currentUncKl / currentPeriodDays;
        const priorUncDailyValues = comparablePrior
          .filter((h) => h.uncertaintyMarginKl !== undefined && h.uncertaintyMarginKl >= 0)
          .map((h) => (h.uncertaintyMarginKl as number) / h.periodDays);
        const baselineUncDailyKl =
          priorUncDailyValues.length > 0 ? median(priorUncDailyValues) : 0;
        const combinedUncDailyKl = Math.sqrt(
          currentUncDailyKl ** 2 + baselineUncDailyKl ** 2,
        );

        const exceedsUncertainty = Math.abs(diffDailyKl) > combinedUncDailyKl;
        if (
          Math.abs(deltaPct) >= CONSUMPTION_DEVIATION_CONFIG.pctDeviationThreshold &&
          exceedsUncertainty
        ) {
          const baselineStart = comparablePrior
            .map((h) => h.periodStart)
            .sort()[0];
          const baselineEnd = comparablePrior
            .map((h) => h.periodEnd)
            .sort()
            .at(-1)!;
          const zScore =
            combinedUncDailyKl > 0 ? round2(diffDailyKl / combinedUncDailyKl) : null;

          signals.push({
            dedupKey: buildAnomalyDedupKey({
              zoneId: params.zoneId,
              meterId: null,
              ruleType: 'CONSUMPTION_DEVIATION',
              dataOrigin: params.dataOrigin,
              windowStartIso,
              windowEndIso,
            }),
            zoneId: params.zoneId,
            zoneCode: params.zoneCode,
            meterId: null,
            meterCode: null,
            ruleType: 'CONSUMPTION_DEVIATION',
            persistedAnomalyType: 'DEMAND_PATTERN_SHIFT',
            severity: classifySeverity(Math.abs(deltaPct), Math.abs(zScore ?? 2.5), false),
            confidenceScore: 68,
            confidenceBand: 'MEDIUM',
            status: 'NEW',
            isConfirmedLeak: false,
            observationWindowStart: windowStartIso,
            observationWindowEnd: windowEndIso,
            baselineWindowStart: `${baselineStart}T00:00:00.000Z`,
            baselineWindowEnd: `${baselineEnd}T23:59:59.999Z`,
            observedValue: round2(currentDailyRateKl),
            baselineValue: round2(baselineDailyRateKl),
            deltaPct: round2(deltaPct),
            zScore,
            unit: 'kL/day',
            engineName: ANOMALY_ENGINE_NAME,
            engineVersion: ANOMALY_ENGINE_VERSION,
            corroboratedSignals: [],
            sensorCalibrationWarning: false,
            diagnosticNotes: [
              `Daily-normalised authorised consumption (${round2(currentDailyRateKl)} kL/day over ${currentPeriodDays} days) deviated ${round2(deltaPct)}% from ${comparablePrior.length} prior comparable ${params.dataOrigin} period(s) median (${round2(baselineDailyRateKl)} kL/day).`,
              `Absolute rate difference (${round2(Math.abs(diffDailyKl))} kL/day) exceeds combined 1-sigma uncertainty margin (${round2(combinedUncDailyKl)} kL/day).`,
            ],
            calculationBasis: 'MODEL_ESTIMATE',
            dataOrigin: params.dataOrigin,
          });
        }
      }
    }
  }

  return signals;
}

export function deduplicateAnomalySignals(
  signals: readonly DetectedAnomalySignalDto[],
): DetectedAnomalySignalDto[] {
  const seen = new Map<string, DetectedAnomalySignalDto>();
  for (const sig of signals) {
    if (!seen.has(sig.dedupKey)) {
      seen.set(sig.dedupKey, sig);
    }
  }
  return [...seen.values()];
}
