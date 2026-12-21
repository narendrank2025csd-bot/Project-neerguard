import {
  boolean,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { dataOriginEnum } from './enums.ts';

/**
 * Tracks every ingested or generated dataset batch so synthetic demos,
 * manual entries, operational imports, and IoT feeds remain auditable.
 */
export const dataProvenanceBatches = pgTable(
  'data_provenance_batches',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    batchCode: text('batch_code').notNull().unique(),
    dataOrigin: dataOriginEnum('data_origin').notNull(),
    sourceName: text('source_name').notNull(),
    sourceDescription: text('source_description').notNull(),
    isSynthetic: boolean('is_synthetic').notNull().default(true),
    generatorVersion: text('generator_version'),
    checksumSha256: text('checksum_sha256'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_provenance_batches_origin').on(table.dataOrigin)],
);

/**
 * Key-value system configuration (SLAs, default uncertainty parameters, tile URLs).
 * Never store secrets or API keys in this table.
 */
export const systemSettings = pgTable('system_settings', {
  key: text('key').primaryKey(),
  valueJson: jsonb('value_json').$type<Record<string, unknown>>().notNull(),
  description: text('description').notNull(),
  // Deliberately omits FK import cycle to users here; FK enforced explicitly in 0000_initial_schema.sql
  updatedBy: uuid('updated_by'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
