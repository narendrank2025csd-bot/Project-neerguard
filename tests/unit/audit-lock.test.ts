import { describe, expect, it, vi } from 'vitest';
import {
  AUDIT_CHAIN_LOCK_NAMESPACE,
  appendAuditLog,
  type DbOrTx,
} from '../../server/db/repositories/audit.repository.ts';

function makeFakeTx(opts: { failInsert?: boolean } = {}) {
  const executed: unknown[] = [];
  const tx = {
    rollback: vi.fn(),
    execute: vi.fn(async (q: unknown) => {
      executed.push(q);
      return { rows: [{ acquired: true }] };
    }),
    select: vi.fn(() => ({
      from: () => ({
        orderBy: () => ({
          limit: async () => [{ entryHash: 'prev-hash-abc' }],
        }),
      }),
    })),
    insert: vi.fn(() => ({
      values: () => ({
        returning: async () => {
          if (opts.failInsert) {
            throw new Error('insert failed');
          }
          return [{ id: 'audit-1', entryHash: 'new-hash' }];
        },
      }),
    })),
  };
  return { tx, executed };
}

describe('Centralized appendAuditLog advisory lock', () => {
  it('acquires pg_advisory_xact_lock inside an existing transaction without opening a nested tx', async () => {
    const { tx, executed } = makeFakeTx();
    const res = await appendAuditLog(tx as unknown as DbOrTx, {
      actorUserId: 'u-1',
      actorRoleSnapshot: 'ENGINEER',
      action: 'WATER_BALANCE_RECOMPUTED',
      resourceType: 'water_balance_snapshots',
      outcome: 'ALLOW',
    });
    expect(res.id).toBe('audit-1');
    expect(executed.length).toBe(1);
    expect(JSON.stringify(executed[0])).toContain(AUDIT_CHAIN_LOCK_NAMESPACE);
  });

  it('wraps autocommit root DB callers in a transaction so the xact lock spans read+insert', async () => {
    const { tx, executed } = makeFakeTx();
    const rootDb = {
      transaction: vi.fn(async (fn: (t: unknown) => Promise<unknown>) => fn(tx)),
    };
    const res = await appendAuditLog(rootDb as unknown as DbOrTx, {
      actorUserId: null,
      actorRoleSnapshot: null,
      action: 'AUTH_DENIED',
      resourceType: 'auth',
      outcome: 'DENY',
    });
    expect(res.id).toBe('audit-1');
    expect(rootDb.transaction).toHaveBeenCalledTimes(1);
    expect(executed.length).toBe(1);
  });

  it('throws fail-closed DatabaseError when audit insert fails so outer transaction rolls back', async () => {
    const { tx } = makeFakeTx({ failInsert: true });
    await expect(
      appendAuditLog(tx as unknown as DbOrTx, {
        actorUserId: 'u-1',
        actorRoleSnapshot: 'ENGINEER',
        action: 'WATER_BALANCE_RECOMPUTED',
        resourceType: 'water_balance_snapshots',
        outcome: 'ALLOW',
      }),
    ).rejects.toThrow();
  });
});
