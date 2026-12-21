import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { dataOriginEnum, qualityFlagEnum } from './enums.ts';
import { distributionZones, flowMeters } from './infrastructure.ts';
import { dataProvenanceBatches } from './provenance.ts';

/**
 * Time-series meter readings.
 *
 * Idempotency uses TWO partial unique indexes to avoid PostgreSQL's `NULL != NULL`
 * uniqueness bypass on nullable `external_event_id`:
 *   1. `uq_telemetry_meter_ext_event` for IoT/SCADA readings carrying externalEventId.
 *   2. `uq_telemetry_meter_window_null_ext` for manual/synthetic readings without one.
 *
 * Production partitioning note: when converting to monthly RANGE (recorded_at)
 * partitions, include `recorded_at` in every unique index per PostgreSQL rules.
 */
export const telemetryReadings = pgTable(
  'telemetry_readings',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    meterId: uuid('meter_id')
      .notNull()
      .references(() => flowMeters.id, { onDelete: 'restrict' }),
    zoneId: uuid('zone_id')
      .notNull()
      .references(() => distributionZones.id, { onDelete: 'restrict' }),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull(),
    flowRateLps: numeric('flow_rate_lps', { precision: 12, scale: 4 }),
    volumeKl: numeric('volume_kl', { precision: 14, scale: 4 }),
    pressureBar: numeric('pressure_bar', { precision: 6, scale: 3 }),
    readingWindowMinutes: integer('reading_window_minutes').notNull().default(60),
    dataOrigin: dataOriginEnum('data_origin').notNull(),
    qualityFlag: qualityFlagEnum('quality_flag').notNull(),
    externalEventId: text('external_event_id'),
    // SHA-256 of normalized measurement payload for conflict detection on retried IDs
    payloadHash: text('payload_hash').notNull(),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => dataProvenanceBatches.id, { onDelete: 'restrict' }),
    ingestedAt: timestamp('ingested_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_telemetry_meter_ext_event')
      .on(table.meterId, table.externalEventId)
      .where(sql`${table.externalEventId} IS NOT NULL`),
    uniqueIndex('uq_telemetry_meter_window_null_ext')
      .on(table.meterId, table.recordedAt, table.readingWindowMinutes, table.dataOrigin)
      .where(sql`${table.externalEventId} IS NULL`),
    index('idx_telemetry_zone_recorded').on(table.zoneId, table.recordedAt),
    index('idx_telemetry_meter_recorded').on(table.meterId, table.recordedAt),
    check(
      'chk_telemetry_has_measurement',
      sql`${table.flowRateLps} IS NOT NULL OR ${table.volumeKl} IS NOT NULL OR ${table.pressureBar} IS NOT NULL`,
    ),
    check(
      'chk_telemetry_non_negative',
      sql`(${table.flowRateLps} IS NULL OR ${table.flowRateLps} >= 0) AND (${table.volumeKl} IS NULL OR ${table.volumeKl} >= 0) AND (${table.pressureBar} IS NULL OR ${table.pressureBar} >= 0)`,
    ),
    check('chk_telemetry_window_positive', sql`${table.readingWindowMinutes} > 0`),
  ],
);
