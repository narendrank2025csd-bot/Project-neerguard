import { AlertCircle, ArrowRight, MapPin, X } from 'lucide-react';
import type { SupportedLocale } from '../../../shared/enums.ts';
import type {
  ExplorerCameraPreset,
  PublicExplorerDistrictSummaryDto,
  PublicExplorerMarkerDto,
} from '../../../shared/gis-explorer.ts';
import { Button } from '../../components/ui/Button.tsx';
import type { Messages } from '../../i18n/index.ts';

export interface ExplorerFeaturePanelProps {
  district: PublicExplorerDistrictSummaryDto | null;
  marker: PublicExplorerMarkerDto | null;
  preset: ExplorerCameraPreset | null;
  locale: SupportedLocale;
  t: Messages;
  onClose: () => void;
  onReportIssue?: () => void;
  onOpenDistrictProfile?: (districtCode: string) => void;
}

export function ExplorerFeaturePanel({
  district,
  marker,
  preset,
  locale,
  t,
  onClose,
  onReportIssue,
  onOpenDistrictProfile,
}: ExplorerFeaturePanelProps) {
  const et = t.portal.explorer3d;

  if (!district && !marker && !preset) {
    return (
      <div className="flex items-start gap-2.5 rounded-md border border-border-subtle bg-surface-subtle p-4 text-xs text-ink-secondary">
        <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-water-teal" aria-hidden="true" />
        <p className="leading-relaxed">{et.featurePanel.emptyHint}</p>
      </div>
    );
  }

  return (
    <div
      role="region"
      aria-label={et.featurePanel.ariaLabel}
      className="rounded-md border border-border-default bg-surface-card p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          {marker ? (
            <>
              <p className="font-mono text-[11px] text-water-teal">
                {marker.assetRef} · {marker.category}
              </p>
              <h3 className="text-sm font-semibold text-civic-navy">
                {locale === 'ta' ? marker.nameTa : marker.nameEn}
              </h3>
            </>
          ) : district ? (
            <>
              <p className="font-mono text-[11px] text-water-teal">{district.code}</p>
              <h3 className="text-sm font-semibold text-civic-navy">
                {locale === 'ta' ? district.nameTa : district.nameEn}
              </h3>
            </>
          ) : preset ? (
            <>
              <p className="text-[11px] font-medium text-water-teal">{et.featurePanel.presetTag}</p>
              <h3 className="text-sm font-semibold text-civic-navy">
                {locale === 'ta' ? preset.labelTa : preset.labelEn}
              </h3>
            </>
          ) : null}
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label={et.featurePanel.close}
          className="rounded-sm p-1 text-ink-muted hover:bg-surface-hover hover:text-civic-navy cursor-pointer"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {marker ? (
        <div className="mt-3 space-y-2 text-xs text-ink-secondary">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>
              <strong className="text-civic-navy">{et.featurePanel.districtLabel}:</strong>{' '}
              {locale === 'ta' ? marker.districtNameTa : marker.districtNameEn}
            </span>
            <span className="font-mono tabular-nums">
              {marker.lat.toFixed(4)}°N, {marker.lng.toFixed(4)}°E
            </span>
          </div>
          <div className="flex items-start gap-2 rounded-sm border border-provenance-border bg-provenance-bg px-2.5 py-2 text-[11px] text-provenance-ink">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              <strong>{marker.dataSource}</strong>:{' '}
              {marker.isSyntheticDemo
                ? et.featurePanel.demoMarkerNote
                : et.featurePanel.verifiedMarkerNote}
            </span>
          </div>
        </div>
      ) : district ? (
        <div className="mt-3 space-y-3 text-xs text-ink-secondary">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="rounded-sm border border-border-subtle bg-surface-subtle p-2.5">
              <p className="text-[11px] text-ink-muted">{et.featurePanel.urbanLocalBodies}</p>
              <p className="mt-0.5 font-mono text-sm font-semibold text-civic-navy tabular-nums">
                {district.urbanLocalBodiesCount}
              </p>
            </div>
            <div className="rounded-sm border border-border-subtle bg-surface-subtle p-2.5">
              <p className="text-[11px] text-ink-muted">{et.featurePanel.ruralLocalBodies}</p>
              <p className="mt-0.5 font-mono text-sm font-semibold text-civic-navy tabular-nums">
                {district.ruralLocalBodiesCount}
              </p>
            </div>
            <div className="col-span-2 rounded-sm border border-border-subtle bg-surface-subtle p-2.5 sm:col-span-1">
              <p className="text-[11px] text-ink-muted">{et.featurePanel.boundaryStatus}</p>
              <p className="mt-0.5 text-xs font-medium text-ink-primary">
                {et.controls.boundaryPendingShort}
              </p>
            </div>
          </div>

          <p className="text-[11px] leading-relaxed text-ink-muted">
            {et.featurePanel.districtDisclaimer}
          </p>

          <div className="flex flex-wrap items-center gap-2">
            {onOpenDistrictProfile && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => onOpenDistrictProfile(district.code)}
                trailingIcon={<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                {et.featurePanel.openProfileCta}
              </Button>
            )}
            {onReportIssue && (
              <Button
                variant="outline"
                size="sm"
                onClick={onReportIssue}
                trailingIcon={<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                {et.featurePanel.reportCta}
              </Button>
            )}
          </div>
        </div>
      ) : preset ? (
        <p className="mt-2 text-xs leading-relaxed text-ink-secondary">
          {locale === 'ta' ? preset.subtitleTa : preset.subtitleEn}
        </p>
      ) : null}
    </div>
  );
}
