import type { AccountStatus, UserRole } from '../../../shared/enums.ts';

/**
 * Environment-only bootstrap administrator allowlist evaluation.
 * Never hardcode administrator emails in source code and never trust
 * roles sent from the client.
 */
export function parseBootstrapAdminEmails(envValue: string | undefined): Set<string> {
  if (!envValue) {
    return new Set();
  }
  const normalized = envValue
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter((email) => email.includes('@'));
  return new Set(normalized);
}

export interface BootstrapAssignmentDecision {
  role: UserRole | null;
  status: AccountStatus;
  reason: 'BOOTSTRAP_ADMIN_ALLOWLIST' | 'NEW_USER_PENDING_APPROVAL' | 'UNVERIFIED_EMAIL_BLOCKED';
}

export function resolveInitialAccountAssignment(params: {
  email: string;
  emailVerified: boolean;
  bootstrapAllowlistEnv: string | undefined;
}): BootstrapAssignmentDecision {
  if (!params.emailVerified) {
    return {
      role: null,
      status: 'PENDING_APPROVAL',
      reason: 'UNVERIFIED_EMAIL_BLOCKED',
    };
  }

  const allowlist = parseBootstrapAdminEmails(params.bootstrapAllowlistEnv);
  const normalizedEmail = params.email.trim().toLowerCase();
  if (allowlist.has(normalizedEmail)) {
    return {
      role: 'SYSTEM_ADMIN',
      status: 'APPROVED',
      reason: 'BOOTSTRAP_ADMIN_ALLOWLIST',
    };
  }

  return {
    role: null,
    status: 'PENDING_APPROVAL',
    reason: 'NEW_USER_PENDING_APPROVAL',
  };
}
