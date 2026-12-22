import { useEffect, useState } from 'react';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import type { DataReadinessSummaryDto } from '../../../shared/data-imports.ts';
import type { OperationalRouteId } from '../../app/route-config.ts';
import { Badge } from '../../components/ui/Badge.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Card } from '../../components/ui/Card.tsx';
import type { Messages } from '../../i18n/index.ts';
import { apiRequest } from '../../lib/api-client.ts';
import { useOptionalAuth } from '../auth/auth-context.tsx';

export interface DataReadinessStripProps {
  t: Messages;
  onNavigate?: (route: OperationalRouteId) => void;
  readinessOverride?: DataReadinessSummaryDto | null;
}

export function DataReadinessStrip({
  t,
  onNavigate,
  readinessOverride,
}: DataReadinessStripProps) {
  const auth = useOptionalAuth();
  const firebaseUser = auth?.firebaseUser ?? null;
  const [fetched, setFetched] = useState<DataReadinessSummaryDto | null>(null);

  useEffect(() => {
    if (readinessOverride !== undefined) return;
    let active = true;
    async function load() {
      if (!firebaseUser) return;
      try {
        const idToken = await firebaseUser.getIdToken();
        const res = await apiRequest<DataReadinessSummaryDto>('/api/v1/data-imports/readiness', {
          method: 'GET',
          idToken,
        });
        if (active) setFetched(res.data);
      } catch {
        // Keep host views resilient when readiness endpoint is unavailable
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [firebaseUser, readinessOverride]);

  const data = readinessOverride !== undefined ? readinessOverride : fetched;
  if (!data) return null;

  const dt = t.dataImports;
  const statusTone =
    data.readinessStatus === 'OPERATIONAL_READY'
      ? 'success'
      : data.readinessStatus === 'PARTIALLY_VERIFIED'
        ? 'warning'
        : data.readinessStatus === 'NO_DATA'
          ? 'neutral'
          : 'provenance';

  return (
    <Card padded className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-civic-navy" aria-hidden="true" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-civic-navy">{dt.readinessTitle}</h2>
              <Badge tone={statusTone}>{dt.readinessStatuses[data.readinessStatus]}</Badge>
            </div>
            <p className="text-xs text-ink-muted">{dt.readinessSubtitle}</p>
          </div>
        </div>
        {onNavigate ? (
          <Button
            size="sm"
            variant="outline"
            trailingIcon={<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => onNavigate('data_imports')}
          >
            {dt.actions.openModule}
          </Button>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6 text-xs">
        <div className="rounded-sm border border-border-subtle bg-surface-subtle p-2.5">
          <div className="text-ink-muted">{dt.metrics.verifiedAssets}</div>
          <div className="mt-0.5 text-base font-semibold tabular-nums text-status-info-fg">
            {data.verifiedAssetCount}
          </div>
        </div>
        <div className="rounded-sm border border-border-subtle bg-surface-subtle p-2.5">
          <div className="text-ink-muted">{dt.metrics.syntheticAssets}</div>
          <div className="mt-0.5 text-base font-semibold tabular-nums text-provenance-ink">
            {data.syntheticAssetCount}
          </div>
        </div>
        <div className="rounded-sm border border-border-subtle bg-surface-subtle p-2.5">
          <div className="text-ink-muted">{dt.metrics.verifiedShare}</div>
          <div className="mt-0.5 text-base font-semibold tabular-nums text-civic-navy">
            {data.totalInfrastructureAssets > 0 ? `${data.verifiedSharePct.toFixed(1)}%` : '—'}
          </div>
          {(data.unverifiedImportAssetCount ?? 0) > 0 ? (
            <div className="mt-0.5 text-[10px] text-status-warning-fg tabular-nums">
              {dt.metrics.unverifiedImports}: {data.unverifiedImportAssetCount}
            </div>
          ) : null}
        </div>
        <div className="rounded-sm border border-border-subtle bg-surface-subtle p-2.5">
          <div className="text-ink-muted">{dt.metrics.unmappedAssets}</div>
          <div className="mt-0.5 text-base font-semibold tabular-nums text-status-warning-fg">
            {data.unmappedAssetCount}
          </div>
        </div>
        <div className="rounded-sm border border-border-subtle bg-surface-subtle p-2.5">
          <div className="text-ink-muted">{dt.metrics.freshReservoirs}</div>
          <div className="mt-0.5 text-base font-semibold tabular-nums text-water-teal">
            {data.reservoirsWithRecentData} / {data.reservoirCount}
          </div>
        </div>
        <div className="rounded-sm border border-border-subtle bg-surface-subtle p-2.5">
          <div className="text-ink-muted">{dt.metrics.pendingImports}</div>
          <div className="mt-0.5 text-base font-semibold tabular-nums text-civic-navy">
            {data.pendingApprovalCount}
          </div>
        </div>
      </div>
    </Card>
  );
}
