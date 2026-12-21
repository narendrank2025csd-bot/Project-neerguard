import { and, asc, eq, sql } from 'drizzle-orm';
import type { AccountStatus, SupportedLocale, UserRole } from '../../../shared/enums.ts';
import { wrapDatabaseError } from '../errors.ts';
import {
  userDistrictAssignments,
  userZoneAssignments,
  users,
} from '../schema/identity.ts';
import { resolveInitialAccountAssignment } from '../utils/bootstrap-admin.ts';
import { appendAuditLog, type DbOrTx } from './audit.repository.ts';

export interface SyncAuthenticatedUserInput {
  firebaseUid: string;
  email: string;
  emailVerified: boolean;
  fullName: string;
  preferredLocale?: SupportedLocale;
  bootstrapAllowlistEnv: string | undefined;
  requestId?: string | null;
}

export async function findUserByFirebaseUid(db: DbOrTx, firebaseUid: string) {
  try {
    const [row] = await db
      .select()
      .from(users)
      .where(eq(users.firebaseUid, firebaseUid))
      .limit(1);
    return row ?? null;
  } catch (error) {
    throw wrapDatabaseError(error, 'Failed to look up user by Firebase UID');
  }
}

export async function findUserById(db: DbOrTx, userId: string) {
  try {
    const [row] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    return row ?? null;
  } catch (error) {
    throw wrapDatabaseError(error, 'Failed to look up user by ID');
  }
}

export async function getUserScopeAssignments(db: DbOrTx, userId: string) {
  try {
    const [districtRows, zoneRows] = await Promise.all([
      db
        .select({ districtId: userDistrictAssignments.districtId })
        .from(userDistrictAssignments)
        .where(eq(userDistrictAssignments.userId, userId)),
      db
        .select({ zoneId: userZoneAssignments.zoneId })
        .from(userZoneAssignments)
        .where(eq(userZoneAssignments.userId, userId)),
    ]);

    return {
      districtIds: districtRows.map((row) => row.districtId),
      zoneIds: zoneRows.map((row) => row.zoneId),
    };
  } catch (error) {
    throw wrapDatabaseError(error, 'Failed to resolve user jurisdiction assignments');
  }
}

/**
 * Synchronizes a verified Firebase user into the internal `users` table.
 * Existing accounts NEVER have their role or approval status overwritten by login payloads.
 * New accounts receive SYSTEM_ADMIN (APPROVED) only when verified and matched in BOOTSTRAP_ADMIN_EMAILS;
 * all other new accounts default to PENDING_APPROVAL with role=null.
 */
export async function syncVerifiedUser(db: DbOrTx, input: SyncAuthenticatedUserInput) {
  try {
    const existing = await findUserByFirebaseUid(db, input.firebaseUid);
    if (existing) {
      const [updated] = await db
        .update(users)
        .set({ lastLoginAt: new Date() })
        .where(eq(users.id, existing.id))
        .returning();
      return updated;
    }

    const decision = resolveInitialAccountAssignment({
      email: input.email,
      emailVerified: input.emailVerified,
      bootstrapAllowlistEnv: input.bootstrapAllowlistEnv,
    });

    const [created] = await db
      .insert(users)
      .values({
        firebaseUid: input.firebaseUid,
        email: input.email.trim().toLowerCase(),
        fullName: input.fullName.trim() || input.email,
        role: decision.role,
        status: decision.status,
        preferredLocale: input.preferredLocale ?? 'en',
        lastLoginAt: new Date(),
        approvedAt: decision.status === 'APPROVED' ? new Date() : null,
      })
      .returning();

    await appendAuditLog(db, {
      actorUserId: created.id,
      actorRoleSnapshot: created.role ?? 'UNASSIGNED',
      action:
        decision.reason === 'BOOTSTRAP_ADMIN_ALLOWLIST'
          ? 'BOOTSTRAP_ADMIN_CREATED'
          : 'USER_REGISTERED_PENDING',
      resourceType: 'users',
      resourceId: created.id,
      outcome: 'ALLOW',
      requestId: input.requestId ?? null,
      metadataJson: { reason: decision.reason },
    });

    return created;
  } catch (error) {
    throw wrapDatabaseError(error, 'Failed to synchronize authenticated user');
  }
}

export async function updateUserPreferredLocale(
  db: DbOrTx,
  userId: string,
  preferredLocale: SupportedLocale,
) {
  try {
    const [updated] = await db
      .update(users)
      .set({ preferredLocale })
      .where(eq(users.id, userId))
      .returning();
    return updated ?? null;
  } catch (error) {
    throw wrapDatabaseError(error, 'Failed to update user locale preference');
  }
}

export async function listUsersPaginated(
  db: DbOrTx,
  filters: { status?: AccountStatus; role?: UserRole; page: number; limit: number },
) {
  try {
    const conditions = [];
    if (filters.status) {
      conditions.push(eq(users.status, filters.status));
    }
    if (filters.role) {
      conditions.push(eq(users.role, filters.role));
    }
    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const offset = (filters.page - 1) * filters.limit;

    const [rows, countRows] = await Promise.all([
      db
        .select()
        .from(users)
        .where(whereClause)
        .orderBy(asc(users.createdAt))
        .limit(filters.limit)
        .offset(offset),
      db
        .select({ total: sql<number>`count(*)::int` })
        .from(users)
        .where(whereClause),
    ]);

    return { rows, total: countRows[0]?.total ?? 0 };
  } catch (error) {
    throw wrapDatabaseError(error, 'Failed to list users');
  }
}

export async function replaceUserScopeAssignments(
  db: DbOrTx,
  params: {
    userId: string;
    assignedBy: string;
    districtIds?: readonly string[];
    zoneIds?: readonly string[];
  },
) {
  try {
    if (params.districtIds !== undefined) {
      await db
        .delete(userDistrictAssignments)
        .where(eq(userDistrictAssignments.userId, params.userId));
      const uniqueDistricts = Array.from(new Set(params.districtIds));
      if (uniqueDistricts.length > 0) {
        await db.insert(userDistrictAssignments).values(
          uniqueDistricts.map((districtId) => ({
            userId: params.userId,
            districtId,
            assignedBy: params.assignedBy,
          })),
        );
      }
    }

    if (params.zoneIds !== undefined) {
      await db
        .delete(userZoneAssignments)
        .where(eq(userZoneAssignments.userId, params.userId));
      const uniqueZones = Array.from(new Set(params.zoneIds));
      if (uniqueZones.length > 0) {
        await db.insert(userZoneAssignments).values(
          uniqueZones.map((zoneId) => ({
            userId: params.userId,
            zoneId,
            assignedBy: params.assignedBy,
          })),
        );
      }
    }
  } catch (error) {
    throw wrapDatabaseError(error, 'Failed to update jurisdiction assignments');
  }
}

export async function updateUserApprovalState(
  db: DbOrTx,
  params: {
    userId: string;
    role: UserRole | null;
    status: AccountStatus;
    departmentId?: string | null;
    approvedBy: string;
  },
) {
  try {
    const [updated] = await db
      .update(users)
      .set({
        role: params.role,
        status: params.status,
        ...(params.departmentId !== undefined ? { departmentId: params.departmentId } : {}),
        approvedBy: params.approvedBy,
        ...(params.status === 'APPROVED' ? { approvedAt: new Date() } : {}),
      })
      .where(eq(users.id, params.userId))
      .returning();
    return updated ?? null;
  } catch (error) {
    throw wrapDatabaseError(error, 'Failed to update user approval state');
  }
}
