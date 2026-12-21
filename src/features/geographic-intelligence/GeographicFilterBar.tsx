import { RotateCcw } from 'lucide-react';
import {
  ANOMALY_STATUSES,
  DATA_ORIGINS,
  SEVERITY_LEVELS,
  type AnomalyStatus,
  type DataOrigin,
  type SeverityLevel,
  type SupportedLocale,
} from '../../../shared/enums.ts';
import {
  GIS_ASSET_TYPES,
  GIS_METER_STATUSES,
  GIS_PIPE_MATERIALS,
  type GeographicDistrictFeatureDto,
  type GeographicZoneFeatureDto,
  type GisAssetType,
  type GisPipeMaterial,
} from '../../../shared/geographic-intelligence.ts';
import type { MeterOperationalStatus } from '../../../shared/leakage-prioritisation.ts';
import { Button } from '../../components/ui/Button.tsx';
import type { Messages } from '../../i18n/index.ts';
import type { GeographicFilterState } from './useGeographicIntelligence.ts';

export interface GeographicFilterBarProps {
  filters: GeographicFilterState;
  districts: readonly GeographicDistrictFeatureDto[];
  zones: readonly GeographicZoneFeatureDto[];
  locale: SupportedLocale;
  bboxActive: boolean;
  canReadLeakage: boolean;
  canReadWaterBalance: boolean;
  t: Messages;
  onChange: (patch: Partial<GeographicFilterState>) => void;
  onReset: () => void;
  onClearBbox: () => void;
}

export function GeographicFilterBar({
  filters,
  districts,
  zones,
  locale,
  bboxActive,
  canReadLeakage,
  canReadWaterBalance,
  t,
  onChange,
  onReset,
  onClearBbox,
}: GeographicFilterBarProps) {
  const gt = t.geographicIntelligence;

  const filteredZones = filters.districtId
    ? zones.filter((z) => z.districtId === filters.districtId)
    : zones;

  return (
    <div className="rounded-md border border-border-subtle bg-surface-card p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-secondary">
          {gt.filters.title}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {bboxActive ? (
            <Button size="sm" variant="ghost" onClick={onClearBbox}>
              {gt.banners.bboxActive} ×
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="outline"
            leadingIcon={<RotateCcw className="h-3 w-3" />}
            onClick={onReset}
          >
            {gt.actions.resetFilters}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
        <label className="block text-[11px] text-ink-secondary">
          <span className="block mb-1">{gt.filters.district}</span>
          <select
            value={filters.districtId}
            onChange={(e) => onChange({ districtId: e.target.value, zoneId: '' })}
            className="w-full rounded-sm border border-border-default bg-surface-card px-2 py-1.5 text-xs text-ink-primary focus:border-civic-navy focus:outline-none"
          >
            <option value="">{gt.filters.allDistricts}</option>
            {districts.map((d) => (
              <option key={d.id} value={d.id}>
                {locale === 'ta' ? d.nameTa : d.nameEn} ({d.code})
              </option>
            ))}
          </select>
        </label>

        <label className="block text-[11px] text-ink-secondary">
          <span className="block mb-1">{gt.filters.zone}</span>
          <select
            value={filters.zoneId}
            onChange={(e) => onChange({ zoneId: e.target.value })}
            className="w-full rounded-sm border border-border-default bg-surface-card px-2 py-1.5 text-xs text-ink-primary focus:border-civic-navy focus:outline-none"
          >
            <option value="">{gt.filters.allZones}</option>
            {filteredZones.map((z) => (
              <option key={z.id} value={z.id}>
                {locale === 'ta' ? z.nameTa : z.nameEn} ({z.code})
              </option>
            ))}
          </select>
        </label>

        <label className="block text-[11px] text-ink-secondary">
          <span className="block mb-1">{gt.filters.dataOrigin}</span>
          <select
            value={filters.dataOrigin}
            onChange={(e) => onChange({ dataOrigin: e.target.value as DataOrigin | '' })}
            className="w-full rounded-sm border border-border-default bg-surface-card px-2 py-1.5 text-xs text-ink-primary focus:border-civic-navy focus:outline-none"
          >
            <option value="">{gt.filters.allOrigins}</option>
            {DATA_ORIGINS.map((origin) => (
              <option key={origin} value={origin}>
                {origin}
              </option>
            ))}
          </select>
        </label>

        <label className="block text-[11px] text-ink-secondary">
          <span className="block mb-1">{gt.filters.pipeMaterial}</span>
          <select
            value={filters.pipeMaterial}
            onChange={(e) => onChange({ pipeMaterial: e.target.value as GisPipeMaterial | '' })}
            className="w-full rounded-sm border border-border-default bg-surface-card px-2 py-1.5 text-xs text-ink-primary focus:border-civic-navy focus:outline-none"
          >
            <option value="">{gt.filters.allMaterials}</option>
            {GIS_PIPE_MATERIALS.map((mat) => (
              <option key={mat} value={mat}>
                {gt.pipeMaterials[mat]}
              </option>
            ))}
          </select>
        </label>

        <label className="block text-[11px] text-ink-secondary">
          <span className="block mb-1">{gt.filters.assetType}</span>
          <select
            value={filters.assetType}
            onChange={(e) => onChange({ assetType: e.target.value as GisAssetType | '' })}
            className="w-full rounded-sm border border-border-default bg-surface-card px-2 py-1.5 text-xs text-ink-primary focus:border-civic-navy focus:outline-none"
          >
            <option value="">{gt.filters.allAssetTypes}</option>
            {GIS_ASSET_TYPES.map((type) => (
              <option key={type} value={type}>
                {gt.assetTypes[type]}
              </option>
            ))}
          </select>
        </label>

        <label className="block text-[11px] text-ink-secondary">
          <span className="block mb-1">{gt.filters.meterStatus}</span>
          <select
            value={filters.meterStatus}
            onChange={(e) =>
              onChange({ meterStatus: e.target.value as MeterOperationalStatus | '' })
            }
            className="w-full rounded-sm border border-border-default bg-surface-card px-2 py-1.5 text-xs text-ink-primary focus:border-civic-navy focus:outline-none"
          >
            <option value="">{gt.filters.allMeterStatuses}</option>
            {GIS_METER_STATUSES.map((st) => (
              <option key={st} value={st}>
                {gt.meterStatuses[st]}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6 items-end">
        {canReadLeakage ? (
          <>
            <label className="block text-[11px] text-ink-secondary">
              <span className="block mb-1">{gt.filters.priorityBand}</span>
              <select
                value={filters.priorityBand}
                onChange={(e) => onChange({ priorityBand: e.target.value as SeverityLevel | '' })}
                className="w-full rounded-sm border border-border-default bg-surface-card px-2 py-1.5 text-xs text-ink-primary focus:border-civic-navy focus:outline-none"
              >
                <option value="">{gt.filters.allPriorities}</option>
                {SEVERITY_LEVELS.map((sev) => (
                  <option key={sev} value={sev}>
                    {gt.severityBands[sev]}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-[11px] text-ink-secondary">
              <span className="block mb-1">{gt.filters.hotspotStatus}</span>
              <select
                value={filters.hotspotStatus}
                onChange={(e) => onChange({ hotspotStatus: e.target.value as AnomalyStatus | '' })}
                className="w-full rounded-sm border border-border-default bg-surface-card px-2 py-1.5 text-xs text-ink-primary focus:border-civic-navy focus:outline-none"
              >
                <option value="">{gt.filters.allStatuses}</option>
                {ANOMALY_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {gt.anomalyStatuses[st]}
                  </option>
                ))}
              </select>
            </label>
          </>
        ) : null}

        {canReadWaterBalance ? (
          <>
            <label className="block text-[11px] text-ink-secondary">
              <span className="block mb-1">{gt.filters.startDate}</span>
              <input
                type="date"
                value={filters.startDate}
                onChange={(e) => onChange({ startDate: e.target.value })}
                className="w-full rounded-sm border border-border-default bg-surface-card px-2 py-1.5 text-xs text-ink-primary focus:border-civic-navy focus:outline-none"
              />
            </label>

            <label className="block text-[11px] text-ink-secondary">
              <span className="block mb-1">{gt.filters.endDate}</span>
              <input
                type="date"
                value={filters.endDate}
                onChange={(e) => onChange({ endDate: e.target.value })}
                className="w-full rounded-sm border border-border-default bg-surface-card px-2 py-1.5 text-xs text-ink-primary focus:border-civic-navy focus:outline-none"
              />
            </label>
          </>
        ) : null}

        {canReadLeakage ? (
          <div className="flex flex-wrap items-center gap-3 pb-1 sm:col-span-2">
            <label className="inline-flex items-center gap-1.5 text-xs text-ink-primary cursor-pointer">
              <input
                type="checkbox"
                checked={filters.confirmedOnly}
                onChange={(e) => onChange({ confirmedOnly: e.target.checked })}
                className="h-3.5 w-3.5 rounded-sm border-border-default accent-civic-navy"
              />
              <span>{gt.filters.confirmedOnly}</span>
            </label>
            <label className="inline-flex items-center gap-1.5 text-xs text-ink-primary cursor-pointer">
              <input
                type="checkbox"
                checked={filters.hasConflictOnly}
                onChange={(e) => onChange({ hasConflictOnly: e.target.checked })}
                className="h-3.5 w-3.5 rounded-sm border-border-default accent-civic-navy"
              />
              <span>{gt.filters.conflictsOnly}</span>
            </label>
          </div>
        ) : null}
      </div>
    </div>
  );
}
