import { useEffect, useState } from 'react';
import { ArrowRight, Building2 } from 'lucide-react';
import type { InfrastructureOverviewDto } from '../../../shared/infrastructure-intelligence.ts';
import { Badge } from '../../components/ui/Badge.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Card } from '../../components/ui/Card.tsx';
import type { Messages } from '../../i18n/index.ts';
import { apiRequest } from '../../lib/api-client.ts';
import { useOptionalAuth } from '../auth/auth-context.tsx';
import type { OperationalRouteId } from '../../app/route-config.ts';

export interface InfrastructureSummaryStripProps {
  t: Messages;
  onNavigate?: (route: OperationalRouteId) => void;
}

export function InfrastructureSummaryStrip({ t, onNavigate }: InfrastructureSummaryStripProps) {
  const auth = useOptionalAuth();
  const firebaseUser = auth?.firebaseUser ?? null;
  const [overview, setOverview] = useState<InfrastructureOverviewDto | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!firebaseUser) return;
      try {
        const idToken = await firebaseUser.getIdToken();
        const data = await apiRequest<InfrastructureOverviewDto>(
          '/api/v1/infrastructure/overview',
          { method: 'GET', idToken },
        );
        if (active) setOverview(data.data);
      } catch {
        // Keep Command Centre resilient if infrastructure summary is unavailable.
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [firebaseUser]);

  if (!overview) return null;

  const st = t.infrastructureIntelligence.commandCentreStrip;
  const it = t.infrastructureIntelligence;

  return (
    <Card padded className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-civic-navy" aria-hidden="true" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-civic-navy">{st.title}</h2>
              {overview.hasSyntheticData ? (
                <Badge tone="provenance">SYNTHETIC_DEMO</Badge>
              ) : null}
            </div>
            <p className="text-xs text-ink-muted">{st.subtitle}</p>
          </div>
        </div>
        {onNavigate ? (
          <Button
            size="sm"
            variant="outline"
            trailingIcon={<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => onNavigate('infrastructure_intelligence')}
          >
            {it.actions.openModule}
          </Button>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6 text-xs">
        <div className="rounded-sm border border-border-subtle bg-surface-subtle p-2.5">
          <div className="text-ink-muted">{it.kpis.totalAssets}</div>
          <div className="mt-0.5 text-base font-semibold tabular-nums text-civic-navy">
            {overview.totalAssets}
          </div>
        </div>
        <div className="rounded-sm border border-border-subtle bg-surface-subtle p-2.5">
          <div className="text-ink-muted">{it.kpis.healthy}</div>
          <div className="mt-0.5 text-base font-semibold tabular-nums text-status-success-fg">
            {overview.healthyCount}
          </div>
        </div>
        <div className="rounded-sm border border-border-subtle bg-surface-subtle p-2.5">
          <div className="text-ink-muted">{it.kpis.needsAttention}</div>
          <div className="mt-0.5 text-base font-semibold tabular-nums text-status-warning-fg">
            {overview.needsAttentionCount}
          </div>
        </div>
        <div className="rounded-sm border border-border-subtle bg-surface-subtle p-2.5">
          <div className="text-ink-muted">{it.kpis.critical}</div>
          <div className="mt-0.5 text-base font-semibold tabular-nums text-status-danger-fg">
            {overview.criticalCount}
          </div>
        </div>
        <div className="rounded-sm border border-border-subtle bg-surface-subtle p-2.5">
          <div className="text-ink-muted">{st.complaintsLinked}</div>
          <div className="mt-0.5 text-base font-semibold tabular-nums text-water-teal">
            {overview.linkedComplaintsCount}
          </div>
        </div>
        <div className="rounded-sm border border-border-subtle bg-surface-subtle p-2.5">
          <div className="text-ink-muted">{st.leakageLinked}</div>
          <div className="mt-0.5 text-base font-semibold tabular-nums text-civic-navy">
            {overview.linkedLeakageCount}
          </div>
        </div>
      </div>
    </Card>
  );
}
