import { and, eq, isNull } from 'drizzle-orm';
import type { DataOrigin, QualityFlag } from '../../../shared/enums.ts';
import { DatabaseError, wrapDatabaseError } from '../errors.ts';
import { telemetryReadings } from '../schema/telemetry.ts';
import {
  computeTelemetryPayloadHash,
  hasAtLeastOneMeasurement,
} from '../utils/telemetry-hash.ts';
import type { DbOrTx } from './audit.repository.ts';

export interface IngestTelemetryInput {
  meterId: string;
  zoneId: string;
  recordedAt: Date;
  flowRateLps: string | null;
  volumeKl: string | null;
  pressureBar: string | null;
  readingWindowMinutes: number;
  dataOrigin: DataOrigin;
  qualityFlag: QualityFlag;
  externalEventId: string | null;
  batchId: string;
}

export interface IngestTelemetryResult {
  status: 'INSERTED' | 'DUPLICATE_IDEMPOTENT';
  id: string;
  payloadHash: string;
}

async function findExistingTelemetry(db: DbOrTx, input: IngestTelemetryInput) {
  const condition =
    input.externalEventId !== null
      ? and(
          eq(telemetryReadings.meterId, input.meterId),
          eq(telemetryReadings.externalEventId, input.externalEventId),
        )
      : and(
          eq(telemetryReadings.meterId, input.meterId),
          eq(telemetryReadings.recordedAt, input.recordedAt),
          eq(telemetryReadings.readingWindowMinutes, input.readingWindowMinutes),
          eq(telemetryReadings.dataOrigin, input.dataOrigin),
          isNull(telemetryReadings.externalEventId),
        );

  const [row] = await db
    .select({ id: telemetryReadings.id, payloadHash: telemetryReadings.payloadHash })
    .from(telemetryReadings)
    .where(condition)
    .limit(1);

  return row ?? null;
}

function resolveExistingMatch(
  existing: { id: string; payloadHash: string },
  expectedPayloadHash: string,
  cause?: unknown,
): IngestTelemetryResult {
  if (existing.payloadHash !== expectedPayloadHash) {
    throw new DatabaseError(
      'CONFLICT',
      'Idempotency conflict: duplicate telemetry key received with different measurement payload',
      { cause },
    );
  }
  return {
    status: 'DUPLICATE_IDEMPOTENT',
    id: existing.id,
    payloadHash: expectedPayloadHash,
  };
}

/**
 * Idempotent telemetry ingestion repository:
 * - Identical retry (matching key + matching payloadHash) -> DUPLICATE_IDEMPOTENT
 * - Conflicting retry (matching key + different payloadHash) -> throws DatabaseError('CONFLICT')
 */
export async function ingestTelemetryReading(
  db: DbOrTx,
  input: IngestTelemetryInput,
): Promise<IngestTelemetryResult> {
  if (!hasAtLeastOneMeasurement(input)) {
    throw new DatabaseError(
      'CHECK_VIOLATION',
      'Telemetry reading must include at least one of flowRateLps, volumeKl, or pressureBar',
    );
  }

  const payloadHash = computeTelemetryPayloadHash({
    meterId: input.meterId,
    recordedAtIso: input.recordedAt.toISOString(),
    flowRateLps: input.flowRateLps,
    volumeKl: input.volumeKl,
    pressureBar: input.pressureBar,
    readingWindowMinutes: input.readingWindowMinutes,
    dataOrigin: input.dataOrigin,
  });

  try {
    const existing = await findExistingTelemetry(db, input);
    if (existing) {
      return resolveExistingMatch(existing, payloadHash);
    }

    const [inserted] = await db
      .insert(telemetryReadings)
      .values({
        meterId: input.meterId,
        zoneId: input.zoneId,
        recordedAt: input.recordedAt,
        flowRateLps: input.flowRateLps,
        volumeKl: input.volumeKl,
        pressureBar: input.pressureBar,
        readingWindowMinutes: input.readingWindowMinutes,
        dataOrigin: input.dataOrigin,
        qualityFlag: input.qualityFlag,
        externalEventId: input.externalEventId,
        payloadHash,
        batchId: input.batchId,
      })
      .returning({ id: telemetryReadings.id });

    return {
      status: 'INSERTED',
      id: inserted.id,
      payloadHash,
    };
  } catch (error) {
    const pgCode =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code)
        : undefined;

    if (pgCode === '23505') {
      const winner = await findExistingTelemetry(db, input);
      if (winner) {
        return resolveExistingMatch(winner, payloadHash, error);
      }
    }

    throw wrapDatabaseError(error, 'Failed to ingest telemetry reading');
  }
}
