import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  anomalyStatusEnum,
  anomalyTypeEnum,
  calculationBasisEnum,
  dataOriginEnum,
  lossCauseCategoryEnum,
  severityLevelEnum,
} from './enums.ts';
import { users } from './identity.ts';
import { distributionZones, flowMeters, pipelineSegments } from './infrastructure.ts';
import { dataProvenanceBatches } from './provenance.ts';
import { waterBalanceSnapshots } from './water-balance.ts';

export const anomalyEvents = pgTable(
  'anomaly_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    zoneId: uuid('zone_id')
      .notNull()
      .references(() => distributionZones.id, { onDelete: 'restrict' }),
    pipelineSegmentId: uuid('pipeline_segment_id').references(() => pipelineSegments.id, {
      onDelete: 'set null',
    }),
    meterId: uuid('meter_id').references(() => flowMeters.id, { onDelete: 'set null' }),
    dedupKey: text('dedup_key'),
    anomalyType: anomalyTypeEnum('anomaly_type').notNull(),
    severity: severityLevelEnum('severity').notNull(),
    status: anomalyStatusEnum('status').notNull().default('NEW'),
    priorityScore: numeric('priority_score', { precision: 5, scale: 2 }),
    priorityBand: severityLevelEnum('priority_band'),
    priorityVersion: text('priority_version'),
    priorityFactorsJson: jsonb('priority_factors_json').$type<Record<string, unknown>>(),
    detectedAt: timestamp('detected_at', { withTimezone: true }).notNull(),
    windowStart: timestamp('window_start', { withTimezone: true }).notNull(),
    windowEnd: timestamp('window_end', { withTimezone: true }).notNull(),
    observedValue: numeric('observed_value', { precision: 14, scale: 4 }).notNull(),
    baselineValue: numeric('baseline_value', { precision: 14, scale: 4 }).notNull(),
    deviationScore: numeric('deviation_score', { precision: 8, scale: 4 }).notNull(),
    unit: text('unit').notNull(),
    estimatedExcessKl: numeric('estimated_excess_kl', { precision: 14, scale: 3 }),
    calculationBasis: calculationBasisEnum('calculation_basis').notNull().default('MODEL_ESTIMATE'),
    engineName: text('engine_name').notNull(),
    engineVersion: text('engine_version').notNull(),
    explanationFactorsJson: jsonb('explanation_factors_json')
      .$type<Record<string, unknown>>()
      .notNull(),
    triagedBy: uuid('triaged_by').references(() => users.id, { onDelete: 'set null' }),
    triagedAt: timestamp('triaged_at', { withTimezone: true }),
    triageNotes: text('triage_notes'),
    rowVersion: integer('row_version').notNull().default(1),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    dataOrigin: dataOriginEnum('data_origin').notNull(),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => dataProvenanceBatches.id, { onDelete: 'restrict' }),
  },
  (table) => [
    index('idx_anomalies_zone_status').on(table.zoneId, table.status),
    index('idx_anomalies_severity_detected').on(table.severity, table.detectedAt),
    index('idx_anomalies_priority_detected').on(table.priorityScore.desc(), table.detectedAt.asc()),
    index('idx_anomalies_origin_window').on(table.dataOrigin, table.windowEnd.desc()),
    uniqueIndex('uq_anomalies_dedup_key')
      .on(table.dedupKey)
      .where(sql`${table.dedupKey} IS NOT NULL`),
    check('chk_anomalies_window_order', sql`${table.windowEnd} >= ${table.windowStart}`),
    check('chk_anomalies_row_version', sql`${table.rowVersion} >= 1`),
    check(
      'chk_anomalies_priority_score',
      sql`${table.priorityScore} IS NULL OR ${table.priorityScore} BETWEEN 0 AND 100`,
    ),
  ],
);

/**
 * Competing cause weights preventing any single anomaly or balance gap from
 * automatically claiming physical leakage before field verification.
 */
export const waterLossAssessments = pgTable(
  'water_loss_assessments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    anomalyId: uuid('anomaly_id').references(() => anomalyEvents.id, { onDelete: 'restrict' }),
    snapshotId: uuid('snapshot_id').references(() => waterBalanceSnapshots.id, {
      onDelete: 'restrict',
    }),
    zoneId: uuid('zone_id')
      .notNull()
      .references(() => distributionZones.id, { onDelete: 'restrict' }),
    causeCategory: lossCauseCategoryEnum('cause_category').notNull(),
    probabilityPct: numeric('probability_pct', { precision: 5, scale: 2 }).notNull(),
    calculationBasis: calculationBasisEnum('calculation_basis').notNull().default('MODEL_ESTIMATE'),
    evidenceSummary: text('evidence_summary').notNull(),
    isFieldVerified: boolean('is_field_verified').notNull().default(false),
    dataOrigin: dataOriginEnum('data_origin').notNull(),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => dataProvenanceBatches.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_loss_assessments_zone').on(table.zoneId),
    uniqueIndex('uq_loss_assessment_anomaly_cause')
      .on(table.anomalyId, table.causeCategory)
      .where(sql`${table.anomalyId} IS NOT NULL`),
    check('chk_loss_assessments_prob', sql`${table.probabilityPct} BETWEEN 0 AND 100`),
    check(
      'chk_loss_assessments_parent',
      sql`${table.anomalyId} IS NOT NULL OR ${table.snapshotId} IS NOT NULL`,
    ),
  ],
);

export const predictiveRiskScores = pgTable(
  'predictive_risk_scores',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    zoneId: uuid('zone_id')
      .notNull()
      .references(() => distributionZones.id, { onDelete: 'restrict' }),
    pipelineSegmentId: uuid('pipeline_segment_id').references(() => pipelineSegments.id, {
      onDelete: 'set null',
    }),
    modelName: text('model_name').notNull(),
    modelVersion: text('model_version').notNull(),
    calculationBasis: calculationBasisEnum('calculation_basis').notNull().default('MODEL_ESTIMATE'),
    forecastHorizonDays: integer('forecast_horizon_days').notNull(),
    riskScore: numeric('risk_score', { precision: 5, scale: 2 }).notNull(),
    riskBand: severityLevelEnum('risk_band').notNull(),
    uncertaintyBandPct: numeric('uncertainty_band_pct', { precision: 5, scale: 2 }).notNull(),
    contributingFactorsJson: jsonb('contributing_factors_json')
      .$type<Record<string, unknown>>()
      .notNull(),
    dataOrigin: dataOriginEnum('data_origin').notNull(),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => dataProvenanceBatches.id, { onDelete: 'restrict' }),
    computedAt: timestamp('computed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_risk_scores_zone_computed').on(table.zoneId, table.computedAt),
    check('chk_risk_score_range', sql`${table.riskScore} BETWEEN 0 AND 100`),
    check('chk_risk_horizon_positive', sql`${table.forecastHorizonDays} > 0`),
    check('chk_risk_uncertainty_range', sql`${table.uncertaintyBandPct} BETWEEN 0 AND 100`),
  ],
);
