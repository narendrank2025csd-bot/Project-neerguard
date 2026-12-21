import crypto from 'node:crypto';

export interface AuditHashInput {
  prevHash: string | null;
  actorUserId: string | null;
  actorRoleSnapshot: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  outcome: 'ALLOW' | 'DENY' | 'ERROR';
  requestId: string | null;
  metadataJson: Record<string, unknown>;
  occurredAtIso: string;
}

/**
 * Computes a deterministic SHA-256 digest linking each audit entry to the
 * preceding entry's hash. Out-of-band tampering breaks chain verification.
 */
export function computeAuditEntryHash(input: AuditHashInput): string {
  const canonical = JSON.stringify({
    prevHash: input.prevHash ?? 'GENESIS',
    actorUserId: input.actorUserId,
    actorRoleSnapshot: input.actorRoleSnapshot,
    action: input.action,
    resourceType: input.resourceType,
    resourceId: input.resourceId,
    outcome: input.outcome,
    requestId: input.requestId,
    metadataKeysSorted: sortObjectKeys(input.metadataJson),
    occurredAtIso: new Date(input.occurredAtIso).toISOString(),
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

function sortObjectKeys(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortObjectKeys);
  }
  if (typeof value === 'object' && value !== null) {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) {
      sorted[key] = sortObjectKeys((value as Record<string, unknown>)[key]);
    }
    return sorted;
  }
  return value;
}

export function verifyAuditChain(
  entries: readonly (AuditHashInput & { entryHash: string })[],
): { valid: boolean; brokenAtIndex?: number } {
  let expectedPrev: string | null = null;
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    if ((entry.prevHash ?? null) !== expectedPrev) {
      return { valid: false, brokenAtIndex: index };
    }
    const recomputed = computeAuditEntryHash(entry);
    if (recomputed !== entry.entryHash) {
      return { valid: false, brokenAtIndex: index };
    }
    expectedPrev = entry.entryHash;
  }
  return { valid: true };
}
