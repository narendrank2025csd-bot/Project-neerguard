import { useState, type FormEvent } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, Waves } from 'lucide-react';
import type { SupportedLocale } from '../../../shared/enums.ts';
import {
  INFRASTRUCTURE_DATA_SOURCES,
  RESERVOIR_DATA_QUALITIES,
  type InfrastructureDataSource,
  type RecordReservoirObservationInput,
  type ReservoirDataQuality,
  type ReservoirSummaryDto,
} from '../../../shared/infrastructure-intelligence.ts';
import { Badge } from '../../components/ui/Badge.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Card } from '../../components/ui/Card.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { Input } from '../../components/ui/Input.tsx';
import { Select } from '../../components/ui/Select.tsx';
import type { Messages } from '../../i18n/index.ts';
import { dataSourceBadgeTone, formatInfraDateTime, qualityBadgeTone } from './constants.ts';

export interface ReservoirIntelligencePanelProps {
  reservoirs: readonly ReservoirSummaryDto[];
  canWrite: boolean;
  locale: SupportedLocale;
  t: Messages;
  onSelectAssetRef: (assetRef: string) => void;
  onRecordObservation: (assetRef: string, input: RecordReservoirObservationInput) => Promise<void>;
}

export function ReservoirIntelligencePanel({
  reservoirs,
  canWrite,
  locale,
  t,
  onSelectAssetRef,
  onRecordObservation,
}: ReservoirIntelligencePanelProps) {
  const it = t.infrastructureIntelligence;
  const [selectedRef, setSelectedRef] = useState<string>('');
  const [recordedAt, setRecordedAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [storedVolumeMcm, setStoredVolumeMcm] = useState('');
  const [waterLevelM, setWaterLevelM] = useState('');
  const [inflowMld, setInflowMld] = useState('');
  const [outflowMld, setOutflowMld] = useState('');
  const [dataQuality, setDataQuality] = useState<ReservoirDataQuality>('PROVISIONAL');
  const [dataSource, setDataSource] = useState<InfrastructureDataSource>('MANUAL_ENTRY');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const activeRef = selectedRef || reservoirs[0]?.assetRef || '';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeRef) return;
    const vol = Number(storedVolumeMcm);
    if (!Number.isFinite(vol) || vol < 0) {
      setFeedback({ kind: 'err', text: 'Enter a valid stored volume in MCM.' });
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      await onRecordObservation(activeRef, {
        recordedAt: `${recordedAt}T06:00:00.000Z`,
        storedVolumeMcm: vol,
        waterLevelM: waterLevelM.trim() ? Number(waterLevelM) : null,
        inflowMld: inflowMld.trim() ? Number(inflowMld) : null,
        outflowMld: outflowMld.trim() ? Number(outflowMld) : null,
        dataQuality,
        dataSource,
      });
      setStoredVolumeMcm('');
      setWaterLevelM('');
      setInflowMld('');
      setOutflowMld('');
      setFeedback({ kind: 'ok', text: `Observation recorded for ${activeRef}.` });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to record reservoir observation.',
      });
    } finally {
      setBusy(false);
    }
  };

  if (reservoirs.length === 0) {
    return (
      <EmptyState
        icon={<Waves className="h-5 w-5" aria-hidden="true" />}
        title={it.tabs.reservoirs}
        description={it.empty}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div
        role="note"
        className="flex items-start gap-2.5 rounded-md border border-provenance-border bg-provenance-bg px-4 py-2.5 text-xs text-provenance-ink"
      >
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{it.scadaNotice}</span>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {reservoirs.map((res) => {
          const latest = res.latestObservation;
          const chartData = res.trend.map((obs) => ({
            date: obs.recordedAt.slice(5, 10),
            storagePct: obs.storagePct,
            storedVolumeMcm: obs.storedVolumeMcm,
          }));
          const hasPlottableStoragePct = chartData.some((pt) => pt.storagePct !== null);

          return (
            <Card key={res.assetRef} padded className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <button
                    type="button"
                    onClick={() => onSelectAssetRef(res.assetRef)}
                    className="text-left text-base font-semibold text-civic-navy hover:underline cursor-pointer"
                  >
                    {locale === 'ta' ? res.nameTa : res.nameEn}
                  </button>
                  <p className="font-mono text-[11px] text-ink-muted">
                    {res.assetRef} · {locale === 'ta' ? res.districtNameTa : res.districtNameEn}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {latest ? (
                    <Badge tone={qualityBadgeTone(latest.dataQuality)}>
                      {it.quality[latest.dataQuality]}
                    </Badge>
                  ) : null}
                  {latest?.verificationStatus ? (
                    <Badge
                      tone={
                        latest.verificationStatus === 'VERIFIED'
                          ? 'success'
                          : latest.verificationStatus === 'REJECTED'
                            ? 'danger'
                            : 'neutral'
                      }
                    >
                      {it.verificationStatuses[latest.verificationStatus]}
                    </Badge>
                  ) : null}
                  <Badge tone={dataSourceBadgeTone(res.dataSource)}>
                    {it.dataSources[res.dataSource]}
                  </Badge>
                </div>
              </div>

              <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                <div className="rounded-sm border border-border-subtle bg-surface-subtle p-2.5">
                  <dt className="text-ink-muted">{it.reservoirs.capacity}</dt>
                  <dd className="mt-1 text-sm font-semibold text-civic-navy tabular-nums">
                    {res.storageCapacityMcm != null ? `${res.storageCapacityMcm.toFixed(1)} MCM` : '—'}
                  </dd>
                </div>
                <div className="rounded-sm border border-border-subtle bg-surface-subtle p-2.5">
                  <dt className="text-ink-muted">{it.reservoirs.stored}</dt>
                  <dd className="mt-1 text-sm font-semibold text-civic-navy tabular-nums">
                    {latest ? `${latest.storedVolumeMcm.toFixed(1)} MCM` : '—'}
                  </dd>
                </div>
                <div className="rounded-sm border border-border-subtle bg-surface-subtle p-2.5">
                  <dt className="text-ink-muted">{it.reservoirs.storagePct}</dt>
                  <dd className="mt-1 text-sm font-semibold text-water-teal tabular-nums">
                    {latest?.storagePct != null ? `${latest.storagePct.toFixed(1)}%` : '—'}
                  </dd>
                </div>
                <div className="rounded-sm border border-border-subtle bg-surface-subtle p-2.5">
                  <dt className="text-ink-muted">{it.reservoirs.waterLevel}</dt>
                  <dd className="mt-1 text-sm font-semibold text-ink-primary tabular-nums">
                    {latest?.waterLevelM != null ? `${latest.waterLevelM.toFixed(2)} m` : '—'}
                  </dd>
                </div>
              </dl>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-ink-muted">
                  <span className="font-medium text-ink-secondary">{it.reservoirs.trendTitle}</span>
                  <span>
                    {it.reservoirs.lastUpdated}:{' '}
                    {formatInfraDateTime(latest?.recordedAt, locale)}
                  </span>
                </div>

                {!hasPlottableStoragePct ? (
                  <p className="rounded-sm border border-border-subtle bg-surface-subtle px-3 py-6 text-center text-xs text-ink-muted">
                    {it.reservoirs.noObservations}
                  </p>
                ) : (
                  <div className="h-44 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#475569' }} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#475569' }} unit="%" />
                        <RechartsTooltip
                          formatter={(value) => [
                            value == null || Number.isNaN(Number(value))
                              ? '—'
                              : `${Number(value).toFixed(1)}%`,
                            'Storage %',
                          ]}
                        />
                        <Area
                          type="monotone"
                          dataKey="storagePct"
                          stroke="#0f766e"
                          fill="#0f766e"
                          fillOpacity={0.18}
                          strokeWidth={2}
                          connectNulls={false}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            </Card>
          );
        })}
      </div>

      {canWrite ? (
        <Card padded className="space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-civic-navy">{it.actions.recordObservation}</h3>
            <p className="text-xs text-ink-muted">
              Manually record a reservoir level reading with explicit quality and data source tags.
            </p>
          </div>

          {feedback ? (
            <div
              role="alert"
              className={`rounded-sm border px-3 py-2 text-xs ${
                feedback.kind === 'ok'
                  ? 'border-status-success-border bg-status-success-bg text-status-success-fg'
                  : 'border-status-danger-border bg-status-danger-bg text-status-danger-fg'
              }`}
            >
              {feedback.text}
            </div>
          ) : null}

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Select
                label="Reservoir"
                value={activeRef}
                onValueChange={setSelectedRef}
                options={reservoirs.map((r) => ({
                  value: r.assetRef,
                  label: `${r.assetRef} — ${locale === 'ta' ? r.nameTa : r.nameEn}`,
                }))}
              />
              <Input
                type="date"
                label="Observation Date"
                value={recordedAt}
                onChange={(e) => setRecordedAt(e.target.value)}
                required
              />
              <Input
                type="number"
                step="0.01"
                min="0"
                label="Stored Volume (MCM)"
                value={storedVolumeMcm}
                onChange={(e) => setStoredVolumeMcm(e.target.value)}
                placeholder="e.g., 64.5"
                required
              />
              <Input
                type="number"
                step="0.01"
                min="0"
                label="Water Level (m)"
                value={waterLevelM}
                onChange={(e) => setWaterLevelM(e.target.value)}
                placeholder="optional"
              />
              <Input
                type="number"
                step="0.1"
                min="0"
                label="Inflow (MLD)"
                value={inflowMld}
                onChange={(e) => setInflowMld(e.target.value)}
                placeholder="optional"
              />
              <Input
                type="number"
                step="0.1"
                min="0"
                label="Outflow (MLD)"
                value={outflowMld}
                onChange={(e) => setOutflowMld(e.target.value)}
                placeholder="optional"
              />
              <Select
                label="Data Quality"
                value={dataQuality}
                onValueChange={(v) => setDataQuality(v as ReservoirDataQuality)}
                options={RESERVOIR_DATA_QUALITIES.map((q) => ({
                  value: q,
                  label: it.quality[q],
                }))}
              />
              <Select
                label="Data Source"
                value={dataSource}
                onValueChange={(v) => setDataSource(v as InfrastructureDataSource)}
                options={INFRASTRUCTURE_DATA_SOURCES.map((s) => ({
                  value: s,
                  label: it.dataSources[s],
                }))}
              />
            </div>
            <Button type="submit" variant="primary" size="sm" loading={busy}>
              {it.actions.recordObservation}
            </Button>
          </form>
        </Card>
      ) : null}
    </div>
  );
}
