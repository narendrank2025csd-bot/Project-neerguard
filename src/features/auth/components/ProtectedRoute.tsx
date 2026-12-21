import type { ReactNode } from 'react';
import type { UserRole } from '../../../../shared/enums.ts';
import { hasAllPermissions, type Permission } from '../../../../shared/permissions.ts';
import type { Messages } from '../../../i18n/index.ts';
import { useAuth } from '../auth-context.tsx';
import {
  AccessDeniedPage,
  AccountRejectedPage,
  AccountSuspendedPage,
  PendingApprovalPage,
} from './AccountStatusPages.tsx';

export function ProtectedRoute({
  t,
  requiredRoles,
  requiredPermissions,
  fallbackUnauthenticated,
  children,
}: {
  t: Messages;
  requiredRoles?: readonly UserRole[];
  requiredPermissions?: readonly Permission[];
  fallbackUnauthenticated: ReactNode;
  children: ReactNode;
}) {
  const { initializing, firebaseUser, profile } = useAuth();

  if (initializing) {
    return (
      <div className="mx-auto max-w-md rounded-md border border-border-subtle bg-surface-card p-8 text-center text-sm text-ink-muted">
        {t.auth.loading}
      </div>
    );
  }

  if (!firebaseUser || !profile) {
    return <>{fallbackUnauthenticated}</>;
  }

  if (profile.status === 'PENDING_APPROVAL') {
    return <PendingApprovalPage t={t} />;
  }
  if (profile.status === 'REJECTED') {
    return <AccountRejectedPage t={t} />;
  }
  if (profile.status === 'SUSPENDED') {
    return <AccountSuspendedPage t={t} />;
  }

  if (requiredRoles && (!profile.role || !requiredRoles.includes(profile.role))) {
    return <AccessDeniedPage t={t} />;
  }

  if (requiredPermissions && !hasAllPermissions(profile.role, requiredPermissions)) {
    return <AccessDeniedPage t={t} />;
  }

  return <>{children}</>;
}
