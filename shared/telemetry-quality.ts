import type { DataOrigin, QualityFlag } from './enums.ts';
import type {
  BillingTelemetryMismatchDto,
  DataQualityDto,
  MeterQualityRowDto,
  ScheduleQualityIssueDto,
} from './water-intelligence.ts';
import { round2 } from './water-balance.ts';

const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 86_400_000;

export type MeterStatus = 'ACTIVE' | 'CALIBRATION_DUE' | 'FAULTY' | 'DECOMMISSIONED';

export interface MeterWindowScheduleInput {
  meterId: string;
  readingWindowMinutes: number;
  effectiveFrom: Date;
  effectiveTo: Date | null;
}

export interface QualityMeterInput {
  id: string;
  meterCode: string;
  meterType: string;
  zoneId: string;
  zoneCode: string;
  status: MeterStatus;
  installedAt: string | null;
  decommissionedAt: Date | null;
  lastCalibratedAt: string | null;
}

export interface QualityReadingInput {
  id: string;
  meterId: string;
  zoneId: string;
  recordedAt: Date;
  readingWindowMinutes: number;
  flowRateLps: number | null;
  volumeKl: number | null;
  pressureBar: number | null;
  qualityFlag: QualityFlag;
  dataOrigin: DataOrigin;
  ingestedAt: Date;
}

export interface WindowSegment {
  startMs: number;
  endMs: number;
  windowMinutes: number;
  assumedDefault: boolean;
  conflicted: boolean;
}

export interface WindowSegmentResolution {
  segments: WindowSegment[];
  issues: ScheduleQualityIssueDto[];
  hasOverlapConflict: boolean;
}

export interface ResolvedMeterSlotsResult {
  row: MeterQualityRowDto;
  segments: WindowSegment[];
  scheduleIssues: ScheduleQualityIssueDto[];
  hasOverlapConflict: boolean;
  selectedValidReadings: QualityReadingInput[];
}

const QUALITY_RANK: Readonly<Record<QualityFlag, number>> = {
  VERIFIED: 5,
  PROVISIONAL: 4,
  SUSPECT: 3,
  SIMULATED: 2,
  MISSING_INTERPOLATED: 1,
};

function hasTargetMetric(meterType: string, reading: QualityReadingInput): boolean {
  if (meterType === 'PRESSURE_SENSOR') {
    return reading.pressureBar !== null && Number.isFinite(reading.pressureBar);
  }
  return (
    (reading.flowRateLps !== null && Number.isFinite(reading.flowRateLps)) ||
    (reading.volumeKl !== null && Number.isFinite(reading.volumeKl))
  );
}

function isPhysicalQualityFlag(flag: QualityFlag): boolean {
  return flag !== 'MISSING_INTERPOLATED' && flag !== 'SUSPECT';
}

function toIsoSafe(ms: number): string {
  return Number.isFinite(ms) ? new Date(ms).toISOString() : 'INVALID_DATE';
}

/**
 * Aligns a continuous UTC range `[startMs, endMs)` strictly to epoch-aligned
 * half-open slots of `windowMinutes` using full-slot containment.
 * Partial leading/trailing remainders are reported separately so expected and
 * observed bucket keys always match identically.
 */
export function computeAlignedExpectedSlots(
  startMs: number,
  endMs: number,
  windowMinutes: number,
): {
  slotStartsMs: number[];
  firstAlignedStartMs: number;
  lastAlignedEndMs: number;
  partialBoundaryExcludedMinutes: number;
} {
  if (endMs <= startMs || windowMinutes <= 0) {
    return {
      slotStartsMs: [],
      firstAlignedStartMs: startMs,
      lastAlignedEndMs: startMs,
      partialBoundaryExcludedMinutes: 0,
    };
  }

  const slotDurationMs = windowMinutes * MS_PER_MINUTE;
  const firstAlignedStartMs = Math.ceil(startMs / slotDurationMs) * slotDurationMs;
  const lastAlignedEndMs = Math.floor(endMs / slotDurationMs) * slotDurationMs;

  if (lastAlignedEndMs <= firstAlignedStartMs) {
    return {
      slotStartsMs: [],
      firstAlignedStartMs,
      lastAlignedEndMs,
      partialBoundaryExcludedMinutes: Math.max(0, Math.round((endMs - startMs) / MS_PER_MINUTE)),
    };
  }

  const count = Math.floor((lastAlignedEndMs - firstAlignedStartMs) / slotDurationMs);
  const slotStartsMs: number[] = [];
  for (let i = 0; i < count; i += 1) {
    slotStartsMs.push(firstAlignedStartMs + i * slotDurationMs);
  }

  const partialBoundaryExcludedMinutes = Math.max(
    0,
    Math.round(((firstAlignedStartMs - startMs) + (endMs - lastAlignedEndMs)) / MS_PER_MINUTE),
  );

  return {
    slotStartsMs,
    firstAlignedStartMs,
    lastAlignedEndMs,
    partialBoundaryExcludedMinutes,
  };
}

/**
 * Builds contiguous UTC half-open reading-window segments over `[effectiveStartMs, effectiveEndMs)`.
 * Explicitly detects invalid ranges, non-positive windows, gaps, missing schedules, and
 * overlapping effective schedules without silently choosing one schedule over another.
 *
 * The PostgreSQL `btree_gist` exclusion constraint remains the primary integrity safeguard;
 * this sweep provides defense-in-depth when exclusion constraints are unavailable.
 */
export function buildWindowSegments(params: {
  meterId?: string;
  effectiveStartMs: number;
  effectiveEndMs: number;
  schedules: readonly MeterWindowScheduleInput[];
  readings: readonly QualityReadingInput[];
  defaultWindowMinutes: number;
}): WindowSegmentResolution {
  const { effectiveStartMs, effectiveEndMs, schedules, readings, defaultWindowMinutes } = params;
  const meterId = params.meterId ?? schedules[0]?.meterId ?? readings[0]?.meterId ?? 'UNKNOWN';
  const issues: ScheduleQualityIssueDto[] = [];

  if (effectiveEndMs <= effectiveStartMs) {
    return { segments: [], issues, hasOverlapConflict: false };
  }

  if (schedules.length > 0) {
    interface ClampedSchedule {
      windowMinutes: number;
      startMs: number;
      endMs: number;
    }
    const validClamped: ClampedSchedule[] = [];

    for (const sched of schedules) {
      const rawStart = sched.effectiveFrom.getTime();
      const rawEnd = sched.effectiveTo ? sched.effectiveTo.getTime() : Number.POSITIVE_INFINITY;

      if (!Number.isFinite(sched.readingWindowMinutes) || sched.readingWindowMinutes <= 0) {
        issues.push({
          code: 'INVALID_SCHEDULE_WINDOW',
          meterId: sched.meterId,
          startIso: toIsoSafe(rawStart),
          endIso: sched.effectiveTo ? toIsoSafe(rawEnd) : 'OPEN_ENDED',
          message: `Reading window must be positive (received ${sched.readingWindowMinutes} min).`,
        });
        continue;
      }

      if (
        !Number.isFinite(rawStart) ||
        (sched.effectiveTo !== null && (!Number.isFinite(rawEnd) || rawEnd <= rawStart))
      ) {
        issues.push({
          code: 'INVALID_SCHEDULE_RANGE',
          meterId: sched.meterId,
          startIso: toIsoSafe(rawStart),
          endIso: sched.effectiveTo ? toIsoSafe(rawEnd) : 'OPEN_ENDED',
          message: 'Schedule effective_to must be strictly after effective_from (UTC half-open interval).',
        });
        continue;
      }

      const clampedStart = Math.max(effectiveStartMs, rawStart);
      const clampedEnd = Math.min(effectiveEndMs, rawEnd);
      if (clampedEnd <= clampedStart) {
        continue;
      }

      validClamped.push({
        windowMinutes: sched.readingWindowMinutes,
        startMs: clampedStart,
        endMs: clampedEnd,
      });
    }

    if (validClamped.length === 0) {
      issues.push({
        code: 'MISSING_SCHEDULE',
        meterId,
        startIso: toIsoSafe(effectiveStartMs),
        endIso: toIsoSafe(effectiveEndMs),
        message: 'No valid reading-window schedule overlaps the evaluated period; fallback window applied.',
      });
      return {
        segments: [
          {
            startMs: effectiveStartMs,
            endMs: effectiveEndMs,
            windowMinutes: defaultWindowMinutes,
            assumedDefault: true,
            conflicted: false,
          },
        ],
        issues,
        hasOverlapConflict: false,
      };
    }

    // Build elementary half-open sub-intervals across all schedule boundaries
    const boundarySet = new Set<number>([effectiveStartMs, effectiveEndMs]);
    for (const s of validClamped) {
      boundarySet.add(s.startMs);
      boundarySet.add(s.endMs);
    }
    const boundaries = [...boundarySet].sort((a, b) => a - b);

    const rawSegments: WindowSegment[] = [];
    for (let i = 0; i < boundaries.length - 1; i += 1) {
      const a = boundaries[i];
      const b = boundaries[i + 1];
      if (b <= a) {
        continue;
      }

      const covering = validClamped.filter((s) => s.startMs <= a && s.endMs >= b);
      if (covering.length === 0) {
        rawSegments.push({
          startMs: a,
          endMs: b,
          windowMinutes: defaultWindowMinutes,
          assumedDefault: true,
          conflicted: false,
        });
      } else if (covering.length === 1) {
        rawSegments.push({
          startMs: a,
          endMs: b,
          windowMinutes: covering[0].windowMinutes,
          assumedDefault: false,
          conflicted: false,
        });
      } else {
        rawSegments.push({
          startMs: a,
          endMs: b,
          windowMinutes: 0, // Do NOT silently select one conflicting schedule
          assumedDefault: false,
          conflicted: true,
        });
      }
    }

    // Coalesce contiguous identical segments
    const segments: WindowSegment[] = [];
    for (const seg of rawSegments) {
      const prev = segments[segments.length - 1];
      if (
        prev &&
        prev.endMs === seg.startMs &&
        prev.windowMinutes === seg.windowMinutes &&
        prev.assumedDefault === seg.assumedDefault &&
        prev.conflicted === seg.conflicted
      ) {
        prev.endMs = seg.endMs;
      } else {
        segments.push({ ...seg });
      }
    }

    let hasOverlapConflict = false;
    for (const seg of segments) {
      if (seg.conflicted) {
        hasOverlapConflict = true;
        issues.push({
          code: 'SCHEDULE_OVERLAP_CONFLICT',
          meterId,
          startIso: toIsoSafe(seg.startMs),
          endIso: toIsoSafe(seg.endMs),
          message: 'Overlapping effective reading-window schedules detected; completeness suppressed for conflicted interval.',
        });
      } else if (seg.assumedDefault) {
        issues.push({
          code: 'SCHEDULE_GAP_DETECTED',
          meterId,
          startIso: toIsoSafe(seg.startMs),
          endIso: toIsoSafe(seg.endMs),
          message: `No schedule covers interval; default ${defaultWindowMinutes}-min window assumed.`,
        });
      }
    }

    return { segments, issues, hasOverlapConflict };
  }

  // No schedule records exist for this meter
  issues.push({
    code: 'MISSING_SCHEDULE',
    meterId,
    startIso: toIsoSafe(effectiveStartMs),
    endIso: toIsoSafe(effectiveEndMs),
    message: 'No meter_window_schedules rows configured for this meter.',
  });

  // Fallback: infer distinct window if all readings inside range share one positive window
  const windows = new Set<number>(
    readings
      .filter((r) => {
        const ts = r.recordedAt.getTime();
        return ts >= effectiveStartMs && ts < effectiveEndMs && r.readingWindowMinutes > 0;
      })
      .map((r) => r.readingWindowMinutes),
  );

  if (windows.size === 1) {
    return {
      segments: [
        {
          startMs: effectiveStartMs,
          endMs: effectiveEndMs,
          windowMinutes: [...windows][0],
          assumedDefault: false,
          conflicted: false,
        },
      ],
      issues,
      hasOverlapConflict: false,
    };
  }

  return {
    segments: [
      {
        startMs: effectiveStartMs,
        endMs: effectiveEndMs,
        windowMinutes: defaultWindowMinutes,
        assumedDefault: true,
        conflicted: false,
      },
    ],
    issues,
    hasOverlapConflict: false,
  };
}

export function selectWinningReading(rows: readonly QualityReadingInput[]): QualityReadingInput {
  return [...rows].sort((a, b) => {
    const rankDiff = (QUALITY_RANK[b.qualityFlag] ?? 0) - (QUALITY_RANK[a.qualityFlag] ?? 0);
    if (rankDiff !== 0) {
      return rankDiff;
    }
    const ingestedDiff = b.ingestedAt.getTime() - a.ingestedAt.getTime();
    if (ingestedDiff !== 0) {
      return ingestedDiff;
    }
    return a.id.localeCompare(b.id);
  })[0];
}

function resolveMeterLifecycleWindow(
  meter: QualityMeterInput,
  periodStartMs: number,
  periodEndMs: number,
): {
  installMs: number | null;
  effectiveStartMs: number;
  effectiveEndMs: number;
  isEligibleStatus: boolean;
} {
  const installMs = meter.installedAt
    ? Date.parse(`${meter.installedAt}T00:00:00.000Z`)
    : null;
  const effectiveStartMs = installMs !== null ? Math.max(periodStartMs, installMs) : periodStartMs;
  const effectiveEndMs =
    meter.status === 'DECOMMISSIONED'
      ? meter.decommissionedAt
        ? Math.min(periodEndMs, meter.decommissionedAt.getTime())
        : effectiveStartMs
      : periodEndMs;
  const isEligibleStatus = meter.status !== 'DECOMMISSIONED' || meter.decommissionedAt !== null;

  return { installMs, effectiveStartMs, effectiveEndMs, isEligibleStatus };
}

/**
 * Shared single-meter slot alignment, schedule-conflict detection, lifecycle filtering,
 * and duplicate-slot winner selection used by both Data Quality reporting and
 * water-balance recomputation.
 */
export function resolveMeterSlots(params: {
  periodStartUtc: Date;
  periodEndUtc: Date;
  meter: QualityMeterInput;
  readings: readonly QualityReadingInput[];
  schedules: readonly MeterWindowScheduleInput[];
  defaultWindowMinutes?: number;
}): ResolvedMeterSlotsResult {
  const periodStartMs = params.periodStartUtc.getTime();
  const periodEndMs = params.periodEndUtc.getTime();
  const defaultWindowMinutes = params.defaultWindowMinutes ?? 1440;
  const { meter, readings: meterReadings, schedules: meterSchedules } = params;

  const warnings: string[] = [];
  if (meter.status === 'FAULTY') {
    warnings.push('METER_FAULTY');
  } else if (meter.status === 'CALIBRATION_DUE') {
    warnings.push('CALIBRATION_DUE');
  } else if (meter.status === 'DECOMMISSIONED' && !meter.decommissionedAt) {
    warnings.push('DECOMMISSION_DATE_UNAVAILABLE');
  }

  const { installMs, effectiveStartMs, effectiveEndMs, isEligibleStatus } =
    resolveMeterLifecycleWindow(meter, periodStartMs, periodEndMs);
  if (installMs === null) {
    warnings.push('INSTALL_DATE_UNKNOWN');
  }

  if (!isEligibleStatus || effectiveEndMs <= effectiveStartMs) {
    if (meter.status !== 'DECOMMISSIONED' && installMs !== null && installMs >= periodEndMs) {
      warnings.push('NOT_YET_INSTALLED');
    }
    const outsideCount = meterReadings.filter(
      (r) => r.recordedAt.getTime() >= periodStartMs && r.recordedAt.getTime() < periodEndMs,
    ).length;

    return {
      row: {
        meterId: meter.id,
        meterCode: meter.meterCode,
        meterType: meter.meterType,
        status: meter.status,
        zoneId: meter.zoneId,
        zoneCode: meter.zoneCode,
        installedAt: meter.installedAt,
        decommissionedAt: meter.decommissionedAt ? meter.decommissionedAt.toISOString() : null,
        lastCalibratedAt: meter.lastCalibratedAt,
        expectedSlots: 0,
        observedValidSlots: 0,
        interpolatedSlotCount: 0,
        suspectSlotCount: 0,
        duplicateSlotCount: 0,
        windowMismatchCount: 0,
        boundaryPartialSlotCount: 0,
        outOfLifecycleSlotCount: outsideCount,
        extraSlots: 0,
        completenessPct: null,
        includedInTotal: false,
        includedInActive: false,
        warnings,
      },
      segments: [],
      scheduleIssues: [],
      hasOverlapConflict: false,
      selectedValidReadings: [],
    };
  }

  const resolution = buildWindowSegments({
    meterId: meter.id,
    effectiveStartMs,
    effectiveEndMs,
    schedules: meterSchedules,
    readings: meterReadings,
    defaultWindowMinutes,
  });
  const { segments, issues: scheduleIssues, hasOverlapConflict } = resolution;

  for (const issue of scheduleIssues) {
    if (issue.code !== 'MISSING_SCHEDULE' && !warnings.includes(issue.code)) {
      warnings.push(issue.code);
    }
  }
  if (segments.some((s) => s.assumedDefault)) {
    warnings.push('DEFAULT_WINDOW_ASSUMED');
  }

  const expectedBucketSet = new Set<string>();
  const partialBoundaryBuckets = new Set<string>();
  let meterExpected = 0;

  for (const seg of segments) {
    if (seg.conflicted) {
      // Never generate expected slots from overlapping conflicting schedules
      continue;
    }
    const aligned = computeAlignedExpectedSlots(seg.startMs, seg.endMs, seg.windowMinutes);
    for (const slotStartMs of aligned.slotStartsMs) {
      expectedBucketSet.add(`${slotStartMs}:${seg.windowMinutes}`);
    }
    meterExpected += aligned.slotStartsMs.length;
    if (aligned.partialBoundaryExcludedMinutes > 0) {
      const slotDur = seg.windowMinutes * MS_PER_MINUTE;
      if (aligned.firstAlignedStartMs > seg.startMs) {
        partialBoundaryBuckets.add(
          `${Math.floor(seg.startMs / slotDur) * slotDur}:${seg.windowMinutes}`,
        );
      }
      if (seg.endMs > aligned.lastAlignedEndMs) {
        partialBoundaryBuckets.add(
          `${Math.floor(aligned.lastAlignedEndMs / slotDur) * slotDur}:${seg.windowMinutes}`,
        );
      }
    }
  }

  let meterDuplicates = 0;
  let meterWindowMismatch = 0;
  let meterBoundaryPartial = 0;
  let meterOutOfLifecycle = 0;
  const extraBucketSet = new Set<string>();
  const readingsBySlot = new Map<string, QualityReadingInput[]>();

  for (const reading of meterReadings) {
    const ts = reading.recordedAt.getTime();
    if (ts < effectiveStartMs || ts >= effectiveEndMs) {
      meterOutOfLifecycle += 1;
      continue;
    }

    const activeSeg = segments.find((s) => ts >= s.startMs && ts < s.endMs);
    if (!activeSeg) {
      meterOutOfLifecycle += 1;
      continue;
    }

    if (activeSeg.conflicted) {
      // Ambiguous schedule interval: cannot classify slot against a single authoritative window
      meterWindowMismatch += 1;
      continue;
    }

    if (reading.readingWindowMinutes !== activeSeg.windowMinutes) {
      meterWindowMismatch += 1;
      continue;
    }

    const slotDur = activeSeg.windowMinutes * MS_PER_MINUTE;
    const bucketStartMs = Math.floor(ts / slotDur) * slotDur;
    const key = `${bucketStartMs}:${activeSeg.windowMinutes}`;

    if (!expectedBucketSet.has(key)) {
      if (partialBoundaryBuckets.has(key)) {
        meterBoundaryPartial += 1;
      } else {
        extraBucketSet.add(key);
      }
      continue;
    }

    if (!hasTargetMetric(meter.meterType, reading)) {
      continue;
    }

    const list = readingsBySlot.get(key) ?? [];
    list.push(reading);
    readingsBySlot.set(key, list);
  }

  if (meterWindowMismatch > 0 && !warnings.includes('TELEMETRY_WINDOW_MISMATCH')) {
    warnings.push('TELEMETRY_WINDOW_MISMATCH');
  }

  let meterObservedValid = 0;
  let meterInterpolated = 0;
  let meterSuspect = 0;
  const selectedValidReadings: QualityReadingInput[] = [];

  for (const rows of readingsBySlot.values()) {
    if (rows.length > 1) {
      meterDuplicates += rows.length - 1;
    }
    const winner = selectWinningReading(rows);
    if (winner.qualityFlag === 'MISSING_INTERPOLATED') {
      meterInterpolated += 1;
    } else if (winner.qualityFlag === 'SUSPECT') {
      meterSuspect += 1;
    } else {
      meterObservedValid += 1;
      selectedValidReadings.push(winner);
    }
  }

  // Conflicted schedules must NOT produce falsely precise completeness metrics
  const includedInTotal =
    !hasOverlapConflict &&
    meterExpected > 0 &&
    (meter.status === 'ACTIVE' || meter.status === 'CALIBRATION_DUE' || meter.status === 'FAULTY');
  const includedInActive =
    !hasOverlapConflict &&
    meterExpected > 0 &&
    (meter.status === 'ACTIVE' || meter.status === 'CALIBRATION_DUE');

  const completenessPct =
    !hasOverlapConflict && meterExpected > 0
      ? round2(Math.min(100, (meterObservedValid / meterExpected) * 100))
      : null;

  return {
    row: {
      meterId: meter.id,
      meterCode: meter.meterCode,
      meterType: meter.meterType,
      status: meter.status,
      zoneId: meter.zoneId,
      zoneCode: meter.zoneCode,
      installedAt: meter.installedAt,
      decommissionedAt: meter.decommissionedAt ? meter.decommissionedAt.toISOString() : null,
      lastCalibratedAt: meter.lastCalibratedAt,
      expectedSlots: meterExpected,
      observedValidSlots: meterObservedValid,
      interpolatedSlotCount: meterInterpolated,
      suspectSlotCount: meterSuspect,
      duplicateSlotCount: meterDuplicates,
      windowMismatchCount: meterWindowMismatch,
      boundaryPartialSlotCount: meterBoundaryPartial,
      outOfLifecycleSlotCount: meterOutOfLifecycle,
      extraSlots: extraBucketSet.size,
      completenessPct,
      includedInTotal,
      includedInActive,
      warnings,
    },
    segments,
    scheduleIssues,
    hasOverlapConflict,
    selectedValidReadings,
  };
}

export function evaluateTelemetryCompleteness(params: {
  periodStartUtc: Date;
  periodEndUtc: Date;
  meters: readonly QualityMeterInput[];
  readings: readonly QualityReadingInput[];
  schedules: readonly MeterWindowScheduleInput[];
  defaultWindowMinutes?: number;
  billingPeriods?: readonly {
    zoneId: string;
    zoneCode: string;
    periodStart: string;
    periodEnd: string;
    dataOrigin?: DataOrigin;
  }[];
}): Omit<DataQualityDto, 'provenance'> {
  const defaultWindowMinutes = params.defaultWindowMinutes ?? 1440;

  const readingsByMeter = new Map<string, QualityReadingInput[]>();
  for (const r of params.readings) {
    const list = readingsByMeter.get(r.meterId) ?? [];
    list.push(r);
    readingsByMeter.set(r.meterId, list);
  }

  const schedulesByMeter = new Map<string, MeterWindowScheduleInput[]>();
  for (const s of params.schedules) {
    const list = schedulesByMeter.get(s.meterId) ?? [];
    list.push(s);
    schedulesByMeter.set(s.meterId, list);
  }

  let totalExpectedSlots = 0;
  let activeExpectedSlots = 0;
  let totalObservedValidSlots = 0;
  let activeObservedValidSlots = 0;
  let interpolatedSlotCount = 0;
  let suspectSlotCount = 0;
  let duplicateSlotCount = 0;
  let windowMismatchCount = 0;
  let boundaryPartialSlotCount = 0;
  let outOfLifecycleSlotCount = 0;
  let extraSlots = 0;
  let notYetInstalledMeterCount = 0;
  let faultyMeterCount = 0;
  let calibrationDueMeterCount = 0;
  let decommissionedMeterCount = 0;

  const meterRows: MeterQualityRowDto[] = [];
  const allScheduleIssues: ScheduleQualityIssueDto[] = [];

  for (const meter of params.meters) {
    if (meter.status === 'FAULTY') {
      faultyMeterCount += 1;
    } else if (meter.status === 'CALIBRATION_DUE') {
      calibrationDueMeterCount += 1;
    } else if (meter.status === 'DECOMMISSIONED') {
      decommissionedMeterCount += 1;
    }

    const resolved = resolveMeterSlots({
      periodStartUtc: params.periodStartUtc,
      periodEndUtc: params.periodEndUtc,
      meter,
      readings: readingsByMeter.get(meter.id) ?? [],
      schedules: schedulesByMeter.get(meter.id) ?? [],
      defaultWindowMinutes,
    });

    if (resolved.row.warnings.includes('NOT_YET_INSTALLED')) {
      notYetInstalledMeterCount += 1;
    }

    if (resolved.row.includedInTotal) {
      totalExpectedSlots += resolved.row.expectedSlots;
      totalObservedValidSlots += resolved.row.observedValidSlots;
    }
    if (resolved.row.includedInActive) {
      activeExpectedSlots += resolved.row.expectedSlots;
      activeObservedValidSlots += resolved.row.observedValidSlots;
    }

    interpolatedSlotCount += resolved.row.interpolatedSlotCount;
    suspectSlotCount += resolved.row.suspectSlotCount;
    duplicateSlotCount += resolved.row.duplicateSlotCount;
    windowMismatchCount += resolved.row.windowMismatchCount;
    boundaryPartialSlotCount += resolved.row.boundaryPartialSlotCount;
    outOfLifecycleSlotCount += resolved.row.outOfLifecycleSlotCount;
    extraSlots += resolved.row.extraSlots;

    meterRows.push(resolved.row);
    allScheduleIssues.push(...resolved.scheduleIssues);
  }

  // Billing vs physical telemetry period coverage mismatches
  const meterById = new Map(params.meters.map((m) => [m.id, m]));
  const billingTelemetryMismatches: BillingTelemetryMismatchDto[] = [];

  for (const bp of params.billingPeriods ?? []) {
    const startMs = Date.parse(`${bp.periodStart}T00:00:00.000Z`);
    const endMs = Date.parse(`${bp.periodEnd}T00:00:00.000Z`) + MS_PER_DAY;
    const expectedDays = Math.max(1, Math.round((endMs - startMs) / MS_PER_DAY));
    const validCoveredDays = new Set<string>();
    const invalidDays = new Set<string>();
    let invalidObservationCount = 0;
    let minValidTs: number | null = null;
    let maxValidTs: number | null = null;

    for (const r of params.readings) {
      if (r.zoneId !== bp.zoneId) {
        continue;
      }
      if (bp.dataOrigin && r.dataOrigin !== bp.dataOrigin) {
        continue;
      }
      const ts = r.recordedAt.getTime();
      if (ts < startMs || ts >= endMs) {
        continue;
      }

      const dayKey = r.recordedAt.toISOString().slice(0, 10);
      const meter = meterById.get(r.meterId);
      let isEligiblePhysical = false;

      if (meter && meter.status !== 'FAULTY') {
        const lifecycle = resolveMeterLifecycleWindow(meter, startMs, endMs);
        const withinLifecycle =
          lifecycle.isEligibleStatus &&
          ts >= lifecycle.effectiveStartMs &&
          ts < lifecycle.effectiveEndMs;

        isEligiblePhysical =
          withinLifecycle &&
          isPhysicalQualityFlag(r.qualityFlag) &&
          hasTargetMetric(meter.meterType, r);
      }

      if (isEligiblePhysical) {
        validCoveredDays.add(dayKey);
        if (minValidTs === null || ts < minValidTs) {
          minValidTs = ts;
        }
        if (maxValidTs === null || ts > maxValidTs) {
          maxValidTs = ts;
        }
      } else {
        invalidObservationCount += 1;
        invalidDays.add(dayKey);
      }
    }

    let invalidOnlyDayCount = 0;
    for (const dayKey of invalidDays) {
      if (!validCoveredDays.has(dayKey)) {
        invalidOnlyDayCount += 1;
      }
    }
    const missingDaysCount = Math.max(0, expectedDays - validCoveredDays.size);
    const noDataDayCount = Math.max(0, missingDaysCount - invalidOnlyDayCount);

    if (validCoveredDays.size === 0 && invalidObservationCount === 0) {
      billingTelemetryMismatches.push({
        zoneId: bp.zoneId,
        zoneCode: bp.zoneCode,
        billingPeriodStart: bp.periodStart,
        billingPeriodEnd: bp.periodEnd,
        telemetryStart: null,
        telemetryEnd: null,
        missingDaysCount,
        invalidObservationCount: 0,
        invalidOnlyDayCount: 0,
        noDataDayCount,
        mismatchType: 'NO_TELEMETRY',
      });
    } else if (validCoveredDays.size === 0 && invalidObservationCount > 0) {
      billingTelemetryMismatches.push({
        zoneId: bp.zoneId,
        zoneCode: bp.zoneCode,
        billingPeriodStart: bp.periodStart,
        billingPeriodEnd: bp.periodEnd,
        telemetryStart: null,
        telemetryEnd: null,
        missingDaysCount,
        invalidObservationCount,
        invalidOnlyDayCount,
        noDataDayCount,
        mismatchType: 'INVALID_ONLY',
      });
    } else if (missingDaysCount > 0) {
      billingTelemetryMismatches.push({
        zoneId: bp.zoneId,
        zoneCode: bp.zoneCode,
        billingPeriodStart: bp.periodStart,
        billingPeriodEnd: bp.periodEnd,
        telemetryStart: minValidTs !== null ? new Date(minValidTs).toISOString().slice(0, 10) : null,
        telemetryEnd: maxValidTs !== null ? new Date(maxValidTs).toISOString().slice(0, 10) : null,
        missingDaysCount,
        invalidObservationCount,
        invalidOnlyDayCount,
        noDataDayCount,
        mismatchType: 'PARTIAL_COVERAGE',
      });
    }
  }

  return {
    summary: {
      totalExpectedSlots,
      activeExpectedSlots,
      totalObservedValidSlots,
      activeObservedValidSlots,
      totalCompletenessPct:
        totalExpectedSlots > 0
          ? round2(Math.min(100, (totalObservedValidSlots / totalExpectedSlots) * 100))
          : null,
      activeMeterCompletenessPct:
        activeExpectedSlots > 0
          ? round2(Math.min(100, (activeObservedValidSlots / activeExpectedSlots) * 100))
          : null,
      interpolatedSlotCount,
      suspectSlotCount,
      duplicateSlotCount,
      windowMismatchCount,
      boundaryPartialSlotCount,
      outOfLifecycleSlotCount,
      extraSlots,
      notYetInstalledMeterCount,
      faultyMeterCount,
      calibrationDueMeterCount,
      decommissionedMeterCount,
      missingMeasurementPeriods: billingTelemetryMismatches.filter(
        (m) => m.mismatchType === 'NO_TELEMETRY',
      ).length,
    },
    meters: meterRows,
    billingTelemetryMismatches,
    scheduleIssues: allScheduleIssues,
  };
}
