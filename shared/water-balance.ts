import { z } from 'zod';
import { CALCULATION_BASES, type LossCauseCategory } from './enums.ts';

export const WATER_BALANCE_VERSION = 'IWA-TS-1.0.0' as const;

export const waterBalanceInputSchema = z.strictObject({
  periodDays: z.number().int().min(1).max(366),
  // System Input components (kL)
  inletVolumeKl: z.number().finite().min(0),
  exportVolumeKl: z.number().finite().min(0).default(0),
  inletUncertaintyPct: z.number().finite().min(0).max(50).default(2),
  exportUncertaintyPct: z.number().finite().min(0).max(50).default(2),

  // Authorised Consumption components (kL)
  billedMeteredKl: z.number().finite().min(0),
  billedUnmeteredKl: z.number().finite().min(0).default(0),
  unbilledMeteredKl: z.number().finite().min(0).default(0),
  unbilledUnmeteredKl: z.number().finite().min(0).default(0),
  // Applied ONCE to billed authorised consumption; never duplicated in apparent losses
  billingLagAdjustmentKl: z.number().finite().default(0),
  consumptionUncertaintyPct: z.number().finite().min(0).max(50).default(5),

  // Apparent Loss components (non-physical commercial/measurement losses)
  meterUnderRegistrationPct: z.number().finite().min(0).max(40).default(0),
  estimatedUnauthorisedKl: z.number().finite().min(0).default(0),
  dataHandlingErrorKl: z.number().finite().min(0).default(0),

  // Telemetry completeness
  observedIntervals: z.number().int().min(0),
  expectedIntervals: z.number().int().min(1),
});

export type WaterBalanceInput = z.infer<typeof waterBalanceInputSchema>;

export type BalanceDiagnosticFlag =
  | 'INVALID_SIV'
  | 'OVER_ACCOUNTED_SUSPECT'
  | 'WITHIN_UNCERTAINTY_BAND'
  | 'INCOMPLETE_METER_DATA'
  | 'RESIDUAL_EXCEEDS_UNCERTAINTY';

export type ConfidenceBand = 'HIGH' | 'MEDIUM' | 'LOW' | 'INSUFFICIENT_DATA';

export interface WaterBalanceResult {
  calculationVersion: typeof WATER_BALANCE_VERSION;
  calculationBasis: (typeof CALCULATION_BASES)[number];
  isMeasuredLeakage: false; // Invariant: derived balance never claims directly measured leakage
  unit: 'kL';
  periodDays: number;
  sivKl: number;
  sivMld: number;
  billedAuthorisedKl: number;
  unbilledAuthorisedKl: number;
  authorisedConsumptionKl: number;
  nrwKl: number;
  nrwPct: number | null;
  ufwKl: number;
  ufwPct: number | null;
  apparentLosses: {
    meterInaccuracyEstKl: number;
    unauthorisedUseEstKl: number;
    dataHandlingErrorKl: number;
    totalKl: number;
  };
  estimatedResidualRealLossKl: number;
  estimatedResidualRealLossPct: number | null;
  uncertaintyMarginKl: number;
  dataCompletenessPct: number;
  confidenceScore: number;
  confidenceBand: ConfidenceBand;
  dominantHypothesis: LossCauseCategory;
  diagnosticFlags: BalanceDiagnosticFlag[];
  assumptions: {
    billingLagAppliedOnceToBac: true;
    unauthorisedUseSource: 'EXPLICIT_VOLUME_NOT_FRACTION_OF_AC';
    meterUnderRegistrationPct: number;
    inletUncertaintyPct: number;
    exportUncertaintyPct: number;
    consumptionUncertaintyPct: number;
    residualClassificationNote: string;
  };
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/**
 * Classifies deterministic water-balance confidence band consistently across
 * single-zone calculations and multi-zone Command Centre aggregations.
 */
export function classifyConfidenceBand(params: {
  sivKl: number;
  dataCompletenessPct: number;
  confidenceScore: number;
  hasOverAccountedAnomaly?: boolean;
}): { confidenceScore: number; confidenceBand: ConfidenceBand } {
  if (params.sivKl <= 0) {
    return { confidenceScore: 0, confidenceBand: 'INSUFFICIENT_DATA' };
  }

  let score = round2(Math.max(0, Math.min(100, params.confidenceScore)));
  if (params.hasOverAccountedAnomaly) {
    score = Math.min(score, 40);
  }
  if (params.dataCompletenessPct < 70) {
    return { confidenceScore: Math.min(score, 55), confidenceBand: 'LOW' };
  }
  if (score >= 75) {
    return { confidenceScore: score, confidenceBand: 'HIGH' };
  }
  if (score >= 50) {
    return { confidenceScore: score, confidenceBand: 'MEDIUM' };
  }
  return { confidenceScore: score, confidenceBand: 'LOW' };
}

/**
 * Deterministic IWA-aligned water-balance calculator.
 * Distinguishes NRW, UFW (water losses), Apparent Losses, and Estimated Residual Real Losses.
 * Never classifies the entire NRW/UFW gap as physical leakage.
 */
export function calculateWaterBalance(rawInput: WaterBalanceInput): WaterBalanceResult {
  const input = waterBalanceInputSchema.parse(rawInput);
  const diagnosticFlags: BalanceDiagnosticFlag[] = [];

  const sivKl = round3(input.inletVolumeKl - input.exportVolumeKl);
  const sivMld = round3(sivKl / 1000 / input.periodDays);

  // Billing-lag adjustment is applied ONCE to effective Billed Authorised Consumption
  const billedAuthorisedKl = round3(
    input.billedMeteredKl + input.billedUnmeteredKl + input.billingLagAdjustmentKl,
  );
  const unbilledAuthorisedKl = round3(input.unbilledMeteredKl + input.unbilledUnmeteredKl);
  const authorisedConsumptionKl = round3(billedAuthorisedKl + unbilledAuthorisedKl);

  // NRW includes unbilled authorised consumption; UFW (water losses) excludes it
  const nrwKl = round3(sivKl - billedAuthorisedKl);
  const ufwKl = round3(sivKl - authorisedConsumptionKl);

  const meterInaccuracyEstKl = round3(
    input.billedMeteredKl * (input.meterUnderRegistrationPct / 100),
  );
  const unauthorisedUseEstKl = round3(input.estimatedUnauthorisedKl);
  const dataHandlingErrorKl = round3(input.dataHandlingErrorKl);
  const apparentTotalKl = round3(
    meterInaccuracyEstKl + unauthorisedUseEstKl + dataHandlingErrorKl,
  );

  // Residual is NOT clamped silently — negative values surface metering/billing anomalies
  const estimatedResidualRealLossKl = round3(ufwKl - apparentTotalKl);

  // 1-sigma root-sum-of-squares volumetric uncertainty propagation
  const uInlet = input.inletVolumeKl * (input.inletUncertaintyPct / 100);
  const uExport = input.exportVolumeKl * (input.exportUncertaintyPct / 100);
  const uSiv = Math.sqrt(uInlet ** 2 + uExport ** 2);
  const uCons = authorisedConsumptionKl * (input.consumptionUncertaintyPct / 100);
  const uncertaintyMarginKl = round3(Math.sqrt(uSiv ** 2 + uCons ** 2));

  const dataCompletenessPct = round2(
    Math.min(100, (input.observedIntervals / input.expectedIntervals) * 100),
  );

  let nrwPct: number | null = null;
  let ufwPct: number | null = null;
  let estimatedResidualRealLossPct: number | null = null;

  if (sivKl <= 0) {
    diagnosticFlags.push('INVALID_SIV');
  } else {
    nrwPct = round2((nrwKl / sivKl) * 100);
    ufwPct = round2((ufwKl / sivKl) * 100);
    estimatedResidualRealLossPct = round2((estimatedResidualRealLossKl / sivKl) * 100);
  }

  if (dataCompletenessPct < 70) {
    diagnosticFlags.push('INCOMPLETE_METER_DATA');
  }

  if (estimatedResidualRealLossKl < 0) {
    diagnosticFlags.push('OVER_ACCOUNTED_SUSPECT');
  } else if (Math.abs(ufwKl) <= uncertaintyMarginKl) {
    diagnosticFlags.push('WITHIN_UNCERTAINTY_BAND');
  } else if (estimatedResidualRealLossKl > uncertaintyMarginKl && dataCompletenessPct >= 70) {
    diagnosticFlags.push('RESIDUAL_EXCEEDS_UNCERTAINTY');
  }

  // Deterministic confidence score (0–100)
  let confidenceScore = 0;
  let confidenceBand: ConfidenceBand = 'INSUFFICIENT_DATA';
  if (sivKl > 0) {
    const relativeUncertaintyPct = Math.min(100, (uncertaintyMarginKl / sivKl) * 100);
    const meteredSharePct =
      authorisedConsumptionKl > 0
        ? Math.min(100, (input.billedMeteredKl / authorisedConsumptionKl) * 100)
        : 0;
    const rawScore =
      dataCompletenessPct * 0.45 +
      (100 - relativeUncertaintyPct * 2) * 0.35 +
      meteredSharePct * 0.2;
    const classified = classifyConfidenceBand({
      sivKl,
      dataCompletenessPct,
      confidenceScore: rawScore,
      hasOverAccountedAnomaly: diagnosticFlags.includes('OVER_ACCOUNTED_SUSPECT'),
    });
    confidenceScore = classified.confidenceScore;
    confidenceBand = classified.confidenceBand;
  }

  // Dominant hypothesis never defaults blindly to physical leakage
  let dominantHypothesis: LossCauseCategory = 'UNCLASSIFIED';
  if (diagnosticFlags.includes('INVALID_SIV') || diagnosticFlags.includes('OVER_ACCOUNTED_SUSPECT')) {
    dominantHypothesis = 'DATA_ERROR';
  } else if (diagnosticFlags.includes('WITHIN_UNCERTAINTY_BAND')) {
    dominantHypothesis = 'METER_INACCURACY';
  } else if (apparentTotalKl >= estimatedResidualRealLossKl && apparentTotalKl > 0) {
    if (meterInaccuracyEstKl >= unauthorisedUseEstKl && meterInaccuracyEstKl >= dataHandlingErrorKl) {
      dominantHypothesis = 'METER_INACCURACY';
    } else if (unauthorisedUseEstKl >= dataHandlingErrorKl) {
      dominantHypothesis = 'UNAUTHORIZED_USE';
    } else {
      dominantHypothesis = 'DATA_ERROR';
    }
  } else if (
    unbilledAuthorisedKl > 0 &&
    unbilledAuthorisedKl > Math.max(0, estimatedResidualRealLossKl)
  ) {
    dominantHypothesis = 'UNBILLED_AUTHORIZED';
  } else if (diagnosticFlags.includes('RESIDUAL_EXCEEDS_UNCERTAINTY')) {
    dominantHypothesis = 'PHYSICAL_LEAKAGE';
  }

  return {
    calculationVersion: WATER_BALANCE_VERSION,
    calculationBasis: 'DERIVED_BALANCE',
    isMeasuredLeakage: false,
    unit: 'kL',
    periodDays: input.periodDays,
    sivKl,
    sivMld,
    billedAuthorisedKl,
    unbilledAuthorisedKl,
    authorisedConsumptionKl,
    nrwKl,
    nrwPct,
    ufwKl,
    ufwPct,
    apparentLosses: {
      meterInaccuracyEstKl,
      unauthorisedUseEstKl,
      dataHandlingErrorKl,
      totalKl: apparentTotalKl,
    },
    estimatedResidualRealLossKl,
    estimatedResidualRealLossPct,
    uncertaintyMarginKl,
    dataCompletenessPct,
    confidenceScore,
    confidenceBand,
    dominantHypothesis,
    diagnosticFlags,
    assumptions: {
      billingLagAppliedOnceToBac: true,
      unauthorisedUseSource: 'EXPLICIT_VOLUME_NOT_FRACTION_OF_AC',
      meterUnderRegistrationPct: input.meterUnderRegistrationPct,
      inletUncertaintyPct: input.inletUncertaintyPct,
      exportUncertaintyPct: input.exportUncertaintyPct,
      consumptionUncertaintyPct: input.consumptionUncertaintyPct,
      residualClassificationNote:
        'Estimated residual real loss is derived from balance accounting and is NOT a directly measured leak volume. Field inspection is required to confirm leakage.',
    },
  };
}
