import { Bell } from 'lucide-react';
import type { Messages } from '../../i18n/index.ts';
import { Tooltip } from '../ui/Tooltip.tsx';

/**
 * Notification bell foundation. Deliberately disabled until real backend
 * alerting is delivered in Stage 08+ — never shows fabricated notifications.
 */
export function NotificationButton({ t }: { t: Messages }) {
  return (
    <Tooltip content={t.topbar.notificationsComingSoon} side="bottom">
      <span className="inline-flex">
        <button
          type="button"
          disabled
          aria-label={`${t.topbar.notifications} — ${t.topbar.comingSoon}`}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border border-border-default bg-surface-subtle text-ink-disabled cursor-not-allowed"
        >
          <Bell className="h-4 w-4" aria-hidden="true" />
        </button>
      </span>
    </Tooltip>
  );
}
