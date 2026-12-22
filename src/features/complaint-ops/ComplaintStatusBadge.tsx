import type { ComplaintPriority, ComplaintStatus } from '../../../shared/citizen-portal.ts';
import type { Messages } from '../../i18n/index.ts';

export function ComplaintStatusBadge({ status, t }: { status: ComplaintStatus; t: Messages }) {
  const colorClass =
    status === 'RESOLVED' || status === 'CLOSED'
      ? 'border-status-success-border bg-status-success-bg text-status-success-fg'
      : status === 'REJECTED'
        ? 'border-status-danger-border bg-status-danger-bg text-status-danger-fg'
        : status === 'INVESTIGATION_IN_PROGRESS' || status === 'ACTION_REQUIRED'
          ? 'border-status-info-border bg-status-info-bg text-status-info-fg'
          : 'border-status-warning-border bg-status-warning-bg text-status-warning-fg';

  return (
    <span
      className={`inline-flex items-center rounded-sm border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${colorClass}`}
    >
      {t.portal.statuses[status]}
    </span>
  );
}

export function ComplaintPriorityIndicator({
  priority,
  t,
}: {
  priority: ComplaintPriority;
  t: Messages;
}) {
  const dotClass =
    priority === 'CRITICAL'
      ? 'bg-status-danger-fg'
      : priority === 'HIGH'
        ? 'bg-status-warning-fg'
        : priority === 'MEDIUM'
          ? 'bg-status-info-fg'
          : 'bg-ink-disabled';

  const textClass =
    priority === 'CRITICAL'
      ? 'text-status-danger-fg font-semibold'
      : priority === 'HIGH'
        ? 'text-status-warning-fg font-semibold'
        : 'text-ink-secondary font-medium';

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs whitespace-nowrap ${textClass}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} aria-hidden="true" />
      {t.complaintOps.priorities[priority]}
    </span>
  );
}
