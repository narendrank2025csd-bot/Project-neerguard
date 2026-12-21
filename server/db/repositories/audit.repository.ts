import { desc, eq, sql } from 'drizzle-orm';
import type { NeerguardDatabase } from '../index.ts';
import { wrapDatabaseError } from '../errors.ts';
import { auditLogs } from '../schema/audit.ts';
import { computeAuditEntryHash } from '../utils/audit-hash.ts';

export type DbOrTx =
  | NeerguardDatabase
  | Parameters<Parameters<NeerguardDatabase['transaction']>[0]>[0];

export const AUDIT_CHAIN_LOCK_NAMESPACE = 'neerguard:audit_logs_chain' as const;

export interface RecordAuditInput {
  actorUserId: string | null;
  actorRoleSnapshot: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  outcome: 'ALLOW' | 'DENY' | 'ERROR';
  requestId?: string | null;
  ipAddress?: string | null;
  metadataJson?: Record<string, unknown>;
  occurredAt?: Date;
}

/**
 * Distinguishes an already-open Drizzle transaction from a pooled root database handle.
 * When callers pass a root handle (autocommit), `appendAuditLog` opens a transaction so
 * the transaction-scoped advisory lock spans both reading `prev_hash` and inserting.
 */
function isTransactionHandle(db: DbOrTx): boolean {
  return typeof (db as { rollback?: unknown }).rollback === 'function';
}

/**
 * Acquires a deterministic transaction-scoped PostgreSQL advisory lock.
 * Global lock order:
 *   Level 1: Domain locks (e.g. `neerguard:wb_recompute:<zoneId>:<version>`, sorted ascending)
 *   Level 2: Table row locks
 *   Level 3: `neerguard:audit_logs_chain` (always acquired last)
 */
export async function acquireDomainAdvisoryLock(
  tx: DbOrTx,
  lockNamespaceKey: string,
  options?: { tryOnly?: boolean },
): Promise<boolean> {
  if (options?.tryOnly) {
    const result = await tx.execute(
      sql`SELECT pg_try_advisory_xact_lock(hashtextextended(${lockNamespaceKey}, 0)) AS acquired`,
    );
    const row = result.rows[0] as { acquired?: boolean } | undefined;
    return row?.acquired === true;
  }

  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${lockNamespaceKey}, 0))`);
  return true;
}

async function appendAuditLogWithinTx(tx: DbOrTx, input: RecordAuditInput) {
  // Always serialize the SHA-256 chain globally inside the active transaction
  await acquireDomainAdvisoryLock(tx, AUDIT_CHAIN_LOCK_NAMESPACE);

  const [latest] = await tx
    .select({ entryHash: auditLogs.entryHash })
    .from(auditLogs)
    .orderBy(desc(auditLogs.occurredAt), desc(auditLogs.id))
    .limit(1);

  const occurredAt = input.occurredAt ?? new Date();
  const metadataJson = input.metadataJson ?? {};
  const prevHash = latest?.entryHash ?? null;
  const entryHash = computeAuditEntryHash({
    prevHash,
    actorUserId: input.actorUserId,
    actorRoleSnapshot: input.actorRoleSnapshot,
    action: input.action,
    resourceType: input.resourceType,
    resourceId: input.resourceId ?? null,
    outcome: input.outcome,
    requestId: input.requestId ?? null,
    metadataJson,
    occurredAtIso: occurredAt.toISOString(),
  });

  const [inserted] = await tx
    .insert(auditLogs)
    .values({
      actorUserId: input.actorUserId,
      actorRoleSnapshot: input.actorRoleSnapshot,
      action: input.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId ?? null,
      outcome: input.outcome,
      requestId: input.requestId ?? null,
      ipAddress: input.ipAddress ?? null,
      metadataJson,
      prevHash,
      entryHash,
      occurredAt,
    })
    .returning();

  return inserted;
}

/**
 * Append-only audit repository with centralized transaction-scoped advisory locking.
 * - Transactional callers keep their existing transaction (lock held until outer commit).
 * - Autocommit callers receive a short transaction wrapper so `prev_hash` read and insert
 *   execute atomically under the shared `neerguard:audit_logs_chain` lock.
 * - Failures throw a wrapped DatabaseError so sensitive mutations roll back (fail-closed).
 */
export async function appendAuditLog(db: DbOrTx, input: RecordAuditInput) {
  try {
    if (isTransactionHandle(db)) {
      return await appendAuditLogWithinTx(db, input);
    }
    return await (db as NeerguardDatabase).transaction(async (tx) =>
      appendAuditLogWithinTx(tx, input),
    );
  } catch (error) {
    throw wrapDatabaseError(error, 'Failed to append audit log entry');
  }
}

export async function getAuditLogsByAction(db: DbOrTx, action: string, limit = 50) {
  try {
    return await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.action, action))
      .orderBy(desc(auditLogs.occurredAt))
      .limit(limit);
  } catch (error) {
    throw wrapDatabaseError(error, 'Failed to query audit logs');
  }
}
