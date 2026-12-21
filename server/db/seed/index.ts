import crypto from 'node:crypto';
import { withTransaction } from '../index.ts';
import { departments } from '../schema/identity.ts';
import {
  distributionZones,
  flowMeters,
  infrastructureAssets,
  pipelineSegments,
} from '../schema/infrastructure.ts';
import { administrativeUnits, districts, utilities } from '../schema/jurisdiction.ts';
import { anomalyEvents, waterLossAssessments } from '../schema/leakage.ts';
import { dataProvenanceBatches } from '../schema/provenance.ts';
import { telemetryReadings } from '../schema/telemetry.ts';
import { consumptionRecords, waterBalanceSnapshots } from '../schema/water-balance.ts';
import { SEED_ADMIN_UNITS } from './admin-units.ts';
import {
  SYNTHETIC_BATCH_CODE,
  SYNTHETIC_GENERATOR_VERSION,
  SYNTHETIC_ORIGIN,
  deterministicUuid,
} from './constants.ts';
import { SEED_DISTRICTS } from './districts.ts';
import { SEED_ASSETS, SEED_PIPELINES } from './infrastructure.ts';
import {
  SEED_ANOMALIES,
  SEED_ANOMALY_WINDOW_END,
  SEED_ANOMALY_WINDOW_START,
} from './leakage.ts';
import { SEED_METERS } from './meters.ts';
import { SEED_CONSUMPTION, buildSeedTelemetry } from './telemetry.ts';
import { SEED_DEPARTMENTS } from './users.ts';
import { SEED_UTILITIES } from './utilities.ts';
import { buildSeedWaterBalanceSnapshots } from './water-balance.ts';
import { SEED_ZONES } from './zones.ts';

/**
 * Pure dataset assembler usable in unit tests without a running PostgreSQL server.
 */
export function buildSyntheticDataset() {
  const telemetry = buildSeedTelemetry();
  const balanceSnapshots = buildSeedWaterBalanceSnapshots();
  const batchId = deterministicUuid('batch', SYNTHETIC_BATCH_CODE);

  const summary = {
    batchCode: SYNTHETIC_BATCH_CODE,
    utilities: SEED_UTILITIES.length,
    districts: SEED_DISTRICTS.length,
    adminUnits: SEED_ADMIN_UNITS.length,
    departments: SEED_DEPARTMENTS.length,
    zones: SEED_ZONES.length,
    pipelines: SEED_PIPELINES.length,
    assets: SEED_ASSETS.length,
    meters: SEED_METERS.length,
    telemetry: telemetry.length,
    consumption: SEED_CONSUMPTION.length,
    balanceSnapshots: balanceSnapshots.length,
    anomalies: SEED_ANOMALIES.length,
  };

  const checksumSha256 = crypto
    .createHash('sha256')
    .update(JSON.stringify(summary))
    .digest('hex');

  return {
    batchId,
    checksumSha256,
    utilities: SEED_UTILITIES,
    districts: SEED_DISTRICTS,
    adminUnits: SEED_ADMIN_UNITS,
    departments: SEED_DEPARTMENTS,
    zones: SEED_ZONES,
    pipelines: SEED_PIPELINES,
    assets: SEED_ASSETS,
    meters: SEED_METERS,
    telemetry,
    consumption: SEED_CONSUMPTION,
    balanceSnapshots,
    anomalies: SEED_ANOMALIES,
    summary,
  };
}

/**
 * Idempotent transactional seeder. Every INSERT uses `onConflictDoNothing()`
 * against deterministic IDs and unique constraints so re-running never
 * creates duplicate records.
 */
export async function runSyntheticSeed(): Promise<ReturnType<typeof buildSyntheticDataset>['summary']> {
  const dataset = buildSyntheticDataset();

  await withTransaction(async (tx) => {
    await tx
      .insert(dataProvenanceBatches)
      .values({
        id: dataset.batchId,
        batchCode: SYNTHETIC_BATCH_CODE,
        dataOrigin: SYNTHETIC_ORIGIN,
        sourceName: 'NEERGUARD Synthetic Tamil Nadu Development Dataset',
        sourceDescription:
          'Deterministic synthetic representation covering Chennai, Coimbatore, Madurai, and Tiruchirappalli. NOT real government infrastructure or operational data.',
        isSynthetic: true,
        generatorVersion: SYNTHETIC_GENERATOR_VERSION,
        checksumSha256: dataset.checksumSha256,
      })
      .onConflictDoNothing();

    for (const utility of dataset.utilities) {
      await tx
        .insert(utilities)
        .values({
          ...utility,
          isSyntheticRepresentation: true,
          batchId: dataset.batchId,
        })
        .onConflictDoNothing();
    }

    for (const department of dataset.departments) {
      await tx.insert(departments).values(department).onConflictDoNothing();
    }

    for (const district of dataset.districts) {
      await tx
        .insert(districts)
        .values({
          ...district,
          dataOrigin: SYNTHETIC_ORIGIN,
          batchId: dataset.batchId,
        })
        .onConflictDoNothing();
    }

    // Inserted in topological order (depth 0 -> 1 -> 2) so parent FK always exists
    const sortedUnits = [...dataset.adminUnits].sort((a, b) => a.depth - b.depth);
    for (const unit of sortedUnits) {
      await tx
        .insert(administrativeUnits)
        .values({
          ...unit,
          batchId: dataset.batchId,
        })
        .onConflictDoNothing();
    }

    for (const zone of dataset.zones) {
      await tx
        .insert(distributionZones)
        .values({
          ...zone,
          dataOrigin: SYNTHETIC_ORIGIN,
          batchId: dataset.batchId,
        })
        .onConflictDoNothing();
    }

    for (const pipe of dataset.pipelines) {
      await tx
        .insert(pipelineSegments)
        .values({
          ...pipe,
          dataOrigin: SYNTHETIC_ORIGIN,
          batchId: dataset.batchId,
        })
        .onConflictDoNothing();
    }

    for (const asset of dataset.assets) {
      await tx
        .insert(infrastructureAssets)
        .values({
          ...asset,
          dataOrigin: SYNTHETIC_ORIGIN,
          batchId: dataset.batchId,
        })
        .onConflictDoNothing();
    }

    for (const meter of dataset.meters) {
      await tx
        .insert(flowMeters)
        .values({
          ...meter,
          dataOrigin: SYNTHETIC_ORIGIN,
          batchId: dataset.batchId,
        })
        .onConflictDoNothing();
    }

    for (const row of dataset.telemetry) {
      await tx
        .insert(telemetryReadings)
        .values({
          ...row,
          batchId: dataset.batchId,
        })
        .onConflictDoNothing();
    }

    for (const consumption of dataset.consumption) {
      await tx
        .insert(consumptionRecords)
        .values({
          ...consumption,
          batchId: dataset.batchId,
        })
        .onConflictDoNothing();
    }

    for (const snap of dataset.balanceSnapshots) {
      await tx
        .insert(waterBalanceSnapshots)
        .values({
          id: snap.id,
          zoneId: snap.zoneId,
          periodStart: snap.periodStart,
          periodEnd: snap.periodEnd,
          calculationVersion: snap.result.calculationVersion,
          calculationBasis: snap.result.calculationBasis,
          sivInflowKl: snap.sivInflowKl,
          sivExportKl: snap.sivExportKl,
          systemInputVolumeKl: snap.result.sivKl.toFixed(3),
          billedAuthorisedKl: snap.result.billedAuthorisedKl.toFixed(3),
          unbilledAuthorisedKl: snap.result.unbilledAuthorisedKl.toFixed(3),
          authorisedConsumptionKl: snap.result.authorisedConsumptionKl.toFixed(3),
          nrwKl: snap.result.nrwKl.toFixed(3),
          nrwPct: snap.result.nrwPct === null ? null : snap.result.nrwPct.toFixed(2),
          ufwKl: snap.result.ufwKl.toFixed(3),
          ufwPct: snap.result.ufwPct === null ? null : snap.result.ufwPct.toFixed(2),
          apparentLossesEstKl: snap.result.apparentLosses.totalKl.toFixed(3),
          estimatedResidualRealLossKl: snap.result.estimatedResidualRealLossKl.toFixed(3),
          uncertaintyMarginKl: snap.result.uncertaintyMarginKl.toFixed(3),
          dataCompletenessPct: snap.result.dataCompletenessPct.toFixed(2),
          confidenceScore: snap.result.confidenceScore.toFixed(2),
          confidenceBand: snap.result.confidenceBand,
          diagnosticFlagsJson: snap.result.diagnosticFlags,
          assumptionsJson: snap.result.assumptions,
          dominantHypothesis: snap.result.dominantHypothesis,
          dataOrigin: SYNTHETIC_ORIGIN,
          batchId: dataset.batchId,
        })
        .onConflictDoNothing();
    }

    for (const anomaly of dataset.anomalies) {
      await tx
        .insert(anomalyEvents)
        .values({
          id: anomaly.id,
          zoneId: anomaly.zoneId,
          pipelineSegmentId: anomaly.pipelineSegmentId,
          meterId: anomaly.meterId,
          anomalyType: anomaly.anomalyType,
          severity: anomaly.severity,
          status: anomaly.status,
          detectedAt: SEED_ANOMALY_WINDOW_END,
          windowStart: SEED_ANOMALY_WINDOW_START,
          windowEnd: SEED_ANOMALY_WINDOW_END,
          observedValue: anomaly.observedValue,
          baselineValue: anomaly.baselineValue,
          deviationScore: anomaly.deviationScore,
          unit: anomaly.unit,
          estimatedExcessKl: anomaly.estimatedExcessKl,
          calculationBasis: 'MODEL_ESTIMATE',
          engineName: 'neerguard-seed-baseline',
          engineVersion: SYNTHETIC_GENERATOR_VERSION,
          explanationFactorsJson: { note: anomaly.evidenceSummary, synthetic: true },
          dataOrigin: SYNTHETIC_ORIGIN,
          batchId: dataset.batchId,
        })
        .onConflictDoNothing();

      await tx
        .insert(waterLossAssessments)
        .values({
          id: deterministicUuid('loss_assessment', anomaly.id),
          anomalyId: anomaly.id,
          snapshotId: null,
          zoneId: anomaly.zoneId,
          causeCategory: anomaly.causeHypothesis,
          probabilityPct: anomaly.causeHypothesis === 'PHYSICAL_LEAKAGE' ? '62.00' : '75.00',
          calculationBasis: 'MODEL_ESTIMATE',
          evidenceSummary: anomaly.evidenceSummary,
          isFieldVerified: false,
          dataOrigin: SYNTHETIC_ORIGIN,
          batchId: dataset.batchId,
        })
        .onConflictDoNothing();
    }
  }, 'synthetic Tamil Nadu seed');

  return dataset.summary;
}
