import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { getDatabaseConfigDiagnostics, loadEnv } from '../../server/config/env.ts';
import {
  TN_ADMIN_DISTRICTS,
  TN_ADMIN_STATE,
  TN_LOCAL_BODIES,
  getAllAdminDistricts,
  getDirectoryCoverageSummary,
  getDistrictLocalBodyCounts,
  getLocalBodiesByDistrict,
  searchAdminLocations,
  validateLocationHierarchy,
} from '../../shared/tn-admin-directory.ts';

describe('Stage 15B — Tamil Nadu Administrative Directory integrity', () => {
  it('contains Tamil Nadu state and all 38 unique current revenue districts with EN/TA names', () => {
    expect(TN_ADMIN_STATE.code).toBe('TN');
    expect(TN_ADMIN_DISTRICTS).toHaveLength(38);

    const ids = new Set<string>();
    const codes = new Set<string>();
    const namesEn = new Set<string>();

    for (const d of TN_ADMIN_DISTRICTS) {
      expect(ids.has(d.id), `duplicate district id: ${d.id}`).toBe(false);
      expect(codes.has(d.code), `duplicate district code: ${d.code}`).toBe(false);
      expect(namesEn.has(d.nameEn.toLowerCase()), `duplicate district name: ${d.nameEn}`).toBe(
        false,
      );
      expect(d.nameEn.trim().length).toBeGreaterThan(0);
      expect(d.nameTa.trim().length).toBeGreaterThan(0);
      expect(d.stateCode).toBe('TN');
      expect(d.centerLat).toBeNull();
      expect(d.centerLng).toBeNull();
      ids.add(d.id);
      codes.add(d.code);
      namesEn.add(d.nameEn.toLowerCase());
    }
  });

  it('contains 25 verified urban Municipal Corporations and 37 verified rural District Panchayats (excluding wholly urban Chennai)', () => {
    const corporations = TN_LOCAL_BODIES.filter(
      (lb) => lb.localBodyType === 'MUNICIPAL_CORPORATION',
    );
    const districtPanchayats = TN_LOCAL_BODIES.filter(
      (lb) => lb.localBodyType === 'DISTRICT_PANCHAYAT',
    );

    expect(corporations).toHaveLength(25);
    expect(districtPanchayats).toHaveLength(37);
    expect(TN_LOCAL_BODIES).toHaveLength(62);

    const districtCodes = new Set(TN_ADMIN_DISTRICTS.map((d) => d.code));
    const localBodyIds = new Set<string>();

    for (const lb of TN_LOCAL_BODIES) {
      expect(localBodyIds.has(lb.id), `duplicate local body id: ${lb.id}`).toBe(false);
      expect(districtCodes.has(lb.districtCode), `invalid parent district: ${lb.districtCode}`).toBe(
        true,
      );
      expect(lb.nameEn.trim().length).toBeGreaterThan(0);
      expect(lb.nameTa.trim().length).toBeGreaterThan(0);
      if (lb.localBodyType === 'MUNICIPAL_CORPORATION') {
        expect(lb.urbanRural).toBe('URBAN');
      } else if (lb.localBodyType === 'DISTRICT_PANCHAYAT') {
        expect(lb.urbanRural).toBe('RURAL');
        expect(lb.districtCode).not.toBe('TN-CHE');
      }
      localBodyIds.add(lb.id);
    }

    const chennaiCounts = getDistrictLocalBodyCounts('TN-CHE');
    expect(chennaiCounts).toEqual({ total: 1, urban: 1, rural: 0 });

    const thanjavurUrban = getLocalBodiesByDistrict('TN-TNJ', { urbanRural: 'URBAN' });
    expect(thanjavurUrban.map((l) => l.id).sort()).toEqual(['TN-CORP-KUM', 'TN-CORP-TNJ']);
  });

  it('supports bilingual district search including spelling variants', () => {
    expect(getAllAdminDistricts('Kanyakumari').map((d) => d.code)).toContain('TN-KKM');
    expect(getAllAdminDistricts('சென்னை').map((d) => d.code)).toEqual(['TN-CHE']);
    expect(getAllAdminDistricts('TN-MYD').map((d) => d.code)).toEqual(['TN-MYD']);
    expect(searchAdminLocations({ query: 'Hosur', urbanRural: 'URBAN' })[0]?.id).toBe(
      'TN-CORP-HSR',
    );
  });

  it('validates parent-child hierarchy strictly while allowing missing optional ward/taluk/locality', () => {
    const validWithLocalBody = validateLocationHierarchy({
      districtCode: 'TN-CHE',
      localBodyId: 'TN-CORP-CHE',
      localBodyType: 'MUNICIPAL_CORPORATION',
      urbanRural: 'URBAN',
    });
    expect(validWithLocalBody.valid).toBe(true);

    // Missing ward/taluk/local body MUST be allowed for non-blocking citizen reports
    const validDistrictOnly = validateLocationHierarchy({
      districtCode: 'TN-ARI',
    });
    expect(validDistrictOnly.valid).toBe(true);

    const badDistrict = validateLocationHierarchy({ districtCode: 'TN-ZZZ' });
    expect(badDistrict).toMatchObject({ valid: false, code: 'UNKNOWN_DISTRICT' });

    const mismatch = validateLocationHierarchy({
      districtCode: 'TN-MDU',
      localBodyId: 'TN-CORP-CHE',
    });
    expect(mismatch).toMatchObject({ valid: false, code: 'LOCAL_BODY_DISTRICT_MISMATCH' });

    const urbanRuralMismatch = validateLocationHierarchy({
      districtCode: 'TN-CBE',
      localBodyId: 'TN-CORP-CBE',
      urbanRural: 'RURAL',
    });
    expect(urbanRuralMismatch).toMatchObject({ valid: false, code: 'URBAN_RURAL_MISMATCH' });

    const typeMismatch = validateLocationHierarchy({
      districtCode: 'TN-CBE',
      localBodyId: 'TN-DP-CBE',
      localBodyType: 'MUNICIPAL_CORPORATION',
    });
    expect(typeMismatch).toMatchObject({ valid: false, code: 'LOCAL_BODY_TYPE_MISMATCH' });
  });

  it('honestly reports unretrieved tiers in coverage summary without claiming false completeness', () => {
    const summary = getDirectoryCoverageSummary();
    expect(summary.totalVerifiedLocalBodies).toBe(62);
    expect(summary.urbanVerifiedCount).toBe(25);
    expect(summary.ruralVerifiedCount).toBe(37);
    expect(summary.sources.length).toBeGreaterThanOrEqual(4);

    const tierMap = new Map(summary.tiers.map((t) => [t.tier, t]));
    expect(tierMap.get('DISTRICTS')?.status).toBe('VERIFIED_COMPLETE');
    expect(tierMap.get('MUNICIPAL_CORPORATIONS')?.status).toBe('VERIFIED_COMPLETE');
    expect(tierMap.get('DISTRICT_PANCHAYATS')?.status).toBe('VERIFIED_COMPLETE');
    expect(tierMap.get('MUNICIPALITIES')?.status).toBe('PENDING_BULK_IMPORT');
    expect(tierMap.get('TOWN_PANCHAYATS')?.status).toBe('PENDING_BULK_IMPORT');
    expect(tierMap.get('BLOCK_PANCHAYATS')?.status).toBe('PENDING_BULK_IMPORT');
    expect(tierMap.get('VILLAGE_PANCHAYATS')?.status).toBe('PENDING_BULK_IMPORT');
    expect(tierMap.get('VILLAGE_PANCHAYATS')?.retrievedCount).toBe(0);
    expect(summary.missingCoverageSummary.length).toBeGreaterThanOrEqual(5);
  });

  it('includes additive forward-only migration 0011 with urban/rural checks and least-privilege grants', () => {
    const migPath = path.resolve(
      process.cwd(),
      'server/db/migrations/0011_tn_admin_directory_and_complaint_locations.sql',
    );
    expect(fs.existsSync(migPath)).toBe(true);
    const sql = fs.readFileSync(migPath, 'utf8');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS tn_admin_districts');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS tn_local_bodies');
    expect(sql).toContain('chk_tn_local_bodies_urban_rural_type');
    expect(sql).toContain('ALTER TABLE citizen_complaints');
    expect(sql).toContain('local_body_id');
    expect(sql).toContain('neerguard_app');
    expect(sql).not.toMatch(/DROP\s+TABLE/i);
    expect(sql).not.toMatch(/TRUNCATE/i);
  });

  it('reports safe PostgreSQL config diagnostics without leaking credentials or hostnames', () => {
    const env = loadEnv({
      NODE_ENV: 'test',
      SQL_HOST: 'secret-db.internal',
      SQL_DB_NAME: 'neerguard_prod',
      SQL_USER: 'app_user',
      SQL_PASSWORD: 'super-secret-password',
      SQL_SSL: 'true',
      SQL_POOL_MAX: '15',
    });
    const diag = getDatabaseConfigDiagnostics(env);
    expect(diag).toEqual({
      configured: true,
      sslEnabled: true,
      poolMax: 15,
      missingRequiredVars: [],
    });
    const serialized = JSON.stringify(diag);
    expect(serialized).not.toContain('secret-db.internal');
    expect(serialized).not.toContain('super-secret-password');
    expect(serialized).not.toContain('app_user');
  });
});
