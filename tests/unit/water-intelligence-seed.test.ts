import { describe, expect, it } from 'vitest';
import { buildSyntheticDataset } from '../../server/db/seed/index.ts';
import { buildWaterIntelligenceSeedExtension } from '../../server/db/seed/water-intelligence-ext.ts';

describe('Stage 7 companion synthetic seed (SYNTH-TN-WI-EXT-V1)', () => {
  it('is deterministic, uses SYNTHETIC_DEMO origin, and never overlaps Stage 3 SYNTH-TN-DEMO-V1 snapshots', () => {
    const base = buildSyntheticDataset();
    const ext1 = buildWaterIntelligenceSeedExtension();
    const ext2 = buildWaterIntelligenceSeedExtension();

    expect(ext1.checksumSha256).toBe(ext2.checksumSha256);
    expect(ext1.batchCode).toBe('SYNTH-TN-WI-EXT-V1');
    expect(ext1.balanceSnapshots.length).toBe(10); // 2 months (Sep, Oct) x 5 DMAs

    // Combined with base Nov 2026 => 3 consecutive monthly periods across all 5 DMAs
    const allPeriods = [
      ...base.balanceSnapshots.map((s) => `${s.periodStart}:${s.periodEnd}`),
      ...ext1.balanceSnapshots.map((s) => `${s.periodStart}:${s.periodEnd}`),
    ];
    expect([...new Set(allPeriods)].sort()).toEqual([
      '2026-09-01:2026-09-30',
      '2026-10-01:2026-10-31',
      '2026-11-01:2026-11-30',
    ]);

    // Zero duplicate (zoneId, periodStart, periodEnd) keys across base + extension
    const combinedKeys = [
      ...base.balanceSnapshots.map((s) => `${s.zoneId}:${s.periodStart}:${s.periodEnd}`),
      ...ext1.balanceSnapshots.map((s) => `${s.zoneId}:${s.periodStart}:${s.periodEnd}`),
    ];
    expect(new Set(combinedKeys).size).toBe(combinedKeys.length);

    // Sub-daily hourly telemetry exists for DMA-CHE-01 (3 meters x 336 hours = 1008 rows)
    expect(ext1.subDailyTelemetry.length).toBe(1008);
    expect(ext1.subDailyTelemetry.every((r) => r.readingWindowMinutes === 60)).toBe(true);
    expect(ext1.subDailyTelemetry.every((r) => r.dataOrigin === 'SYNTHETIC_DEMO')).toBe(true);
    expect(ext1.subDailyTelemetry.some((r) => r.qualityFlag === 'MISSING_INTERPOLATED')).toBe(true);
    expect(ext1.subDailyTelemetry.some((r) => r.qualityFlag === 'SUSPECT')).toBe(true);
    expect(ext1.schedules.length).toBe(9);
  });
});
