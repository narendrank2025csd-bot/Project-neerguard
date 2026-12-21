import type { AnomalySummaryDto, InspectionSummaryDto } from '../../../shared/command-centre.ts';
import type { SeverityLevel } from '../../../shared/enums.ts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/Card.tsx';
import type { Messages } from '../../i18n/index.ts';
import { StatusBadge } from '../dashboard/StatusBadge.tsx';

export interface OperationalStatusSummaryProps {
  anomalies: AnomalySummaryDto | null;
  inspections: InspectionSummaryDto | null;
  loading: boolean;
  t: Messages;
}

const SEVERITY_ORDER: readonly SeverityLevel[] = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];

export function OperationalStatusSummary({
  anomalies,
  inspections,
  loading,
  t,
}: OperationalStatusSummaryProps) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>{t.commandCentre.anomalies.title}</CardTitle>
          <CardDescription>{t.commandCentre.anomalies.subtitle}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="border-r border-border-subtle pr-2">
              <p className="text-xs text-ink-muted">{t.commandCentre.anomalies.total}</p>
              <p className="mt-1 font-mono text-lg font-medium text-civic-navy tabular-nums">
                {loading || !anomalies ? '—' : anomalies.total}
              </p>
            </div>
            <div className="border-r border-border-subtle pr-2">
              <p className="text-xs text-ink-muted">{t.commandCentre.anomalies.suspected}</p>
              <p className="mt-1 font-mono text-lg font-medium text-status-warning-fg tabular-nums">
                {loading || !anomalies ? '—' : anomalies.suspectedCount}
              </p>
            </div>
            <div className="border-r border-border-subtle pr-2">
              <p className="text-xs text-ink-muted">{t.commandCentre.anomalies.confirmed}</p>
              <p className="mt-1 font-mono text-lg font-medium text-status-danger-fg tabular-nums">
                {loading || !anomalies ? '—' : anomalies.confirmedLeakCount}
              </p>
            </div>
            <div>
              <p className="text-xs text-ink-muted">{t.commandCentre.anomalies.resolved}</p>
              <p className="mt-1 font-mono text-lg font-medium text-status-success-fg tabular-nums">
                {loading || !anomalies ? '—' : anomalies.resolvedCount}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 border-t border-border-subtle pt-4">
            {SEVERITY_ORDER.map((severity) => (
              <StatusBadge
                key={severity}
                status={severity}
                label={`${t.commandCentre.severity[severity]}: ${loading || !anomalies ? '—' : anomalies.bySeverity[severity]}`}
              />
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t.commandCentre.inspections.title}</CardTitle>
          <CardDescription>{t.commandCentre.inspections.subtitle}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="border-r border-border-subtle pr-2">
              <p className="text-xs text-ink-muted">{t.commandCentre.inspections.total}</p>
              <p className="mt-1 font-mono text-lg font-medium text-civic-navy tabular-nums">
                {loading || !inspections ? '—' : inspections.total}
              </p>
            </div>
            <div className="border-r border-border-subtle pr-2">
              <p className="text-xs text-ink-muted">{t.commandCentre.inspections.active}</p>
              <p className="mt-1 font-mono text-lg font-medium text-status-info-fg tabular-nums">
                {loading || !inspections ? '—' : inspections.activeCount}
              </p>
            </div>
            <div className="border-r border-border-subtle pr-2">
              <p className="text-xs text-ink-muted">{t.commandCentre.inspections.pendingVerification}</p>
              <p className="mt-1 font-mono text-lg font-medium text-status-warning-fg tabular-nums">
                {loading || !inspections ? '—' : inspections.pendingVerificationCount}
              </p>
            </div>
            <div>
              <p className="text-xs text-ink-muted">{t.commandCentre.inspections.overdue}</p>
              <p className="mt-1 font-mono text-lg font-medium text-status-danger-fg tabular-nums">
                {loading || !inspections ? '—' : inspections.overdueCount}
              </p>
            </div>
          </div>

          <p className="border-t border-border-subtle pt-4 text-xs leading-relaxed text-ink-muted">
            {t.commandCentre.inspections.closedSummary}:{' '}
            <span className="font-mono font-medium text-ink-primary tabular-nums">
              {loading || !inspections ? '—' : inspections.closedCount}
            </span>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
