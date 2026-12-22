import { useEffect, useState } from 'react';
import { ChevronRight, FileText } from 'lucide-react';
import type { ApiSuccessResponse } from '../../../shared/api.ts';
import type { SupportedLocale } from '../../../shared/enums.ts';
import type { PublicExplorerDistrictSummaryDto } from '../../../shared/gis-explorer.ts';
import type {
  TnAdminSubdivisionRecord,
  TnAdminWardRecord,
  TnLocalBodyRecord,
} from '../../../shared/tn-admin-directory.ts';
import { Button } from '../../components/ui/Button.tsx';
import type { Messages } from '../../i18n/index.ts';

export interface HierarchyBreadcrumbBarProps {
  districts: readonly PublicExplorerDistrictSummaryDto[];
  selectedDistrict: PublicExplorerDistrictSummaryDto | null;
  onSelectDistrict: (district: PublicExplorerDistrictSummaryDto | null) => void;
  onOpenDistrictProfile?: (districtCode: string) => void;
  locale: SupportedLocale;
  t: Messages;
}

export function HierarchyBreadcrumbBar({
  districts,
  selectedDistrict,
  onSelectDistrict,
  onOpenDistrictProfile,
  locale,
  t,
}: HierarchyBreadcrumbBarProps) {
  const et = t.portal.explorer3d.hierarchy;
  const [taluks, setTaluks] = useState<TnAdminSubdivisionRecord[]>([]);
  const [localBodies, setLocalBodies] = useState<TnLocalBodyRecord[]>([]);
  const [wards, setWards] = useState<TnAdminWardRecord[]>([]);
  const [selectedTalukId, setSelectedTalukId] = useState('');
  const [selectedLocalBodyId, setSelectedLocalBodyId] = useState('');
  const [selectedWardId, setSelectedWardId] = useState('');

  useEffect(() => {
    setSelectedTalukId('');
    setSelectedLocalBodyId('');
    setSelectedWardId('');
    setWards([]);

    if (!selectedDistrict) {
      setTaluks([]);
      setLocalBodies([]);
      return;
    }

    let cancelled = false;
    const code = encodeURIComponent(selectedDistrict.code);
    void Promise.all([
      fetch(`/api/v1/public/locations/districts/${code}/taluks`, {
        headers: { Accept: 'application/json' },
      })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch(`/api/v1/public/locations/districts/${code}/local-bodies`, {
        headers: { Accept: 'application/json' },
      })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]).then(([taluksRes, lbRes]) => {
      if (cancelled) return;
      setTaluks((taluksRes as ApiSuccessResponse<TnAdminSubdivisionRecord[]> | null)?.data ?? []);
      setLocalBodies((lbRes as ApiSuccessResponse<TnLocalBodyRecord[]> | null)?.data ?? []);
    });

    return () => {
      cancelled = true;
    };
  }, [selectedDistrict?.code]);

  useEffect(() => {
    setSelectedWardId('');
    if (!selectedLocalBodyId) {
      setWards([]);
      return;
    }
    let cancelled = false;
    void fetch(`/api/v1/public/locations/local-bodies/${encodeURIComponent(selectedLocalBodyId)}/wards`, {
      headers: { Accept: 'application/json' },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((res) => {
        if (!cancelled) {
          setWards((res as ApiSuccessResponse<TnAdminWardRecord[]> | null)?.data ?? []);
        }
      })
      .catch(() => {
        if (!cancelled) setWards([]);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedLocalBodyId]);

  const selectCls =
    'rounded-sm border border-border-default bg-surface-card px-2 py-1 text-xs text-civic-navy focus:border-water-teal focus:outline-none max-w-[180px] truncate';

  return (
    <nav
      aria-label={et.ariaLabel}
      className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border-default bg-surface-card px-3.5 py-2.5"
    >
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <button
          type="button"
          onClick={() => onSelectDistrict(null)}
          className="font-semibold text-civic-navy hover:text-water-teal cursor-pointer whitespace-nowrap"
        >
          {et.stateLabel}
        </button>

        <ChevronRight className="h-3.5 w-3.5 text-ink-muted shrink-0" aria-hidden="true" />
        <select
          aria-label={et.districtPlaceholder}
          value={selectedDistrict?.code ?? ''}
          onChange={(e) => {
            const found = districts.find((d) => d.code === e.target.value) ?? null;
            onSelectDistrict(found);
          }}
          className={selectCls}
        >
          <option value="">{et.districtPlaceholder}</option>
          {districts.map((d) => (
            <option key={d.code} value={d.code}>
              {locale === 'ta' ? d.nameTa : d.nameEn}
            </option>
          ))}
        </select>

        {selectedDistrict && (
          <>
            <ChevronRight className="h-3.5 w-3.5 text-ink-muted shrink-0" aria-hidden="true" />
            {taluks.length > 0 ? (
              <select
                aria-label={et.talukLabel}
                value={selectedTalukId}
                onChange={(e) => setSelectedTalukId(e.target.value)}
                className={selectCls}
              >
                <option value="">{et.talukLabel}</option>
                {taluks.map((tk) => (
                  <option key={tk.id} value={tk.id}>
                    {locale === 'ta' && tk.nameTa ? tk.nameTa : tk.nameEn}
                  </option>
                ))}
              </select>
            ) : (
              <span className="rounded-sm border border-dashed border-border-default bg-surface-subtle px-2 py-0.5 text-[11px] text-ink-muted whitespace-nowrap">
                {et.talukPending}
              </span>
            )}

            <ChevronRight className="h-3.5 w-3.5 text-ink-muted shrink-0" aria-hidden="true" />
            {localBodies.length > 0 ? (
              <select
                aria-label={et.localBodyLabel}
                value={selectedLocalBodyId}
                onChange={(e) => setSelectedLocalBodyId(e.target.value)}
                className={selectCls}
              >
                <option value="">{et.localBodyLabel}</option>
                {localBodies.map((lb) => (
                  <option key={lb.id} value={lb.id}>
                    {locale === 'ta' ? lb.nameTa : lb.nameEn}
                  </option>
                ))}
              </select>
            ) : (
              <span className="rounded-sm border border-dashed border-border-default bg-surface-subtle px-2 py-0.5 text-[11px] text-ink-muted whitespace-nowrap">
                {et.localBodyPending}
              </span>
            )}

            {selectedLocalBodyId && (
              <>
                <ChevronRight className="h-3.5 w-3.5 text-ink-muted shrink-0" aria-hidden="true" />
                {wards.length > 0 ? (
                  <select
                    aria-label={et.wardLabel}
                    value={selectedWardId}
                    onChange={(e) => setSelectedWardId(e.target.value)}
                    className={selectCls}
                  >
                    <option value="">{et.wardLabel}</option>
                    {wards.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.nameEn}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="rounded-sm border border-dashed border-border-default bg-surface-subtle px-2 py-0.5 text-[11px] text-ink-muted whitespace-nowrap">
                    {et.wardPending}
                  </span>
                )}
              </>
            )}

            <ChevronRight className="h-3.5 w-3.5 text-ink-muted shrink-0" aria-hidden="true" />
            <span className="rounded-sm border border-dashed border-border-default bg-surface-subtle px-2 py-0.5 text-[11px] text-ink-muted whitespace-nowrap">
              {et.localityPending}
            </span>
          </>
        )}
      </div>

      {selectedDistrict && onOpenDistrictProfile && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => onOpenDistrictProfile(selectedDistrict.code)}
          leadingIcon={<FileText className="h-3.5 w-3.5" aria-hidden="true" />}
        >
          {et.openDistrictProfile}
        </Button>
      )}
    </nav>
  );
}
