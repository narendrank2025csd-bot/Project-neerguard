import type {
  AnomalyStatus,
  AnomalyType,
  LossCauseCategory,
  SeverityLevel,
} from './enums.ts';

export const LEAKAGE_PRIORITY_VERSION = 'LI-PRIORITY-1.0.0' as const;

export const TERMINAL_ANOMALY_STATUSES: readonly AnomalyStatus[] = [
  'RESOLVED',
  'FALSE_POSITIVE',
  'AUTHORIZED_UNMETERED',
] as const;

export type MeterOperationalStatus = 'ACTIVE' | 'CALIBRATION_DUE' | 'FAULTY' | 'DECOMMISSIONED';
export type PipeMaterialCode = 'AC' | 'CI' | 'PSC' | 'MS' | 'DI' | 'PVC' | 'HDPE' | 'OTHER';
export type BalanceSnapshotStatus =
  | 'RESIDUAL_EXCEEDS_UNCERTAINTY'
  | 'WITHIN_UNCERTAINTY_BAND'
  | 'MISSING'
  | 'INVALID_SIV'
  | 'INCOMPLETE_METER_DATA'
  | 'OVER_ACCOUNTED_SUSPECT';

export type PriorityConfidenceBand = 'HIGH' | 'MEDIUM' | 'LOW';

export interface LeakagePriorityInput {
  severity: SeverityLevel;
  zScore: number | null;
  deltaPct: number | null;
  corroboratedSignals: readonly string[];

  estimatedExcessKl: number | null;
  windowDays: number;
  zoneSivMld: number | null;

  balanceStatus: BalanceSnapshotStatus;
  estimatedResidualRealLossKl?: number | null;
  uncertaintyMarginKl?: number | null;

  hasPipeContext: boolean;
  pipeConditionScore?: number | null;
  pipeInstalledYear?: number | null;
  pipeMaterial?: PipeMaterialCode | null;
  referenceYear?: number;

  repeatCount30d: number;
  caseAgeDays: number;
  status?: AnomalyStatus;

  meterStatus: MeterOperationalStatus | null;
  sensorCalibrationWarning?: boolean;
  dataCompletenessPct: number | null;
  scheduleContextMissing: boolean;
}

export interface LeakagePriorityFactors {
  version: typeof LEAKAGE_PRIORITY_VERSION;
  sAnomaly: number;
  sLoss: number;
  sBalance: number;
  sAsset: number;
  sPersistence: number;
  subtotal: number;
  pUncertaintyRaw: number;
  pUncertainty: number;
  uncappedPriorityScore: number;
  priorityScore: number;
  priorityBand: SeverityLevel;
  priorityCapApplied: 'SCHEDULE_CONTEXT_MISSING_CAP_44' | null;

  confidenceDeductions: number;
  confidenceCorrBonus: number;
  uncappedConfidenceScore: number;
  confidenceScore: number;
  confidenceBand: PriorityConfidenceBand;
  confidenceCapApplied:
    | 'HARD_CAP_45_SCHEDULE_MISSING'
    | 'HARD_CAP_45_METER_FAULTY'
    | 'HARD_CAP_49_LOW_COMPLETENESS'
    | null;

  flags: readonly string[];
  details: {
    anomalyBase: number;
    anomalyStatPts: number;
    anomalyCorrPts: number;
    lossMethod: 'ZONE_SIV_RATIO' | 'ABSOLUTE_FALLBACK' | 'UNQUANTIFIED';
    assetCondPts: number;
    assetAgePts: number;
    assetMatPts: number;
    persistenceRepeatPts: number;
    persistenceAgePts: number;
    uniqueCorroborations: readonly string[];
  };
}

export function clamp(lo: number, hi: number, value: number): number {
  if (!Number.isFinite(value)) {
    return lo;
  }
  return Math.max(lo, Math.min(hi, value));
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function classifyPriorityBand(score: number): SeverityLevel {
  if (score >= 80) return 'CRITICAL';
  if (score >= 60) return 'HIGH';
  if (score >= 35) return 'MEDIUM';
  return 'LOW';
}

export function classifyPriorityConfidenceBand(score: number): PriorityConfidenceBand {
  if (score >= 75) return 'HIGH';
  if (score >= 50) return 'MEDIUM';
  return 'LOW';
}

const SEVERITY_BASE_POINTS: Readonly<Record<SeverityLevel, number>> = {
  CRITICAL: 18,
  HIGH: 14,
  MEDIUM: 9,
  LOW: 4,
};

const PIPE_MATERIAL_RISK_POINTS: Readonly<Record<PipeMaterialCode, number>> = {
  AC: 2.0,
  CI: 2.0,
  PSC: 1.5,
  MS: 1.0,
  DI: 0.5,
  PVC: 0.5,
  HDPE: 0.0,
  OTHER: 0.5,
};

/**
 * Pure, deterministic LI-PRIORITY-1.0.0 scoring engine.
 * Keeps operational priority strictly separate from analytical confidence,
 * prevents missing data from inflating scores, and suppresses corroboration
 * bonuses whenever any hard confidence cap applies.
 */
export function computeLeakagePriority(input: LeakagePriorityInput): LeakagePriorityFactors {
  const flags: string[] = [];

  const uniqueCorr = [...new Set(input.corroboratedSignals.map((s) => s.trim()).filter(Boolean))];

  // A. S_anomaly (0-35)
  const anomalyBase = SEVERITY_BASE_POINTS[input.severity];
  let anomalyStatPts = 0;
  if (input.zScore !== null && Number.isFinite(input.zScore)) {
    anomalyStatPts = clamp(0, 10, ((Math.abs(input.zScore) - 2.0) / 3.0) * 10);
  } else if (input.deltaPct !== null && Number.isFinite(input.deltaPct)) {
    anomalyStatPts = clamp(0, 6, ((Math.abs(input.deltaPct) - 20) / 40) * 6);
  }
  const anomalyCorrPts = Math.min(7, uniqueCorr.length * 3.5);
  const sAnomaly = round2(clamp(0, 35, anomalyBase + anomalyStatPts + anomalyCorrPts));

  // B. S_loss (0-25)
  let sLoss = 0;
  let lossMethod: 'ZONE_SIV_RATIO' | 'ABSOLUTE_FALLBACK' | 'UNQUANTIFIED' = 'UNQUANTIFIED';
  if (
    input.estimatedExcessKl === null ||
    !Number.isFinite(input.estimatedExcessKl) ||
    input.estimatedExcessKl <= 0
  ) {
    sLoss = 0;
    lossMethod = 'UNQUANTIFIED';
    flags.push('LOSS_MAGNITUDE_UNQUANTIFIED');
  } else {
    const safeDays = Math.max(1, Number.isFinite(input.windowDays) ? input.windowDays : 1);
    const excessKlDay = input.estimatedExcessKl / safeDays;
    if (input.zoneSivMld !== null && Number.isFinite(input.zoneSivMld) && input.zoneSivMld > 0) {
      const sharePct = (excessKlDay / (input.zoneSivMld * 1000)) * 100;
      sLoss = clamp(0, 25, round2((sharePct / 15) * 25));
      lossMethod = 'ZONE_SIV_RATIO';
    } else {
      sLoss = clamp(0, 10, round2((excessKlDay / 500) * 10));
      lossMethod = 'ABSOLUTE_FALLBACK';
      flags.push('ZONE_SIV_MISSING_FOR_LOSS_RATIO');
    }
  }

  // C. S_balance (0-20) — canonical same-origin Stage 7 snapshot only
  let sBalance = 0;
  if (input.balanceStatus === 'RESIDUAL_EXCEEDS_UNCERTAINTY') {
    const residual = input.estimatedResidualRealLossKl ?? 0;
    const uncertainty = Math.max(1, input.uncertaintyMarginKl ?? 1);
    sBalance = clamp(10, 20, round2(10 + Math.min(10, ((residual - uncertainty) / uncertainty) * 5)));
  } else if (input.balanceStatus === 'WITHIN_UNCERTAINTY_BAND') {
    sBalance = 3;
  } else {
    sBalance = 0;
    if (input.balanceStatus === 'OVER_ACCOUNTED_SUSPECT') {
      flags.push('OVER_ACCOUNTED_SUSPECT');
    } else if (input.balanceStatus === 'MISSING') {
      flags.push('BALANCE_SNAPSHOT_MISSING');
    } else {
      flags.push(`BALANCE_${input.balanceStatus}`);
    }
  }

  // D. S_asset (0-10)
  let assetCondPts = 0;
  let assetAgePts = 0;
  let assetMatPts = 0;
  let sAsset = 0;
  if (!input.hasPipeContext) {
    flags.push('ASSET_CONTEXT_MISSING');
  } else {
    const refYear = input.referenceYear ?? new Date().getUTCFullYear();
    if (input.pipeConditionScore !== null && input.pipeConditionScore !== undefined && Number.isFinite(input.pipeConditionScore)) {
      assetCondPts = clamp(0, 4, ((100 - clamp(0, 100, input.pipeConditionScore)) / 100) * 4);
    }
    if (input.pipeInstalledYear !== null && input.pipeInstalledYear !== undefined && Number.isFinite(input.pipeInstalledYear)) {
      assetAgePts = clamp(0, 4, (Math.max(0, refYear - input.pipeInstalledYear) / 40) * 4);
    }
    if (input.pipeMaterial) {
      assetMatPts = PIPE_MATERIAL_RISK_POINTS[input.pipeMaterial] ?? 0.5;
    }
    sAsset = round2(clamp(0, 10, assetCondPts + assetAgePts + assetMatPts));
  }

  // E. S_persistence (0-10)
  const isTerminal = input.status !== undefined && TERMINAL_ANOMALY_STATUSES.includes(input.status);
  const safeRepeat = Math.max(0, Math.floor(Number.isFinite(input.repeatCount30d) ? input.repeatCount30d : 0));
  const safeAgeDays = isTerminal ? 0 : Math.max(0, Number.isFinite(input.caseAgeDays) ? input.caseAgeDays : 0);
  const persistenceRepeatPts = Math.min(6, safeRepeat * 2);
  const persistenceAgePts = clamp(0, 4, (safeAgeDays / 14) * 4);
  const sPersistence = round2(clamp(0, 10, persistenceRepeatPts + persistenceAgePts));

  const subtotal = round2(sAnomaly + sLoss + sBalance + sAsset + sPersistence);

  // F. P_uncertainty (0-30 capped)
  const isFaulty = input.meterStatus === 'FAULTY';
  const hasCalWarn =
    !isFaulty && (input.meterStatus === 'CALIBRATION_DUE' || Boolean(input.sensorCalibrationWarning));

  let pUncertaintyRaw = 0;
  if (isFaulty) {
    pUncertaintyRaw += 15;
    flags.push('METER_FAULTY');
  } else if (hasCalWarn) {
    pUncertaintyRaw += 12;
    flags.push('METER_CALIBRATION_DUE');
  }

  if (input.dataCompletenessPct === null || !Number.isFinite(input.dataCompletenessPct)) {
    pUncertaintyRaw += 8;
    flags.push('COMPLETENESS_UNKNOWN');
  } else if (input.dataCompletenessPct < 70) {
    pUncertaintyRaw += 10;
    flags.push('COMPLETENESS_BELOW_70');
  }

  if (input.balanceStatus === 'OVER_ACCOUNTED_SUSPECT') {
    pUncertaintyRaw += 10;
  }

  if (input.scheduleContextMissing) {
    pUncertaintyRaw += 15;
    flags.push('SCHEDULE_CONTEXT_MISSING');
  }

  const pUncertainty = Math.min(30, pUncertaintyRaw);
  const uncappedPriorityScore = round2(subtotal - pUncertainty);
  const priorityCapApplied = input.scheduleContextMissing ? 'SCHEDULE_CONTEXT_MISSING_CAP_44' : null;
  const priorityScore = clamp(
    0,
    100,
    round2(input.scheduleContextMissing ? Math.min(uncappedPriorityScore, 44) : uncappedPriorityScore),
  );
  const priorityBand = classifyPriorityBand(priorityScore);

  // Confidence score (0-100, separate from priority)
  let confidenceDeductions = 0;
  if (input.dataCompletenessPct === null || !Number.isFinite(input.dataCompletenessPct) || input.dataCompletenessPct < 70) {
    confidenceDeductions += 25;
  } else if (input.dataCompletenessPct < 90) {
    confidenceDeductions += 10;
  }

  if (isFaulty) {
    confidenceDeductions += 30;
  } else if (hasCalWarn) {
    confidenceDeductions += 20;
  }

  if (input.scheduleContextMissing) {
    confidenceDeductions += 25;
  }

  if (input.balanceStatus === 'OVER_ACCOUNTED_SUSPECT') {
    confidenceDeductions += 20;
  }

  if (input.zScore === null || !Number.isFinite(input.zScore)) {
    confidenceDeductions += 10;
  }

  if (
    input.estimatedExcessKl === null ||
    !Number.isFinite(input.estimatedExcessKl) ||
    input.estimatedExcessKl <= 0
  ) {
    confidenceDeductions += 10;
  }

  if (input.balanceStatus === 'MISSING') {
    confidenceDeductions += 15;
  }

  const hardCap45 = input.scheduleContextMissing || isFaulty;
  const hardCap49 =
    !hardCap45 &&
    input.dataCompletenessPct !== null &&
    Number.isFinite(input.dataCompletenessPct) &&
    input.dataCompletenessPct < 70;

  // Corroboration bonus is strictly suppressed whenever any hard confidence cap applies
  const confidenceCorrBonus =
    hardCap45 || hardCap49 ? 0 : Math.min(10, uniqueCorr.length * 5);

  const uncappedConfidenceScore = clamp(0, 100, round2(100 - confidenceDeductions + confidenceCorrBonus));
  let confidenceScore = uncappedConfidenceScore;
  let confidenceCapApplied: LeakagePriorityFactors['confidenceCapApplied'] = null;

  if (hardCap45) {
    confidenceScore = Math.min(confidenceScore, 45);
    confidenceCapApplied = input.scheduleContextMissing
      ? 'HARD_CAP_45_SCHEDULE_MISSING'
      : 'HARD_CAP_45_METER_FAULTY';
  } else if (hardCap49) {
    confidenceScore = Math.min(confidenceScore, 49);
    confidenceCapApplied = 'HARD_CAP_49_LOW_COMPLETENESS';
  }

  confidenceScore = round2(confidenceScore);
  const confidenceBand = classifyPriorityConfidenceBand(confidenceScore);

  return {
    version: LEAKAGE_PRIORITY_VERSION,
    sAnomaly,
    sLoss,
    sBalance,
    sAsset,
    sPersistence,
    subtotal,
    pUncertaintyRaw,
    pUncertainty,
    uncappedPriorityScore,
    priorityScore,
    priorityBand,
    priorityCapApplied,

    confidenceDeductions,
    confidenceCorrBonus,
    uncappedConfidenceScore,
    confidenceScore,
    confidenceBand,
    confidenceCapApplied,

    flags,
    details: {
      anomalyBase,
      anomalyStatPts: round2(anomalyStatPts),
      anomalyCorrPts: round2(anomalyCorrPts),
      lossMethod,
      assetCondPts: round2(assetCondPts),
      assetAgePts: round2(assetAgePts),
      assetMatPts: round2(assetMatPts),
      persistenceRepeatPts: round2(persistenceRepeatPts),
      persistenceAgePts: round2(persistenceAgePts),
      uniqueCorroborations: uniqueCorr,
    },
  };
}

export interface InitialCauseWeightItem {
  causeCategory: LossCauseCategory;
  estimatedCauseWeightPct: number;
  evidenceSummary: string;
}

/**
 * Produces heuristic competing cause weights (NOT calibrated probabilities)
 * summing strictly to 100.00% so no anomaly automatically claims physical leakage.
 */
export function buildInitialCauseWeights(params: {
  anomalyType: AnomalyType;
  meterCalibrationWarning?: boolean;
  isOverAccounted?: boolean;
}): InitialCauseWeightItem[] {
  if (params.isOverAccounted) {
    return [
      {
        causeCategory: 'METER_INACCURACY',
        estimatedCauseWeightPct: 45,
        evidenceSummary: 'Negative balance residual points to inlet under-registration or metering drift.',
      },
      {
        causeCategory: 'DATA_ERROR',
        estimatedCauseWeightPct: 30,
        evidenceSummary: 'Over-accounted consumption may reflect duplicate billing or unit-entry errors.',
      },
      {
        causeCategory: 'BILLING_LAG',
        estimatedCauseWeightPct: 15,
        evidenceSummary: 'Billing cycle mismatch can temporarily push consumption above measured supply.',
      },
      {
        causeCategory: 'PHYSICAL_LEAKAGE',
        estimatedCauseWeightPct: 10,
        evidenceSummary: 'Residual possibility of concurrent physical loss pending meter audit.',
      },
    ];
  }

  if (params.anomalyType === 'METER_DRIFT_SUSPECTED' || params.meterCalibrationWarning) {
    return [
      {
        causeCategory: 'METER_INACCURACY',
        estimatedCauseWeightPct: 50,
        evidenceSummary: 'Calibration warning or drift indicator elevates metering inaccuracy weight.',
      },
      {
        causeCategory: 'PHYSICAL_LEAKAGE',
        estimatedCauseWeightPct: 25,
        evidenceSummary: 'Suspected real loss remains plausible until meter calibration is verified.',
      },
      {
        causeCategory: 'DATA_ERROR',
        estimatedCauseWeightPct: 15,
        evidenceSummary: 'Telemetry scaling or interval mismatches remain a competing explanation.',
      },
      {
        causeCategory: 'UNCLASSIFIED',
        estimatedCauseWeightPct: 10,
        evidenceSummary: 'Pending field evidence to classify residual variance.',
      },
    ];
  }

  if (params.anomalyType === 'NIGHT_FLOW_SPIKE') {
    return [
      {
        causeCategory: 'PHYSICAL_LEAKAGE',
        estimatedCauseWeightPct: 50,
        evidenceSummary: 'Sustained elevated minimum night flow (01:00–04:00 IST) is consistent with background leakage.',
      },
      {
        causeCategory: 'UNBILLED_AUTHORIZED',
        estimatedCauseWeightPct: 20,
        evidenceSummary: 'Night flushing, firefighting, or scheduled municipal tanker filling must be ruled out.',
      },
      {
        causeCategory: 'UNAUTHORIZED_USE',
        estimatedCauseWeightPct: 15,
        evidenceSummary: 'Unmetered nocturnal draw or bypass connections remain possible.',
      },
      {
        causeCategory: 'METER_INACCURACY',
        estimatedCauseWeightPct: 15,
        evidenceSummary: 'Zero-drift or low-flow meter noise requires verification before confirmation.',
      },
    ];
  }

  if (params.anomalyType === 'PRESSURE_DROP') {
    return [
      {
        causeCategory: 'PHYSICAL_LEAKAGE',
        estimatedCauseWeightPct: 55,
        evidenceSummary: 'Sustained pressure decline across valid intervals aligns with main or service-line burst.',
      },
      {
        causeCategory: 'UNBILLED_AUTHORIZED',
        estimatedCauseWeightPct: 20,
        evidenceSummary: 'Valve throttling, maintenance isolations, or supply rotation can lower pressure.',
      },
      {
        causeCategory: 'METER_INACCURACY',
        estimatedCauseWeightPct: 15,
        evidenceSummary: 'Pressure transducer drift or blockage must be excluded on site.',
      },
      {
        causeCategory: 'UNCLASSIFIED',
        estimatedCauseWeightPct: 10,
        evidenceSummary: 'Hydraulic network demand surges remain possible pending field check.',
      },
    ];
  }

  if (params.anomalyType === 'MASS_BALANCE_GAP') {
    return [
      {
        causeCategory: 'PHYSICAL_LEAKAGE',
        estimatedCauseWeightPct: 40,
        evidenceSummary: 'Positive residual exceeds balance uncertainty band; suspected real loss only.',
      },
      {
        causeCategory: 'UNAUTHORIZED_USE',
        estimatedCauseWeightPct: 25,
        evidenceSummary: 'Unmetered or illegal connections contribute directly to unexplained balance gaps.',
      },
      {
        causeCategory: 'METER_INACCURACY',
        estimatedCauseWeightPct: 20,
        evidenceSummary: 'Bulk inlet over-registration or consumer under-registration inflates NRW gap.',
      },
      {
        causeCategory: 'BILLING_LAG',
        estimatedCauseWeightPct: 15,
        evidenceSummary: 'Billing cut-off timing offsets can create temporary mass-balance residuals.',
      },
    ];
  }

  return [
    {
      causeCategory: 'PHYSICAL_LEAKAGE',
      estimatedCauseWeightPct: 40,
      evidenceSummary: 'Elevated flow/demand signal warrants field check for physical loss.',
    },
    {
      causeCategory: 'UNBILLED_AUTHORIZED',
      estimatedCauseWeightPct: 25,
      evidenceSummary: 'Operational schedule shift or authorised unmetered demand may explain the change.',
    },
    {
      causeCategory: 'UNAUTHORIZED_USE',
      estimatedCauseWeightPct: 20,
      evidenceSummary: 'Unrecorded consumption shifts require local verification.',
    },
    {
      causeCategory: 'METER_INACCURACY',
      estimatedCauseWeightPct: 15,
      evidenceSummary: 'Calibration or telemetry drift remains a competing hypothesis.',
    },
  ];
}
