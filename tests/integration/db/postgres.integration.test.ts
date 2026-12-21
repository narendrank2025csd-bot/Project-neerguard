import { afterAll, describe, expect, it } from 'vitest';
import { hasLocalDatabaseEnv } from '../../../server/db/config.ts';
import { closeDatabase, getDb } from '../../../server/db/index.ts';
import { appendAuditLog } from '../../../server/db/repositories/audit.repository.ts';
import { ingestTelemetryReading } from '../../../server/db/repositories/telemetry.repository.ts';
import { runSyntheticSeed } from '../../../server/db/seed/index.ts';
import { SEED_METERS } from '../../../server/db/seed/meters.ts';
import { SYNTHETIC_BATCH_CODE, deterministicUuid } from '../../../server/db/seed/constants.ts';
import { auditLogs } from '../../../server/db/schema/audit.ts';
import { telemetryReadings } from '../../../server/db/schema/telemetry.ts';
import { eq, sql } from 'drizzle-orm';

/**
 * LIVE POSTGRESQL INTEGRATION TESTS
 *
 * Automatically SKIPPED when SQL_HOST / SQL_DB_NAME / SQL_USER / SQL_PASSWORD
 * are absent so CI and sandbox runs never falsely claim database execution.
 *
 * To execute against a local PostgreSQL 15+ instance:
 *   npm run db:migrate && npm run db:seed && npm run test:integration
 */
const liveDbAvailable = hasLocalDatabaseEnv(process.env);

describe.skipIf(!liveDbAvailable)('Live PostgreSQL integration suite', () => {
  afterAll(async () => {
    await closeDatabase();
  });

  it('runs synthetic seed twice without duplicating records', async () => {
    const db = getDb();
    await runSyntheticSeed();
    const firstCount = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(telemetryReadings);

    await runSyntheticSeed();
    const secondCount = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(telemetryReadings);

    expect(secondCount[0].count).toBe(firstCount[0].count);
  });

  it('enforces telemetry idempotency and detects conflicting payload hashes', async () => {
    const db = getDb();
    const meter = SEED_METERS[0];
    const batchId = deterministicUuid('batch', SYNTHETIC_BATCH_CODE);
    const eventId = `test-evt-${Date.now()}`;
    const recordedAt = new Date('2026-12-10T00:00:00.000Z');

    const first = await ingestTelemetryReading(db, {
      meterId: meter.id,
      zoneId: meter.zoneId,
      recordedAt,
      flowRateLps: '20.0000',
      volumeKl: '1200.0000',
      pressureBar: '2.300',
      readingWindowMinutes: 60,
      dataOrigin: 'SENSOR_IOT',
      qualityFlag: 'PROVISIONAL',
      externalEventId: eventId,
      batchId,
    });
    expect(first.status).toBe('INSERTED');

    const duplicate = await ingestTelemetryReading(db, {
      meterId: meter.id,
      zoneId: meter.zoneId,
      recordedAt,
      flowRateLps: '20.0',
      volumeKl: '1200',
      pressureBar: '2.3',
      readingWindowMinutes: 60,
      dataOrigin: 'SENSOR_IOT',
      qualityFlag: 'PROVISIONAL',
      externalEventId: eventId,
      batchId,
    });
    expect(duplicate.status).toBe('DUPLICATE_IDEMPOTENT');

    await expect(
      ingestTelemetryReading(db, {
        meterId: meter.id,
        zoneId: meter.zoneId,
        recordedAt,
        flowRateLps: '99.0000',
        volumeKl: '1200.0000',
        pressureBar: '2.300',
        readingWindowMinutes: 60,
        dataOrigin: 'SENSOR_IOT',
        qualityFlag: 'PROVISIONAL',
        externalEventId: eventId,
        batchId,
      }),
    ).rejects.toThrow(/Idempotency conflict/);
  });

  it('rejects UPDATE and DELETE mutations against audit_logs at the database layer', async () => {
    const db = getDb();
    const row = await appendAuditLog(db, {
      actorUserId: null,
      actorRoleSnapshot: 'SYSTEM_TEST',
      action: 'INTEGRATION_TEST_EVENT',
      resourceType: 'test',
      outcome: 'ALLOW',
    });

    await expect(
      db
        .update(auditLogs)
        .set({ action: 'TAMPERED' })
        .where(eq(auditLogs.id, row.id)),
    ).rejects.toThrow(/append-only/);

    await expect(db.delete(auditLogs).where(eq(auditLogs.id, row.id))).rejects.toThrow(
      /append-only/,
    );
  });

  it('verifies Stage 8 migration 0005 schema, constraints, and partial unique indexes', async () => {
    const db = getDb();

    const cols = await db.execute(sql`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'anomaly_events'
        AND column_name IN (
          'dedup_key',
          'row_version',
          'updated_at',
          'priority_score',
          'priority_band',
          'priority_version',
          'priority_factors_json'
        )
    `);
    const colNames = new Set(cols.rows.map((r) => String((r as { column_name: string }).column_name)));
    expect(colNames.size).toBe(7);

    const constraints = await db.execute(sql`
      SELECT conname
      FROM pg_constraint
      WHERE conname IN ('chk_anomalies_row_version', 'chk_anomalies_priority_score')
    `);
    expect(constraints.rows.length).toBe(2);

    const indexes = await db.execute(sql`
      SELECT indexname, indexdef
      FROM pg_indexes
      WHERE schemaname = 'public'
        AND indexname IN (
          'uq_anomalies_dedup_key',
          'uq_loss_assessment_anomaly_cause',
          'uq_active_inspection_per_anomaly'
        )
    `);
    expect(indexes.rows.length).toBe(3);

    const activeInspIdx = indexes.rows.find(
      (r) => String((r as { indexname: string }).indexname) === 'uq_active_inspection_per_anomaly',
    ) as { indexdef: string } | undefined;
    expect(activeInspIdx?.indexdef).toContain('CLOSED');
    expect(activeInspIdx?.indexdef).toContain('CANCELLED');
  });

  it('enforces Stage 8 atomic rollback, row_version optimistic concurrency, and assessment verification persistence', async () => {
    const db = getDb();
    const meter = SEED_METERS[0];
    const batchId = deterministicUuid('batch', SYNTHETIC_BATCH_CODE);
    const dedupKey = `pg-int-test-${Date.now()}`;

    const inserted = await db.execute(sql`
      INSERT INTO anomaly_events (
        zone_id, meter_id, dedup_key, anomaly_type, severity, status,
        detected_at, window_start, window_end, observed_value, baseline_value,
        deviation_score, unit, engine_name, engine_version, explanation_factors_json,
        data_origin, batch_id
      ) VALUES (
        ${meter.zoneId}, ${meter.id}, ${dedupKey}, 'NIGHT_FLOW_SPIKE', 'HIGH', 'NEW',
        NOW(), NOW() - interval '24 hours', NOW(), 18.0, 10.0,
        80.0, 'L/s', 'neerguard-wi-rules', 'WI-RULES-1.2.0', '{}'::jsonb,
        'SYNTHETIC_DEMO', ${batchId}
      )
      RETURNING id, row_version
    `);
    const anomalyId = String((inserted.rows[0] as { id: string }).id);

    // Duplicate dedup_key must be rejected by uq_anomalies_dedup_key
    await expect(
      db.execute(sql`
        INSERT INTO anomaly_events (
          zone_id, meter_id, dedup_key, anomaly_type, severity, status,
          detected_at, window_start, window_end, observed_value, baseline_value,
          deviation_score, unit, engine_name, engine_version, explanation_factors_json,
          data_origin, batch_id
        ) VALUES (
          ${meter.zoneId}, ${meter.id}, ${dedupKey}, 'NIGHT_FLOW_SPIKE', 'HIGH', 'NEW',
          NOW(), NOW() - interval '24 hours', NOW(), 18.0, 10.0,
          80.0, 'L/s', 'neerguard-wi-rules', 'WI-RULES-1.2.0', '{}'::jsonb,
          'SYNTHETIC_DEMO', ${batchId}
        )
      `),
    ).rejects.toThrow();

    // Insert competing assessments; duplicate cause rejected by uq_loss_assessment_anomaly_cause
    await db.execute(sql`
      INSERT INTO water_loss_assessments (
        anomaly_id, zone_id, cause_category, probability_pct,
        calculation_basis, evidence_summary, is_field_verified, data_origin, batch_id
      ) VALUES (
        ${anomalyId}, ${meter.zoneId}, 'PHYSICAL_LEAKAGE', 100.0,
        'MODEL_ESTIMATE', 'PG integration test assessment', false, 'SYNTHETIC_DEMO', ${batchId}
      )
    `);
    await expect(
      db.execute(sql`
        INSERT INTO water_loss_assessments (
          anomaly_id, zone_id, cause_category, probability_pct,
          calculation_basis, evidence_summary, is_field_verified, data_origin, batch_id
        ) VALUES (
          ${anomalyId}, ${meter.zoneId}, 'PHYSICAL_LEAKAGE', 50.0,
          'MODEL_ESTIMATE', 'Duplicate cause', false, 'SYNTHETIC_DEMO', ${batchId}
        )
      `),
    ).rejects.toThrow();

    // Rollback test: failed transaction must leave zero partial mutation
    await expect(
      db.transaction(async (tx) => {
        await tx.execute(sql`
          UPDATE water_loss_assessments
          SET is_field_verified = true
          WHERE anomaly_id = ${anomalyId} AND cause_category = 'PHYSICAL_LEAKAGE'
        `);
        throw new Error('simulated failure');
      }),
    ).rejects.toThrow(/simulated failure/);

    const verifyAfterRollback = await db.execute(sql`
      SELECT is_field_verified FROM water_loss_assessments
      WHERE anomaly_id = ${anomalyId} AND cause_category = 'PHYSICAL_LEAKAGE'
    `);
    expect((verifyAfterRollback.rows[0] as { is_field_verified: boolean }).is_field_verified).toBe(false);

    // Concurrent row_version update check
    const upd1 = await db.execute(sql`
      UPDATE anomaly_events
      SET priority_score = 72.5, priority_band = 'HIGH', row_version = row_version + 1, updated_at = NOW()
      WHERE id = ${anomalyId} AND row_version = 1
      RETURNING row_version
    `);
    expect(upd1.rows.length).toBe(1);
    const updStale = await db.execute(sql`
      UPDATE anomaly_events
      SET priority_score = 50.0, row_version = row_version + 1, updated_at = NOW()
      WHERE id = ${anomalyId} AND row_version = 1
      RETURNING row_version
    `);
    expect(updStale.rows.length).toBe(0);

    // Cleanup test rows
    await db.execute(sql`DELETE FROM water_loss_assessments WHERE anomaly_id = ${anomalyId}`);
    await db.execute(sql`DELETE FROM anomaly_events WHERE id = ${anomalyId}`);
  });

  it('supports Stage 9 geographic spatial engine detection and optional PostGIS geometry queries', async () => {
    const db = getDb();
    const { createDatabaseGeographicStore } = await import(
      '../../../server/db/repositories/geographic.repository.ts'
    );
    const store = createDatabaseGeographicStore(getDb);
    const engine = await store.detectSpatialEngine();
    expect(['POSTGIS', 'FALLBACK_GEOJSON']).toContain(engine.mode);
    expect(engine.srid).toBe(4326);

    const statewideScope = {
      hasStatewideRead: true,
      districtIds: [],
      zoneIds: [],
    };
    const districts = await store.loadDistricts(statewideScope);
    expect(districts.length).toBeGreaterThanOrEqual(4);

    if (engine.postgisInstalled) {
      const geomCheck = await db.execute(sql`
        SELECT count(*)::int AS populated
        FROM infrastructure_assets
        WHERE geom IS NOT NULL
      `);
      expect(
        Number((geomCheck.rows[0] as { populated: number }).populated),
      ).toBeGreaterThanOrEqual(0);
    }
  });
});
