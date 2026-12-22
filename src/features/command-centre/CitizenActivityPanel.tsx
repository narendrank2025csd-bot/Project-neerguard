import { ArrowRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ApiSuccessResponse } from '../../../shared/api.ts';
import type { CitizenComplaintsSummaryDto } from '../../../shared/citizen-portal.ts';
import type { SupportedLocale } from '../../../shared/enums.ts';
import type { OperationalRouteId } from '../../app/route-config.ts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/Card.tsx';
import type { Messages } from '../../i18n/index.ts';

export interface CitizenActivityPanelProps {
  locale: SupportedLocale;
  t: Messages;
  onNavigate?: (route: OperationalRouteId) => void;
  canReadWater?: boolean;
  canReadLeakage?: boolean;
  canReadGeographic?: boolean;
  canReadComplaints?: boolean;
}

export function CitizenActivityPanel({
  locale,
  t,
  onNavigate,
  canReadWater = false,
  canReadLeakage = false,
  canReadGeographic = false,
  canReadComplaints = false,
}: CitizenActivityPanelProps) {
  const pt = t.portal;
  const ct = pt.commandCentrePanel;
  const [summary, setSummary] = useState<CitizenComplaintsSummaryDto | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/v1/public/complaints/summary', { headers: { Accept: 'application/json' } })
      .then(async (res) => {
        if (!res.ok) return null;
        const body = (await res.json()) as ApiSuccessResponse<CitizenComplaintsSummaryDto>;
        return body.data;
      })
      .then((data) => {
        if (active && data) setSummary(data);
      })
      .catch(() => {
        // Non-blocking supplementary summary; keep core Command Centre resilient.
      });
    return () => {
      active = false;
    };
  }, []);

  const allLinks: Array<{ id: OperationalRouteId; label: string; allowed: boolean }> = [
    { id: 'maintenance', label: ct.goComplaints, allowed: canReadComplaints },
    { id: 'water_intelligence', label: ct.goWater, allowed: canReadWater },
    { id: 'leakage_intelligence', label: ct.goLeakage, allowed: canReadLeakage },
    { id: 'geographic_intelligence', label: ct.goGeographic, allowed: canReadGeographic },
  ];
  const links = allLinks.filter((l) => l.allowed);

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <CardTitle>{ct.title}</CardTitle>
          <CardDescription>{ct.subtitle}</CardDescription>
        </div>
        {onNavigate && links.length > 0 ? (
          <div className="flex flex-wrap items-center gap-3 text-xs">
            {links.map((link) => (
              <button
                key={link.id}
                type="button"
                onClick={() => onNavigate(link.id)}
                className="inline-flex items-center gap-1 font-medium text-water-teal hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                {link.label}
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </button>
            ))}
          </div>
        ) : null}
      </CardHeader>

      <CardContent className="space-y-5">
        <div className="grid grid-cols-2 gap-4 border-b border-border-subtle pb-4 sm:grid-cols-4">
          <div>
            <p className="text-xs text-ink-muted">{ct.openLabel}</p>
            <p className="mt-1 font-mono text-lg font-semibold text-status-warning-fg tabular-nums">
              {summary ? summary.openCount : '—'}
            </p>
          </div>
          <div>
            <p className="text-xs text-ink-muted">{ct.inProgressLabel}</p>
            <p className="mt-1 font-mono text-lg font-semibold text-status-info-fg tabular-nums">
              {summary ? summary.inProgressCount : '—'}
            </p>
          </div>
          <div>
            <p className="text-xs text-ink-muted">{ct.resolvedLabel}</p>
            <p className="mt-1 font-mono text-lg font-semibold text-status-success-fg tabular-nums">
              {summary ? summary.resolvedCount : '—'}
            </p>
          </div>
          <div>
            <p className="text-xs text-ink-muted">{ct.totalLabel}</p>
            <p className="mt-1 font-mono text-lg font-semibold text-civic-navy tabular-nums">
              {summary ? summary.total : '—'}
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <h3 className="text-xs font-semibold text-ink-secondary">{ct.recentTitle}</h3>
          {!summary || summary.recent.length === 0 ? (
            <p className="text-xs text-ink-muted">{ct.empty}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[540px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-border-default text-ink-muted">
                    <th className="py-2 pr-4 font-medium">{ct.colRef}</th>
                    <th className="py-2 pr-4 font-medium">{ct.colCategory}</th>
                    <th className="py-2 pr-4 font-medium">{ct.colDistrict}</th>
                    <th className="py-2 font-medium text-right">{ct.colStatus}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {summary.recent.map((row) => (
                    <tr key={row.referenceNumber}>
                      <td className="py-2.5 pr-4 font-mono text-civic-navy tabular-nums">
                        {row.referenceNumber}
                      </td>
                      <td className="py-2.5 pr-4 text-ink-primary">
                        {pt.categories[row.category]}
                      </td>
                      <td className="py-2.5 pr-4 text-ink-secondary">
                        {locale === 'ta' ? row.districtNameTa : row.districtNameEn}
                      </td>
                      <td className="py-2.5 text-right font-medium text-ink-primary">
                        {pt.statuses[row.status]}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
