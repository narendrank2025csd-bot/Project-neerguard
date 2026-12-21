import { describe, expect, it } from 'vitest';
import { calculateWaterBalance } from '../../shared/water-balance.ts';

describe('calculateWaterBalance (IWA-TS-1.0.0)', () => {
  it('distinguishes NRW, UFW, apparent losses, and residual real loss without claiming measured leakage', () => {
    const result = calculateWaterBalance({
      periodDays: 30,
      inletVolumeKl: 10000,
      exportVolumeKl: 1000,
      inletUncertaintyPct: 2,
      exportUncertaintyPct: 2,
      billedMeteredKl: 5500,
      billedUnmeteredKl: 500,
      unbilledMeteredKl: 100,
      unbilledUnmeteredKl: 200,
      billingLagAdjustmentKl: 200,
      consumptionUncertaintyPct: 3,
      meterUnderRegistrationPct: 4,
      estimatedUnauthorisedKl: 150,
      dataHandlingErrorKl: 50,
      observedIntervals: 720,
      expectedIntervals: 720,
    });

    expect(result.sivKl).toBe(9000);
    expect(result.billedAuthorisedKl).toBe(6200); // 5500 + 500 + 200 lag (applied once)
    expect(result.unbilledAuthorisedKl).toBe(300);
    expect(result.authorisedConsumptionKl).toBe(6500);
    expect(result.nrwKl).toBe(2800); // SIV - BAC (includes UAC)
    expect(result.ufwKl).toBe(2500); // SIV - AC (excludes UAC)
    expect(result.apparentLosses.meterInaccuracyEstKl).toBe(220); // 4% of 5500 billed metered
    expect(result.apparentLosses.totalKl).toBe(420); // 220 + 150 + 50
    expect(result.estimatedResidualRealLossKl).toBe(2080);
    expect(result.isMeasuredLeakage).toBe(false);
    expect(result.calculationBasis).toBe('DERIVED_BALANCE');
    expect(result.dominantHypothesis).toBe('PHYSICAL_LEAKAGE');
    expect(result.diagnosticFlags).toContain('RESIDUAL_EXCEEDS_UNCERTAINTY');
  });

  it('does not classify water gap within uncertainty band as physical leakage', () => {
    const result = calculateWaterBalance({
      periodDays: 30,
      inletVolumeKl: 5000,
      exportVolumeKl: 0,
      inletUncertaintyPct: 5,
      exportUncertaintyPct: 0,
      billedMeteredKl: 4700,
      billedUnmeteredKl: 0,
      unbilledMeteredKl: 100,
      unbilledUnmeteredKl: 0,
      billingLagAdjustmentKl: 0,
      consumptionUncertaintyPct: 5,
      meterUnderRegistrationPct: 1,
      estimatedUnauthorisedKl: 0,
      dataHandlingErrorKl: 0,
      observedIntervals: 720,
      expectedIntervals: 720,
    });

    expect(result.ufwKl).toBe(200);
    expect(result.diagnosticFlags).toContain('WITHIN_UNCERTAINTY_BAND');
    expect(result.dominantHypothesis).toBe('METER_INACCURACY');
  });

  it('flags OVER_ACCOUNTED_SUSPECT rather than silently clamping negative residual losses', () => {
    const result = calculateWaterBalance({
      periodDays: 30,
      inletVolumeKl: 4000,
      exportVolumeKl: 0,
      inletUncertaintyPct: 2,
      exportUncertaintyPct: 0,
      billedMeteredKl: 4100,
      billedUnmeteredKl: 0,
      unbilledMeteredKl: 0,
      unbilledUnmeteredKl: 0,
      billingLagAdjustmentKl: 0,
      consumptionUncertaintyPct: 2,
      meterUnderRegistrationPct: 0,
      estimatedUnauthorisedKl: 0,
      dataHandlingErrorKl: 0,
      observedIntervals: 720,
      expectedIntervals: 720,
    });

    expect(result.estimatedResidualRealLossKl).toBeLessThan(0);
    expect(result.diagnosticFlags).toContain('OVER_ACCOUNTED_SUSPECT');
    expect(result.dominantHypothesis).toBe('DATA_ERROR');
  });

  it('suppresses percentage divisions when SIV <= 0 and caps confidence when telemetry is incomplete', () => {
    const invalid = calculateWaterBalance({
      periodDays: 30,
      inletVolumeKl: 100,
      exportVolumeKl: 200,
      inletUncertaintyPct: 2,
      exportUncertaintyPct: 2,
      billedMeteredKl: 0,
      billedUnmeteredKl: 0,
      unbilledMeteredKl: 0,
      unbilledUnmeteredKl: 0,
      billingLagAdjustmentKl: 0,
      consumptionUncertaintyPct: 5,
      meterUnderRegistrationPct: 0,
      estimatedUnauthorisedKl: 0,
      dataHandlingErrorKl: 0,
      observedIntervals: 100,
      expectedIntervals: 720,
    });

    expect(invalid.nrwPct).toBeNull();
    expect(invalid.ufwPct).toBeNull();
    expect(invalid.diagnosticFlags).toContain('INVALID_SIV');
    expect(invalid.diagnosticFlags).toContain('INCOMPLETE_METER_DATA');
    expect(invalid.confidenceBand).toBe('INSUFFICIENT_DATA');
  });
});
