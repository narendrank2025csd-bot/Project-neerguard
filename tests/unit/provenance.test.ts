import { describe, expect, it } from 'vitest';
import { isSyntheticOrigin, provenanceMetaSchema } from '../../shared/provenance.ts';

describe('Data provenance schema validation', () => {
  it('accepts strict provenance metadata with separated origin and calculation basis', () => {
    const parsed = provenanceMetaSchema.safeParse({
      batchCode: 'SYNTH-TN-DEMO-V1',
      dataOrigin: 'SYNTHETIC_DEMO',
      calculationBasis: 'DERIVED_BALANCE',
      qualityFlag: 'SIMULATED',
      isSynthetic: true,
      recordedAt: '2026-12-20T12:00:00Z',
      sourceLabel: 'Synthetic Tamil Nadu DMA Development Batch',
    });

    expect(parsed.success).toBe(true);
    expect(isSyntheticOrigin('SYNTHETIC_DEMO')).toBe(true);
    expect(isSyntheticOrigin('SENSOR_IOT')).toBe(false);
  });

  it('rejects unknown fields to prevent injection of unvalidated provenance attributes', () => {
    const parsed = provenanceMetaSchema.safeParse({
      batchCode: 'LIVE-001',
      dataOrigin: 'SENSOR_IOT',
      calculationBasis: 'MEASURED',
      qualityFlag: 'VERIFIED',
      isSynthetic: false,
      recordedAt: '2026-12-20T12:00:00Z',
      sourceLabel: 'Field Flow Meter',
      injectedField: 'bad',
    });

    expect(parsed.success).toBe(false);
  });
});
