import 'dotenv/config';
import {
  TN_ADMIN_DISTRICTS,
  TN_LOCAL_BODIES,
} from '../../../shared/tn-admin-directory.ts';
import { buildPoolConfig, loadDatabaseParams } from '../config.ts';
import pg from 'pg';

/**
 * Idempotently upserts the verified Tamil Nadu administrative directory
 * (`shared/tn-admin-directory.ts`) into PostgreSQL reference tables created by
 * migration 0011. Uses SQL_ADMIN_* credentials strictly for maintenance loads.
 */
async function syncAdminDirectory(): Promise<void> {
  const params = loadDatabaseParams({
    ...process.env,
    SQL_USER: process.env.SQL_ADMIN_USER ?? process.env.SQL_USER,
    SQL_PASSWORD: process.env.SQL_ADMIN_PASSWORD ?? process.env.SQL_PASSWORD,
  });

  const pool = new pg.Pool(buildPoolConfig(params));
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    for (const d of TN_ADMIN_DISTRICTS) {
      await client.query(
        `INSERT INTO tn_admin_districts (
           id, state_code, code, name_en, name_ta, alternate_names_json,
           active, effective_from, effective_to, source_id, verification_status,
           center_lat, center_lng, updated_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,NOW())
         ON CONFLICT (id) DO UPDATE SET
           name_en = EXCLUDED.name_en,
           name_ta = EXCLUDED.name_ta,
           alternate_names_json = EXCLUDED.alternate_names_json,
           active = EXCLUDED.active,
           effective_from = EXCLUDED.effective_from,
           effective_to = EXCLUDED.effective_to,
           source_id = EXCLUDED.source_id,
           verification_status = EXCLUDED.verification_status,
           updated_at = NOW()`,
        [
          d.id,
          d.stateCode,
          d.code,
          d.nameEn,
          d.nameTa,
          JSON.stringify(d.alternateNames),
          d.active,
          d.effectiveFrom,
          d.effectiveTo,
          d.sourceId,
          d.verificationStatus,
          d.centerLat,
          d.centerLng,
        ],
      );
    }

    for (const lb of TN_LOCAL_BODIES) {
      await client.query(
        `INSERT INTO tn_local_bodies (
           id, state_code, district_code, subdivision_id, parent_local_body_id,
           name_en, name_ta, local_body_type, urban_rural, active,
           effective_from, effective_to, source_id, verification_status,
           center_lat, center_lng, updated_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,NOW())
         ON CONFLICT (id) DO UPDATE SET
           district_code = EXCLUDED.district_code,
           name_en = EXCLUDED.name_en,
           name_ta = EXCLUDED.name_ta,
           local_body_type = EXCLUDED.local_body_type,
           urban_rural = EXCLUDED.urban_rural,
           active = EXCLUDED.active,
           effective_from = EXCLUDED.effective_from,
           effective_to = EXCLUDED.effective_to,
           source_id = EXCLUDED.source_id,
           verification_status = EXCLUDED.verification_status,
           updated_at = NOW()`,
        [
          lb.id,
          lb.stateCode,
          lb.districtCode,
          lb.subdivisionId,
          lb.parentLocalBodyId,
          lb.nameEn,
          lb.nameTa,
          lb.localBodyType,
          lb.urbanRural,
          lb.active,
          lb.effectiveFrom,
          lb.effectiveTo,
          lb.sourceId,
          lb.verificationStatus,
          lb.centerLat,
          lb.centerLng,
        ],
      );
    }

    await client.query('COMMIT');
    console.log(
      `Synced Tamil Nadu administrative directory: ${TN_ADMIN_DISTRICTS.length} districts, ${TN_LOCAL_BODIES.length} verified local bodies.`,
    );
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

syncAdminDirectory().catch((error) => {
  console.error('Directory sync failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});
