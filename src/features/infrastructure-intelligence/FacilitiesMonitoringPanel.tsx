import { AlertTriangle, Droplets, Gauge } from 'lucide-react';
import type { SupportedLocale } from '../../../shared/enums.ts';
import type { FacilityMonitoringDto, InfrastructureAssetDto } from '../../../shared/infrastructure-intelligence.ts';
import { Badge } from '../../components/ui/Badge.tsx';
import { Card } from '../../components/ui/Card.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import type { Messages } from '../../i18n/index.ts';
import {
  conditionBadgeTone,
  dataSourceBadgeTone,
  formatInfraDate,
  operationalBadgeTone,
} from './constants.ts';

export interface FacilitiesMonitoringPanelProps {
  facilities: FacilityMonitoringDto | null;
  locale: SupportedLocale;
  t: Messages;
  onSelectAsset: (asset: InfrastructureAssetDto) => void;
}

export function FacilitiesMonitoringPanel({
  facilities,
  locale,
  t,
  onSelectAsset,
}: FacilitiesMonitoringPanelProps) {
  const it = t.infrastructureIntelligence;
  const treatmentPlants = facilities?.treatmentPlants ?? [];
  const pumpingStations = facilities?.pumpingStations ?? [];

  return (
    <div className="space-y-6">
      <div
        role="note"
        className="flex items-start gap-2.5 rounded-md border border-status-info-border bg-status-info-bg px-4 py-2.5 text-xs text-status-info-fg"
      >
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{it.scadaNotice}</span>
      </div>

      {/* Water Treatment Plants */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Droplets className="h-4 w-4 text-water-teal" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-civic-navy">{it.facilities.treatmentTitle}</h2>
          <Badge tone="neutral">{treatmentPlants.length}</Badge>
        </div>

        {treatmentPlants.length === 0 ? (
          <EmptyState title={it.facilities.treatmentTitle} description={it.facilities.empty} />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {treatmentPlants.map((plant) => (
              <Card key={plant.assetRef} padded className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onSelectAsset(plant)}
                      className="text-left text-sm font-semibold text-civic-navy hover:underline cursor-pointer"
                    >
                      {locale === 'ta' ? plant.nameTa : plant.nameEn}
                    </button>
                    <p className="font-mono text-[11px] text-ink-muted">
                      {plant.assetRef} ·{' '}
                      {locale === 'ta' ? plant.districtNameTa : plant.districtNameEn}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge tone={conditionBadgeTone(plant.conditionStatus)}>
                      {it.conditions[plant.conditionStatus]}
                    </Badge>
                    <Badge tone={dataSourceBadgeTone(plant.dataSource)}>
                      {it.dataSources[plant.dataSource]}
                    </Badge>
                  </div>
                </div>

                <dl className="grid grid-cols-2 gap-3 border-t border-border-subtle pt-3 text-xs sm:grid-cols-3">
                  <div>
                    <dt className="text-ink-muted">Design Capacity</dt>
                    <dd className="mt-0.5 font-semibold text-ink-primary tabular-nums">
                      {plant.capacityValue !== null && plant.capacityUnit
                        ? `${plant.capacityValue} ${plant.capacityUnit}`
                        : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-ink-muted">{it.facilities.process}</dt>
                    <dd className="mt-0.5 font-medium text-ink-primary">
                      {plant.technicalSpecs.treatmentProcess ?? '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-ink-muted">Status</dt>
                    <dd className="mt-0.5">
                      <Badge tone={operationalBadgeTone(plant.operationalStatus)}>
                        {it.operational[plant.operationalStatus]}
                      </Badge>
                    </dd>
                  </div>
                </dl>

                <div className="flex items-center justify-between border-t border-border-subtle pt-2 text-[11px] text-ink-muted">
                  <span>Last inspection: {formatInfraDate(plant.lastInspectionAt, locale)}</span>
                  <span className="font-mono">SCADA: NOT_CONNECTED</span>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Pumping Stations */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Gauge className="h-4 w-4 text-civic-navy" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-civic-navy">{it.facilities.pumpingTitle}</h2>
          <Badge tone="neutral">{pumpingStations.length}</Badge>
        </div>

        {pumpingStations.length === 0 ? (
          <EmptyState title={it.facilities.pumpingTitle} description={it.facilities.empty} />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {pumpingStations.map((station) => {
              const avail = station.technicalSpecs.pumpCountAvailable;
              const total = station.technicalSpecs.pumpCountTotal;
              return (
                <Card key={station.assetRef} padded className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onSelectAsset(station)}
                        className="text-left text-sm font-semibold text-civic-navy hover:underline cursor-pointer"
                      >
                        {locale === 'ta' ? station.nameTa : station.nameEn}
                      </button>
                      <p className="font-mono text-[11px] text-ink-muted">
                        {station.assetRef} ·{' '}
                        {locale === 'ta' ? station.districtNameTa : station.districtNameEn}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <Badge tone={conditionBadgeTone(station.conditionStatus)}>
                        {it.conditions[station.conditionStatus]}
                      </Badge>
                      <Badge tone={dataSourceBadgeTone(station.dataSource)}>
                        {it.dataSources[station.dataSource]}
                      </Badge>
                    </div>
                  </div>

                  <dl className="grid grid-cols-2 gap-3 border-t border-border-subtle pt-3 text-xs sm:grid-cols-3">
                    <div>
                      <dt className="text-ink-muted">Rated Capacity</dt>
                      <dd className="mt-0.5 font-semibold text-ink-primary tabular-nums">
                        {station.capacityValue !== null && station.capacityUnit
                          ? `${station.capacityValue} ${station.capacityUnit}`
                          : '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-ink-muted">{it.facilities.pumpsAvailable}</dt>
                      <dd className="mt-0.5 font-semibold text-ink-primary tabular-nums">
                        {avail != null && total != null ? `${avail} / ${total}` : '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-ink-muted">{it.facilities.operatingHours}</dt>
                      <dd className="mt-0.5 font-semibold text-ink-primary tabular-nums">
                        {station.technicalSpecs.operatingHoursDaily != null
                          ? `${station.technicalSpecs.operatingHoursDaily} h`
                          : '—'}
                      </dd>
                    </div>
                  </dl>

                  <div className="flex items-center justify-between border-t border-border-subtle pt-2 text-[11px] text-ink-muted">
                    <span>Last inspection: {formatInfraDate(station.lastInspectionAt, locale)}</span>
                    <span className="font-mono">SCADA: NOT_CONNECTED</span>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
