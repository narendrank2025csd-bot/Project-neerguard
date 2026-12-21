import crypto from 'node:crypto';

export const SYNTHETIC_BATCH_CODE = 'SYNTH-TN-DEMO-V1' as const;
export const SYNTHETIC_GENERATOR_VERSION = '1.0.0' as const;
export const SYNTHETIC_ORIGIN = 'SYNTHETIC_DEMO' as const;
export const SYNTHETIC_QUALITY_FLAG = 'SIMULATED' as const;

// Fixed UTC anchor so repeated seed runs produce byte-identical records and timestamps
export const SEED_ANCHOR_DATE = '2026-12-01T00:00:00.000Z' as const;
export const SEED_BALANCE_PERIOD_START = '2026-11-01' as const;
export const SEED_BALANCE_PERIOD_END = '2026-11-30' as const;

/**
 * Generates a deterministic RFC-4122-shaped UUID from a natural key so
 * repeated seed runs reference the exact same primary and foreign keys.
 */
export function deterministicUuid(namespace: string, key: string): string {
  const hash = crypto
    .createHash('sha256')
    .update(`neerguard:${SYNTHETIC_BATCH_CODE}:${namespace}:${key}`)
    .digest('hex');

  const timeLow = hash.slice(0, 8);
  const timeMid = hash.slice(8, 12);
  const timeHi = `5${hash.slice(13, 16)}`;
  const clockSeq = ((parseInt(hash.slice(16, 18), 16) & 0x3f) | 0x80)
    .toString(16)
    .padStart(2, '0');
  const clockRest = hash.slice(18, 20);
  const node = hash.slice(20, 32);

  return `${timeLow}-${timeMid}-${timeHi}-${clockSeq}${clockRest}-${node}`;
}

/**
 * Deterministic PRNG (Mulberry32) used exclusively for synthetic demo telemetry.
 */
export function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
