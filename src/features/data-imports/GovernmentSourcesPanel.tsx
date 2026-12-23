import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, Globe, Play, Search, Upload } from 'lucide-react';
import type { DataImportBatchDetailDto } from '../../../shared/data-imports.ts';
import type { SupportedLocale } from '../../../shared/enums.ts';
import type {
  GovernmentDataProviderDto,
  NwdpDiscoveredDatasetDto,
  NwdpPreviewResultDto,
  NwdpVerifiedDatasetSpec,
  ProviderVerificationStatus,
} from '../../../shared/government-data-providers.ts';
import { Badge, type BadgeTone } from '../../components/ui/Badge.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Card } from '../../components/ui/Card.tsx';
import { Input } from '../../components/ui/Input.tsx';
import type { Messages } from '../../i18n/index.ts';
import { apiRequest } from '../../lib/api-client.ts';
import { useOptionalAuth } from '../auth/auth-context.tsx';

function providerTone(status: ProviderVerificationStatus): BadgeTone {
  switch (status) {
    case 'ACTIVE_OPEN_DATA':
      return 'success';
    case 'PENDING_LIVE_VERIFICATION':
      return 'info';
    case 'RESTRICTED_MANUAL_ACCESS':
      return 'danger';
    default:
      return 'warning';
  }
}

export interface GovernmentSourcesPanelProps {
  locale: SupportedLocale;
  t: Messages;
  canStage: boolean;
  onStagedBatch: (batch: DataImportBatchDetailDto) => void;
}

export function GovernmentSourcesPanel({
  locale,
  t,
  canStage,
  onStagedBatch,
}: GovernmentSourcesPanelProps) {
  const gt = t.dataImports.govSources;
  const auth = useOptionalAuth();
  const firebaseUser = auth?.firebaseUser ?? null;

  const [providers, setProviders] = useState<readonly GovernmentDataProviderDto[]>([]);
  const [catalog, setCatalog] = useState<readonly NwdpVerifiedDatasetSpec[]>([]);
  const [persistenceMode, setPersistenceMode] = useState<string>('UNCONFIGURED');
  const [query, setQuery] = useState('Tamil Nadu');
  const [discovered, setDiscovered] = useState<readonly NwdpDiscoveredDatasetDto[]>([]);
  const [discoverTotal, setDiscoverTotal] = useState<number | null>(null);
  const [preview, setPreview] = useState<NwdpPreviewResultDto | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const getToken = useCallback(async () => {
    if (!firebaseUser) throw new Error('Sign in is required.');
    return firebaseUser.getIdToken();
  }, [firebaseUser]);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!firebaseUser) return;
      try {
        const idToken = await firebaseUser.getIdToken();
        const res = await apiRequest<{
          providers: readonly GovernmentDataProviderDto[];
          verifiedNwdpCatalog: readonly NwdpVerifiedDatasetSpec[];
          persistenceMode: string;
        }>('/api/v1/data-imports/gov-sources', { method: 'GET', idToken });
        if (!active) return;
        setProviders(res.data.providers);
        setCatalog(res.data.verifiedNwdpCatalog);
        setPersistenceMode(res.data.persistenceMode);
      } catch (err) {
        if (!active) return;
        setErrorMsg(err instanceof Error ? err.message : 'Unable to load government data sources.');
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [firebaseUser]);

  const handleDiscover = async () => {
    setBusyKey('discover');
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const idToken = await getToken();
      const params = new URLSearchParams({ q: query.trim() || 'Tamil Nadu', rows: '12' });
      const res = await apiRequest<{
        upstreamTotal: number;
        datasets: readonly NwdpDiscoveredDatasetDto[];
      }>(`/api/v1/data-imports/gov-sources/nwdp/discover?${params.toString()}`, {
        method: 'GET',
        idToken,
      });
      setDiscovered(res.data.datasets);
      setDiscoverTotal(res.data.upstreamTotal);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Live discovery failed.');
    } finally {
      setBusyKey(null);
    }
  };

  const handlePreview = async (datasetKey: string) => {
    setBusyKey(`preview:${datasetKey}`);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const idToken = await getToken();
      const params = new URLSearchParams({ datasetKey, limit: '10', offset: '0' });
      const res = await apiRequest<NwdpPreviewResultDto>(
        `/api/v1/data-imports/gov-sources/nwdp/preview?${params.toString()}`,
        { method: 'GET', idToken },
      );
      setPreview(res.data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to fetch live preview.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleStage = async (datasetKey: string) => {
    setBusyKey(`stage:${datasetKey}`);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const idToken = await getToken();
      const res = await apiRequest<{
        batch: DataImportBatchDetailDto;
        previewSummary: { fetchedCount: number };
      }>('/api/v1/data-imports/gov-sources/nwdp/stage', {
        method: 'POST',
        body: { datasetKey, limit: 20, offset: 0 },
        idToken,
      });
      setStatusMsg(
        gt.stagedOk
          .replace('{count}', String(res.data.previewSummary.fetchedCount))
          .replace('{ref}', res.data.batch.importRef),
      );
      onStagedBatch(res.data.batch);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to stage import batch.');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h2 className="text-base font-semibold text-civic-navy">{gt.title}</h2>
        <p className="max-w-4xl text-xs leading-relaxed text-ink-muted">{gt.subtitle}</p>
      </div>

      {persistenceMode === 'UNCONFIGURED' ? (
        <div
          role="note"
          className="rounded-sm border border-status-info-border bg-status-info-bg px-4 py-2 text-xs text-status-info-fg"
        >
          {gt.dbNotice}
        </div>
      ) : null}

      {errorMsg ? (
        <div
          role="alert"
          className="rounded-sm border border-status-danger-border bg-status-danger-bg px-4 py-2 text-xs text-status-danger-fg"
        >
          {errorMsg}
        </div>
      ) : null}

      {statusMsg ? (
        <div
          role="status"
          className="rounded-sm border border-status-success-border bg-status-success-bg px-4 py-2 text-xs text-status-success-fg"
        >
          {statusMsg}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {providers.map((p) => (
          <Card key={p.id} className="space-y-2 p-4 text-xs">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-0.5">
                <div className="font-semibold text-civic-navy">
                  {locale === 'ta' ? p.providerNameTa : p.providerNameEn}
                </div>
                <div className="text-[11px] text-ink-muted">
                  {locale === 'ta' ? p.officialSourceNameTa : p.officialSourceNameEn}
                </div>
              </div>
              <Badge tone={providerTone(p.verificationStatus)}>{p.verificationStatus}</Badge>
            </div>
            <p className="text-[11px] leading-relaxed text-ink-secondary">
              {locale === 'ta' ? p.notesTa : p.notesEn}
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-2 text-[11px] text-ink-muted">
              <span>{p.integrationMethod}</span>
              <a
                href={p.officialSourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-civic-navy hover:underline"
              >
                <Globe className="h-3 w-3" aria-hidden="true" />
                Portal
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            </div>
          </Card>
        ))}
      </div>

      <Card className="overflow-x-auto p-0">
        <div className="border-b border-border-default px-4 py-3">
          <h3 className="text-sm font-semibold text-civic-navy">{gt.catalogTitle}</h3>
        </div>
        <table className="w-full min-w-[780px] border-collapse text-left text-xs">
          <thead className="border-b border-border-default bg-surface-subtle text-ink-muted">
            <tr>
              <th className="px-4 py-2 font-medium">Dataset</th>
              <th className="px-4 py-2 font-medium">Category & Metric</th>
              <th className="px-4 py-2 font-medium">License</th>
              <th className="px-4 py-2 font-medium">Frequency</th>
              <th className="px-4 py-2 font-medium text-right">{gt.totalRecords}</th>
              <th className="px-4 py-2 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-subtle">
            {catalog.map((ds) => (
              <tr key={ds.datasetKey} className="hover:bg-surface-subtle">
                <td className="px-4 py-2.5">
                  <div className="font-medium text-ink-primary">
                    {locale === 'ta' ? ds.titleTa : ds.titleEn}
                  </div>
                  <div className="font-mono text-[11px] text-ink-muted">{ds.datasetKey}</div>
                </td>
                <td className="px-4 py-2.5 whitespace-nowrap">
                  <div className="text-ink-primary">{ds.targetCategory}</div>
                  <div className="font-mono text-[11px] text-ink-muted">
                    {ds.measurementType} ({ds.unit})
                  </div>
                </td>
                <td className="px-4 py-2.5 text-ink-secondary whitespace-nowrap">{ds.license}</td>
                <td className="px-4 py-2.5 text-ink-secondary whitespace-nowrap">
                  {ds.updateFrequency}
                </td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums text-civic-navy">
                  {ds.verifiedRecordCount.toLocaleString()}
                </td>
                <td className="px-4 py-2.5 text-right whitespace-nowrap">
                  <div className="inline-flex items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      loading={busyKey === `preview:${ds.datasetKey}`}
                      leadingIcon={<Play className="h-3 w-3" aria-hidden="true" />}
                      onClick={() => void handlePreview(ds.datasetKey)}
                    >
                      {gt.previewButton}
                    </Button>
                    {canStage ? (
                      <Button
                        size="sm"
                        variant="primary"
                        loading={busyKey === `stage:${ds.datasetKey}`}
                        leadingIcon={<Upload className="h-3 w-3" aria-hidden="true" />}
                        onClick={() => void handleStage(ds.datasetKey)}
                      >
                        {gt.stageButton}
                      </Button>
                    ) : null}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {preview ? (
        <Card className="overflow-x-auto p-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-default px-4 py-3 text-xs">
            <div>
              <h3 className="text-sm font-semibold text-civic-navy">{gt.previewTitle}</h3>
              <p className="font-mono text-[11px] text-ink-muted">{preview.dataset.titleEn}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="neutral">
                {gt.totalRecords}: {preview.upstreamTotalRecords.toLocaleString()}
              </Badge>
              <Badge tone="info">
                {gt.fetchedLabel}: {preview.fetchedCount}
              </Badge>
              <Badge tone="success">
                {gt.validLabel}: {preview.validCount}
              </Badge>
              {preview.invalidCount > 0 ? (
                <Badge tone="danger">
                  {gt.invalidLabel}: {preview.invalidCount}
                </Badge>
              ) : null}
              {preview.unmappedDistrictCount > 0 ? (
                <Badge tone="warning">
                  {gt.unmappedLabel}: {preview.unmappedDistrictCount}
                </Badge>
              ) : null}
            </div>
          </div>
          <table className="w-full min-w-[780px] border-collapse text-left text-xs">
            <thead className="border-b border-border-default bg-surface-subtle text-ink-muted">
              <tr>
                <th className="px-4 py-2 font-medium">Station / Ref</th>
                <th className="px-4 py-2 font-medium">District Map</th>
                <th className="px-4 py-2 font-medium">Measurement</th>
                <th className="px-4 py-2 font-medium">Observed At</th>
                <th className="px-4 py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {preview.rows.map((r) => (
                <tr key={r.sourceReference}>
                  <td className="px-4 py-2">
                    <div className="font-medium text-ink-primary">{r.stationName || '—'}</div>
                    <div className="font-mono text-[11px] text-ink-muted">{r.assetRef}</div>
                  </td>
                  <td className="px-4 py-2 whitespace-nowrap">
                    <div className="font-mono text-civic-navy">{r.districtCode ?? 'UNMAPPED'}</div>
                    <div className="text-[11px] text-ink-muted">{r.rawDistrict ?? '—'}</div>
                  </td>
                  <td className="px-4 py-2 font-mono tabular-nums whitespace-nowrap">
                    {r.value ?? r.rawValue ?? '—'} {r.unit}
                  </td>
                  <td className="px-4 py-2 font-mono text-[11px] text-ink-muted whitespace-nowrap">
                    {r.observedAt ?? '—'}
                  </td>
                  <td className="px-4 py-2">
                    {r.valid ? (
                      <Badge tone="success">VALID</Badge>
                    ) : (
                      <div className="space-y-0.5">
                        <Badge tone="danger">INVALID</Badge>
                        <div className="text-[10px] text-status-danger-fg">
                          {r.issues.join(' ')}
                        </div>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : null}

      <Card className="space-y-3 p-4 text-xs">
        <h3 className="text-sm font-semibold text-civic-navy">{gt.discoverTitle}</h3>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="flex-1">
            <Input
              label=""
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={gt.discoverPlaceholder}
            />
          </div>
          <Button
            size="sm"
            variant="outline"
            loading={busyKey === 'discover'}
            leadingIcon={<Search className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => void handleDiscover()}
          >
            {gt.discoverButton}
          </Button>
        </div>
        {discovered.length > 0 ? (
          <div className="space-y-2">
            <div className="text-[11px] text-ink-muted">
              Showing {discovered.length} of {discoverTotal ?? discovered.length} datasets from
              nwdp.nwic.gov.in
            </div>
            <div className="divide-y divide-border-subtle rounded-sm border border-border-default">
              {discovered.map((d) => (
                <div
                  key={d.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                >
                  <div>
                    <div className="font-medium text-ink-primary">{d.title}</div>
                    <div className="text-[11px] text-ink-muted">
                      {d.organization} · {d.license} · {d.formats.join(', ') || 'N/A'} ·{' '}
                      {d.datastoreActiveCount}/{d.resourceCount} API-active
                    </div>
                  </div>
                  <a
                    href={d.portalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] text-civic-navy hover:underline"
                  >
                    NWDP
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </Card>
    </div>
  );
}
