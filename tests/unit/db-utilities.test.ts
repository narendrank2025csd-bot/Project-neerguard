import { describe, expect, it } from 'vitest';
import {
  computeTelemetryPayloadHash,
  hasAtLeastOneMeasurement,
} from '../../server/db/utils/telemetry-hash.ts';
import { computeAuditEntryHash, verifyAuditChain } from '../../server/db/utils/audit-hash.ts';
import { buildHierarchyPath, wouldCreateHierarchyCycle } from '../../server/db/utils/hierarchy.ts';
import { resolveInitialAccountAssignment } from '../../server/db/utils/bootstrap-admin.ts';
import {
  buildAdminDatabaseEnv,
  buildPoolConfig,
  hasLocalDatabaseEnv,
  loadDatabaseParams,
  resolveNonEmptyEnv,
} from '../../server/db/config.ts';

describe('Telemetry payload hashing & validation', () => {
  it('produces identical hashes for equivalent numeric representations', () => {
    const a = computeTelemetryPayloadHash({
      meterId: 'm-1',
      recordedAtIso: '2026-12-01T00:00:00.000Z',
      flowRateLps: '12.5',
      volumeKl: '100',
      pressureBar: '2.4',
      readingWindowMinutes: 60,
      dataOrigin: 'SENSOR_IOT',
    });
    const b = computeTelemetryPayloadHash({
      meterId: 'm-1',
      recordedAtIso: '2026-12-01T00:00:00Z',
      flowRateLps: '12.5000',
      volumeKl: '100.0000',
      pressureBar: '2.400',
      readingWindowMinutes: 60,
      dataOrigin: 'SENSOR_IOT',
    });
    expect(a).toBe(b);
  });

  it('produces different hashes when measurement values differ (conflict detection)', () => {
    const a = computeTelemetryPayloadHash({
      meterId: 'm-1',
      recordedAtIso: '2026-12-01T00:00:00.000Z',
      flowRateLps: '12.5',
      volumeKl: '100',
      pressureBar: null,
      readingWindowMinutes: 60,
      dataOrigin: 'SENSOR_IOT',
    });
    const b = computeTelemetryPayloadHash({
      meterId: 'm-1',
      recordedAtIso: '2026-12-01T00:00:00.000Z',
      flowRateLps: '14.2',
      volumeKl: '100',
      pressureBar: null,
      readingWindowMinutes: 60,
      dataOrigin: 'SENSOR_IOT',
    });
    expect(a).not.toBe(b);
  });

  it('rejects empty measurements', () => {
    expect(
      hasAtLeastOneMeasurement({ flowRateLps: null, volumeKl: null, pressureBar: null }),
    ).toBe(false);
    expect(
      hasAtLeastOneMeasurement({ flowRateLps: null, volumeKl: null, pressureBar: '2.1' }),
    ).toBe(true);
  });
});

describe('Audit log SHA-256 hash chain', () => {
  it('verifies intact chains and detects tampering or broken links', () => {
    const base1 = {
      prevHash: null,
      actorUserId: 'u-1',
      actorRoleSnapshot: 'SYSTEM_ADMIN',
      action: 'BOOTSTRAP_ADMIN_CREATED',
      resourceType: 'users',
      resourceId: 'u-1',
      outcome: 'ALLOW' as const,
      requestId: 'req-1',
      metadataJson: { reason: 'BOOTSTRAP_ADMIN_ALLOWLIST' },
      occurredAtIso: '2026-12-01T00:00:00.000Z',
    };
    const entry1 = { ...base1, entryHash: computeAuditEntryHash(base1) };

    const base2 = {
      prevHash: entry1.entryHash,
      actorUserId: 'u-1',
      actorRoleSnapshot: 'SYSTEM_ADMIN',
      action: 'USER_APPROVED',
      resourceType: 'users',
      resourceId: 'u-2',
      outcome: 'ALLOW' as const,
      requestId: 'req-2',
      metadataJson: { assignedRole: 'ENGINEER' },
      occurredAtIso: '2026-12-01T00:05:00.000Z',
    };
    const entry2 = { ...base2, entryHash: computeAuditEntryHash(base2) };

    expect(verifyAuditChain([entry1, entry2])).toEqual({ valid: true });

    const tampered = { ...entry2, action: 'USER_DELETED' };
    expect(verifyAuditChain([entry1, tampered])).toEqual({ valid: false, brokenAtIndex: 1 });
  });
});

describe('Administrative hierarchy helpers', () => {
  it('detects direct self-parent and indirect cycles', () => {
    const nodes = [
      { id: 'a', parentId: null, code: 'A' },
      { id: 'b', parentId: 'a', code: 'B' },
      { id: 'c', parentId: 'b', code: 'C' },
    ];
    expect(wouldCreateHierarchyCycle(nodes, 'a', 'a')).toBe(true);
    expect(wouldCreateHierarchyCycle(nodes, 'a', 'c')).toBe(true);
    expect(wouldCreateHierarchyCycle(nodes, 'c', 'a')).toBe(false);
    expect(buildHierarchyPath('/CMWSSB/AREA-05', 'depot-55')).toBe('/CMWSSB/AREA-05/DEPOT-55');
  });
});

describe('Bootstrap admin assignment policy', () => {
  it('grants SYSTEM_ADMIN only when email is verified and in BOOTSTRAP_ADMIN_EMAILS', () => {
    const env = 'admin1@example.gov.in, admin2@example.gov.in';

    expect(
      resolveInitialAccountAssignment({
        email: 'Admin1@Example.Gov.In',
        emailVerified: true,
        bootstrapAllowlistEnv: env,
      }),
    ).toEqual({
      role: 'SYSTEM_ADMIN',
      status: 'APPROVED',
      reason: 'BOOTSTRAP_ADMIN_ALLOWLIST',
    });

    expect(
      resolveInitialAccountAssignment({
        email: 'admin1@example.gov.in',
        emailVerified: false,
        bootstrapAllowlistEnv: env,
      }),
    ).toEqual({
      role: null,
      status: 'PENDING_APPROVAL',
      reason: 'UNVERIFIED_EMAIL_BLOCKED',
    });

    expect(
      resolveInitialAccountAssignment({
        email: 'someone@example.gov.in',
        emailVerified: true,
        bootstrapAllowlistEnv: env,
      }),
    ).toEqual({
      role: null,
      status: 'PENDING_APPROVAL',
      reason: 'NEW_USER_PENDING_APPROVAL',
    });
  });
});

describe('PostgreSQL connection & admin env resolution', () => {
  it('treats empty and whitespace-only env placeholders as unset during fallback', () => {
    expect(resolveNonEmptyEnv('', 'neerguard_app', 'postgres')).toBe('neerguard_app');
    expect(resolveNonEmptyEnv('   ', 'neerguard_app', 'postgres')).toBe('neerguard_app');
    expect(resolveNonEmptyEnv('migrator', 'neerguard_app', 'postgres')).toBe('migrator');
    expect(resolveNonEmptyEnv('', '', 'localhost')).toBe('localhost');
  });

  it('prefers non-empty SQL_ADMIN_* credentials and falls back cleanly when blank', () => {
    const fallbackEnv = buildAdminDatabaseEnv({
      SQL_HOST: 'db.internal',
      SQL_DB_NAME: 'neerguard_dev',
      SQL_USER: 'neerguard_app',
      SQL_PASSWORD: 'runtime-password',
      SQL_ADMIN_USER: '',
      SQL_ADMIN_PASSWORD: '   ',
    });
    expect(fallbackEnv.SQL_USER).toBe('neerguard_app');
    expect(fallbackEnv.SQL_PASSWORD).toBe('runtime-password');

    const adminEnv = buildAdminDatabaseEnv({
      SQL_HOST: 'db.internal',
      SQL_DB_NAME: 'neerguard_dev',
      SQL_USER: 'neerguard_app',
      SQL_PASSWORD: 'runtime-password',
      SQL_ADMIN_USER: 'neerguard_admin',
      SQL_ADMIN_PASSWORD: 'admin-password',
    });
    expect(adminEnv.SQL_USER).toBe('neerguard_admin');
    expect(adminEnv.SQL_PASSWORD).toBe('admin-password');
  });

  it('validates pool TLS enforcement, timeouts, and rejects incomplete/whitespace env', () => {
    expect(
      hasLocalDatabaseEnv({
        SQL_HOST: ' ',
        SQL_DB_NAME: 'neerguard_dev',
        SQL_USER: 'neerguard_app',
        SQL_PASSWORD: 'secret',
      }),
    ).toBe(false);

    const params = loadDatabaseParams({
      SQL_HOST: 'pg.example.gov.in',
      SQL_PORT: '5432',
      SQL_DB_NAME: 'neerguard_prod',
      SQL_USER: 'neerguard_app',
      SQL_PASSWORD: 'secret-value-not-logged',
      SQL_SSL: 'true',
      SQL_POOL_MAX: '20',
    });
    const poolCfg = buildPoolConfig(params);
    expect(poolCfg.ssl).toEqual({ rejectUnauthorized: true });
    expect(poolCfg.max).toBe(20);
    expect(poolCfg.idleTimeoutMillis).toBe(30_000);
    expect(poolCfg.connectionTimeoutMillis).toBe(10_000);

    expect(() =>
      loadDatabaseParams({
        SQL_HOST: 'pg.example.gov.in',
        SQL_DB_NAME: 'neerguard_prod',
        SQL_USER: '',
        SQL_PASSWORD: 'secret-value-not-logged',
      }),
    ).toThrow(/SQL_USER/);
  });
});
