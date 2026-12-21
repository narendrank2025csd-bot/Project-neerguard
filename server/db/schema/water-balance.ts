import { sql } from 'drizzle-orm';
import {
  check,
  date,
  index,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  calculationBasisEnum,
  dataOriginEnum,
  lossCauseCategoryEnum,
  qualityFlagEnum,
} from './enums.ts';
import { distributionZones } from './infrastructure.ts';
import { dataProvenanceBatches } from './provenance.ts';

export const consumptionRecords = pgTable(
  'consumption_records',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    zoneId: uuid('zone_id')
      .notNull()
      .references(() => distributionZones.id, { onDelete: 'restrict' }),
    periodStart: date('period_start').notNull(),
    periodEnd: date('period_end').notNull(),
    billedMeteredKl: numeric('billed_metered_kl', { precision: 14, scale: 3 }).notNull().default('0'),
    billedUnmeteredKl: numeric('billed_unmetered_kl', { precision: 14, scale: 3 }).notNull().default('0'),
    unbilledMeteredKl: numeric('unbilled_metered_kl', { precision: 14, scale: 3 }).notNull().default('0'),
    unbilledUnmeteredKl: numeric('unbilled_unmetered_kl', { precision: 14, scale: 3 }).notNull().default('0'),
    // Applied strictly ONCE to effective Billed Authorised Consumption
    billingLagAdjustmentKl: numeric('billing_lag_adjustment_kl', { precision: 14, scale: 3 })
      .notNull()
      .default('0'),
    estimationUncertaintyPct: numeric('estimation_uncertainty_pct', { precision: 5, scale: 2 })
      .notNull()
      .default('5.00'),
    dataOrigin: dataOriginEnum('data_origin').notNull(),
    qualityFlag: qualityFlagEnum('quality_flag').notNull(),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => dataProvenanceBatches.id, { onDelete: 'restrict' }),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_consumption_zone_period_origin').on(
      table.zoneId,
      table.periodStart,
      table.periodEnd,
      table.dataOrigin,
    ),
    check('chk_consumption_period_order', sql`${table.periodEnd} >= ${table.periodStart}`),
    check(
      'chk_consumption_non_negative_volumes',
      sql`${table.billedMeteredKl} >= 0 AND ${table.billedUnmeteredKl} >= 0 AND ${table.unbilledMeteredKl} >= 0 AND ${table.unbilledUnmeteredKl} >= 0`,
    ),
  ],
);

/**
 * Persisted snapshots produced by shared/water-balance.ts (IWA-TS-1.0.0).
 * Stores derived balance quantities separately from measured telemetry and
 * retains full assumptions metadata for reproducibility and auditability.
 */
export const waterBalanceSnapshots = pgTable(
  'water_balance_snapshots',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    zoneId: uuid('zone_id')
      .notNull()
      .references(() => distributionZones.id, { onDelete: 'restrict' }),
    periodStart: date('period_start').notNull(),
    periodEnd: date('period_end').notNull(),
    calculationVersion: text('calculation_version').notNull(),
    calculationBasis: calculationBasisEnum('calculation_basis').notNull().default('DERIVED_BALANCE'),
    sivInflowKl: numeric('siv_inflow_kl', { precision: 14, scale: 3 }).notNull(),
    sivExportKl: numeric('siv_export_kl', { precision: 14, scale: 3 }).notNull().default('0'),
    systemInputVolumeKl: numeric('system_input_volume_kl', { precision: 14, scale: 3 }).notNull(),
    billedAuthorisedKl: numeric('billed_authorised_kl', { precision: 14, scale: 3 }).notNull(),
    unbilledAuthorisedKl: numeric('unbilled_authorised_kl', { precision: 14, scale: 3 }).notNull(),
    authorisedConsumptionKl: numeric('authorised_consumption_kl', { precision: 14, scale: 3 }).notNull(),
    nrwKl: numeric('nrw_kl', { precision: 14, scale: 3 }).notNull(),
    nrwPct: numeric('nrw_pct', { precision: 6, scale: 2 }),
    ufwKl: numeric('ufw_kl', { precision: 14, scale: 3 }).notNull(),
    ufwPct: numeric('ufw_pct', { precision: 6, scale: 2 }),
    apparentLossesEstKl: numeric('apparent_losses_est_kl', { precision: 14, scale: 3 }).notNull(),
    // Signed value: negative values signal over-accounted / metering anomalies
    estimatedResidualRealLossKl: numeric('estimated_residual_real_loss_kl', {
      precision: 14,
      scale: 3,
    }).notNull(),
    uncertaintyMarginKl: numeric('uncertainty_margin_kl', { precision: 14, scale: 3 }).notNull(),
    dataCompletenessPct: numeric('data_completeness_pct', { precision: 5, scale: 2 }).notNull(),
    confidenceScore: numeric('confidence_score', { precision: 5, scale: 2 }).notNull(),
    confidenceBand: text('confidence_band').notNull(),
    diagnosticFlagsJson: jsonb('diagnostic_flags_json').$type<string[]>().notNull(),
    assumptionsJson: jsonb('assumptions_json').$type<Record<string, unknown>>().notNull(),
    dominantHypothesis: lossCauseCategoryEnum('dominant_hypothesis').notNull(),
    dataOrigin: dataOriginEnum('data_origin').notNull(),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => dataProvenanceBatches.id, { onDelete: 'restrict' }),
    computedAt: timestamp('computed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_balance_zone_period_version').on(
      table.zoneId,
      table.periodStart,
      table.periodEnd,
      table.calculationVersion,
    ),
    index('idx_balance_zone_period').on(table.zoneId, table.periodEnd),
    check('chk_balance_period_order', sql`${table.periodEnd} >= ${table.periodStart}`),
    check('chk_balance_confidence', sql`${table.confidenceScore} BETWEEN 0 AND 100`),
    check('chk_balance_completeness', sql`${table.dataCompletenessPct} BETWEEN 0 AND 100`),
  ],
);
