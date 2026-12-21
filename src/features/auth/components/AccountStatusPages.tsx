import { Ban, Clock, LogOut, RefreshCw, ShieldAlert, ShieldX } from 'lucide-react';
import type { Messages } from '../../../i18n/index.ts';
import { useAuth } from '../auth-context.tsx';

function StatusCard({
  icon,
  title,
  body,
  t,
  allowRefresh = false,
}: {
  icon: React.ReactNode;
  title: string;
  body: string;
  t: Messages;
  allowRefresh?: boolean;
}) {
  const { logout, refreshProfile, profile } = useAuth();

  return (
    <section className="mx-auto max-w-lg rounded-md border border-border-subtle bg-surface-card p-6 text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-civic-navy">
        {icon}
      </div>
      <h2 className="mt-4 text-base font-semibold text-civic-navy">{title}</h2>
      <p className="mt-2 text-sm leading-relaxed text-ink-muted">{body}</p>
      {profile?.email ? (
        <p className="mt-3 text-xs font-medium text-ink-muted">{profile.email}</p>
      ) : null}
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        {allowRefresh ? (
          <button
            type="button"
            onClick={() => void refreshProfile()}
            className="inline-flex items-center gap-1.5 rounded border border-border-subtle bg-white px-3.5 py-2 text-xs font-medium text-ink-primary hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {t.auth.refreshStatus}
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => void logout()}
          className="inline-flex items-center gap-1.5 rounded bg-civic-navy px-3.5 py-2 text-xs font-medium text-white hover:bg-civic-slate"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          {t.nav.logout}
        </button>
      </div>
    </section>
  );
}

export function PendingApprovalPage({ t }: { t: Messages }) {
  return (
    <StatusCard
      icon={<Clock className="h-6 w-6 text-amber-700" aria-hidden="true" />}
      title={t.auth.pendingTitle}
      body={t.auth.pendingBody}
      t={t}
      allowRefresh
    />
  );
}

export function AccountRejectedPage({ t }: { t: Messages }) {
  return (
    <StatusCard
      icon={<ShieldX className="h-6 w-6 text-red-700" aria-hidden="true" />}
      title={t.auth.rejectedTitle}
      body={t.auth.rejectedBody}
      t={t}
    />
  );
}

export function AccountSuspendedPage({ t }: { t: Messages }) {
  return (
    <StatusCard
      icon={<Ban className="h-6 w-6 text-red-700" aria-hidden="true" />}
      title={t.auth.suspendedTitle}
      body={t.auth.suspendedBody}
      t={t}
    />
  );
}

export function AccessDeniedPage({ t }: { t: Messages }) {
  return (
    <StatusCard
      icon={<ShieldAlert className="h-6 w-6 text-amber-700" aria-hidden="true" />}
      title={t.auth.accessDeniedTitle}
      body={t.auth.accessDeniedBody}
      t={t}
    />
  );
}
