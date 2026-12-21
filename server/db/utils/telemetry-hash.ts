import crypto from 'node:crypto';
import type { DataOrigin } from '../../../shared/enums.ts';

export interface TelemetryPayloadFields {
  meterId: string;
  recordedAtIso: string;
  flowRateLps: string | null;
  volumeKl: string | null;
  pressureBar: string | null;
  readingWindowMinutes: number;
  dataOrigin: DataOrigin;
}

/**
 * Normalizes numeric strings to fixed precision before hashing so equivalent
 * representations such as "12.5" and "12.5000" produce the exact same hash.
 */
function normalizeDecimal(value: string | null, fractionDigits: number): string | null {
  if (value === null) {
    return null;
  }
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    throw new Error(`Invalid numeric telemetry measurement: ${value}`);
  }
  return numeric.toFixed(fractionDigits);
}

export function computeTelemetryPayloadHash(fields: TelemetryPayloadFields): string {
  const canonicalPayload = {
    meterId: fields.meterId,
    recordedAtIso: new Date(fields.recordedAtIso).toISOString(),
    flowRateLps: normalizeDecimal(fields.flowRateLps, 4),
    volumeKl: normalizeDecimal(fields.volumeKl, 4),
    pressureBar: normalizeDecimal(fields.pressureBar, 3),
    readingWindowMinutes: fields.readingWindowMinutes,
    dataOrigin: fields.dataOrigin,
  };

  return crypto
    .createHash('sha256')
    .update(JSON.stringify(canonicalPayload))
    .digest('hex');
}

export function hasAtLeastOneMeasurement(fields: {
  flowRateLps: string | null;
  volumeKl: string | null;
  pressureBar: string | null;
}): boolean {
  return (
    fields.flowRateLps !== null ||
    fields.volumeKl !== null ||
    fields.pressureBar !== null
  );
}
