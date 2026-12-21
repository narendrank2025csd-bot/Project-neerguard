import type { AdminUserSummaryDto } from '../../shared/auth.ts';
import type { AccountStatus, UserRole } from '../../shared/enums.ts';
import { AppError } from '../middleware/error-handler.ts';
import type { ProvisionedUserRecord } from '../auth/user-provisioning.ts';

export interface ApprovalStore {
  listUsers(filters: {
    status?: AccountStatus;
    role?: UserRole;
    page: number;
    limit: number;
  }): Promise<{ users: AdminUserSummaryDto[]; total: number }>;
  getUserById(userId: string): Promise<AdminUserSummaryDto | null>;
  applyApprovalTransition(params: {
    actor: ProvisionedUserRecord;
    targetUserId: string;
    nextStatus: AccountStatus;
    nextRole: UserRole | null;
    departmentId?: string | null;
    districtIds?: string[];
    zoneIds?: string[];
    action: string;
    reason: string;
    requestId?: string | null;
  }): Promise<AdminUserSummaryDto>;
}

const ALLOWED_STATUS_TRANSITIONS: Readonly<Record<AccountStatus, readonly AccountStatus[]>> = {
  PENDING_APPROVAL: ['APPROVED', 'REJECTED'],
  APPROVED: ['APPROVED', 'SUSPENDED'],
  REJECTED: ['APPROVED'],
  SUSPENDED: ['APPROVED'],
};

export function isAccountStatusTransitionAllowed(
  from: AccountStatus,
  to: AccountStatus,
): boolean {
  return ALLOWED_STATUS_TRANSITIONS[from].includes(to);
}

export function createDatabaseApprovalStore(): ApprovalStore {
  return {
    async listUsers(filters) {
      const { getDb } = await import('../db/index.ts');
      const { getUserScopeAssignments, listUsersPaginated } = await import(
        '../db/repositories/user.repository.ts'
      );
      const db = getDb();
      const { rows, total } = await listUsersPaginated(db, filters);
      const users = await Promise.all(
        rows.map(async (row) => {
          const scopes = await getUserScopeAssignments(db, row.id);
          return {
            id: row.id,
            email: row.email,
            fullName: row.fullName,
            role: row.role,
            status: row.status,
            departmentId: row.departmentId,
            districtIds: scopes.districtIds,
            zoneIds: scopes.zoneIds,
            createdAt: row.createdAt.toISOString(),
            approvedAt: row.approvedAt ? row.approvedAt.toISOString() : null,
            lastLoginAt: row.lastLoginAt ? row.lastLoginAt.toISOString() : null,
          };
        }),
      );
      return { users, total };
    },

    async getUserById(userId) {
      const { getDb } = await import('../db/index.ts');
      const { findUserById, getUserScopeAssignments } = await import(
        '../db/repositories/user.repository.ts'
      );
      const db = getDb();
      const row = await findUserById(db, userId);
      if (!row) {
        return null;
      }
      const scopes = await getUserScopeAssignments(db, row.id);
      return {
        id: row.id,
        email: row.email,
        fullName: row.fullName,
        role: row.role,
        status: row.status,
        departmentId: row.departmentId,
        districtIds: scopes.districtIds,
        zoneIds: scopes.zoneIds,
        createdAt: row.createdAt.toISOString(),
        approvedAt: row.approvedAt ? row.approvedAt.toISOString() : null,
        lastLoginAt: row.lastLoginAt ? row.lastLoginAt.toISOString() : null,
      };
    },

    async applyApprovalTransition(params) {
      const { withTransaction } = await import('../db/index.ts');
      const {
        findUserById,
        getUserScopeAssignments,
        replaceUserScopeAssignments,
        updateUserApprovalState,
      } = await import('../db/repositories/user.repository.ts');
      const { appendAuditLog } = await import('../db/repositories/audit.repository.ts');

      return withTransaction(async (tx) => {
        const target = await findUserById(tx, params.targetUserId);
        if (!target) {
          throw new AppError(404, 'USER_NOT_FOUND', 'Target user account was not found.');
        }

        if (!isAccountStatusTransitionAllowed(target.status, params.nextStatus)) {
          throw new AppError(
            409,
            'INVALID_STATUS_TRANSITION',
            `Cannot change account status from ${target.status} to ${params.nextStatus}.`,
          );
        }

        const updated = await updateUserApprovalState(tx, {
          userId: target.id,
          role: params.nextRole,
          status: params.nextStatus,
          departmentId: params.departmentId,
          approvedBy: params.actor.id,
        });
        if (!updated) {
          throw new AppError(404, 'USER_NOT_FOUND', 'Target user account was not found.');
        }

        await replaceUserScopeAssignments(tx, {
          userId: target.id,
          assignedBy: params.actor.id,
          districtIds: params.districtIds,
          zoneIds: params.zoneIds,
        });

        const scopes = await getUserScopeAssignments(tx, target.id);

        await appendAuditLog(tx, {
          actorUserId: params.actor.id,
          actorRoleSnapshot: params.actor.role ?? 'UNASSIGNED',
          action: params.action,
          resourceType: 'users',
          resourceId: target.id,
          outcome: 'ALLOW',
          requestId: params.requestId ?? null,
          metadataJson: {
            previousStatus: target.status,
            nextStatus: params.nextStatus,
            previousRole: target.role,
            nextRole: params.nextRole,
            districtCount: scopes.districtIds.length,
            zoneCount: scopes.zoneIds.length,
            reason: params.reason,
          },
        });

        return {
          id: updated.id,
          email: updated.email,
          fullName: updated.fullName,
          role: updated.role,
          status: updated.status,
          departmentId: updated.departmentId,
          districtIds: scopes.districtIds,
          zoneIds: scopes.zoneIds,
          createdAt: updated.createdAt.toISOString(),
          approvedAt: updated.approvedAt ? updated.approvedAt.toISOString() : null,
          lastLoginAt: updated.lastLoginAt ? updated.lastLoginAt.toISOString() : null,
        };
      }, 'user approval update');
    },
  };
}

export class UserApprovalService {
  private readonly store: ApprovalStore;

  constructor(store: ApprovalStore) {
    this.store = store;
  }

  public listUsers(filters: {
    status?: AccountStatus;
    role?: UserRole;
    page: number;
    limit: number;
  }) {
    return this.store.listUsers(filters);
  }

  public async getUserById(userId: string) {
    const user = await this.store.getUserById(userId);
    if (!user) {
      throw new AppError(404, 'USER_NOT_FOUND', 'Target user account was not found.');
    }
    return user;
  }

  private assertNotSelfAction(actorId: string, targetUserId: string, actionLabel: string): void {
    if (actorId === targetUserId) {
      throw new AppError(
        403,
        'SELF_MODIFICATION_FORBIDDEN',
        `Administrators cannot ${actionLabel} their own account.`,
      );
    }
  }

  public approveUser(params: {
    actor: ProvisionedUserRecord;
    targetUserId: string;
    role: UserRole;
    departmentId?: string | null;
    districtIds?: string[];
    zoneIds?: string[];
    reason?: string;
    requestId?: string | null;
  }) {
    this.assertNotSelfAction(params.actor.id, params.targetUserId, 'approve');
    return this.store.applyApprovalTransition({
      actor: params.actor,
      targetUserId: params.targetUserId,
      nextStatus: 'APPROVED',
      nextRole: params.role,
      departmentId: params.departmentId,
      districtIds: params.districtIds,
      zoneIds: params.zoneIds,
      action: 'USER_APPROVED',
      reason: params.reason ?? 'Administrative approval granted',
      requestId: params.requestId,
    });
  }

  public rejectUser(params: {
    actor: ProvisionedUserRecord;
    targetUserId: string;
    reason: string;
    requestId?: string | null;
  }) {
    this.assertNotSelfAction(params.actor.id, params.targetUserId, 'reject');
    return this.store.applyApprovalTransition({
      actor: params.actor,
      targetUserId: params.targetUserId,
      nextStatus: 'REJECTED',
      nextRole: null,
      districtIds: [],
      zoneIds: [],
      action: 'USER_REJECTED',
      reason: params.reason,
      requestId: params.requestId,
    });
  }

  public suspendUser(params: {
    actor: ProvisionedUserRecord;
    targetUserId: string;
    reason: string;
    requestId?: string | null;
  }) {
    this.assertNotSelfAction(params.actor.id, params.targetUserId, 'suspend');
    return this.store.applyApprovalTransition({
      actor: params.actor,
      targetUserId: params.targetUserId,
      nextStatus: 'SUSPENDED',
      nextRole: null,
      action: 'USER_SUSPENDED',
      reason: params.reason,
      requestId: params.requestId,
    });
  }

  public updateAccess(params: {
    actor: ProvisionedUserRecord;
    targetUserId: string;
    role: UserRole;
    status: AccountStatus;
    departmentId?: string | null;
    districtIds?: string[];
    zoneIds?: string[];
    reason: string;
    requestId?: string | null;
  }) {
    this.assertNotSelfAction(params.actor.id, params.targetUserId, 'modify permissions for');
    return this.store.applyApprovalTransition({
      actor: params.actor,
      targetUserId: params.targetUserId,
      nextStatus: params.status,
      nextRole: params.status === 'APPROVED' ? params.role : null,
      departmentId: params.departmentId,
      districtIds: params.districtIds,
      zoneIds: params.zoneIds,
      action: 'USER_ACCESS_UPDATED',
      reason: params.reason,
      requestId: params.requestId,
    });
  }
}
