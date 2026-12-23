import { useMemo, useState } from 'react';
import type { SupportedLocale } from '../../../shared/enums.ts';
import type { DistrictWaterResourceSummaryDto } from '../../../shared/water-resources.ts';
import { Badge } from '../../components/ui/Badge.tsx';
import { Card } from '../../components/ui/Card.tsx';
import { Input } from '../../components/ui/Input.tsx';
import type { Messages } from '../../i18n/index.ts';

export interface DistrictDirectoryPanelProps {
  districts: readonly DistrictWaterResourceSummaryDto[];
  locale: SupportedLocale;
  t: Messages;
  onSelectDistrict: (districtCode: string) => void;
}

export function DistrictDirectoryPanel({
  districts,
  locale,
  t,
  onSelectDistrict,
}: DistrictDirectoryPanelProps) {
  const it = t.infrastructureIntelligence;
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return districts;
    return districts.filter((d) =>
      `${d.districtCode} ${d.districtNameEn} ${d.districtNameTa}`.toLowerCase().includes(q),
    );
  }, [districts, search]);

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-sm font-semibold text-civic-navy">
          {it.waterWorkflow.districtsTitle} ({districts.length})
        </h2>
        <div className="w-full sm:w-72">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={it.waterWorkflow.districtsSearch}
            aria-label={it.waterWorkflow.districtsSearch}
          />
        </div>
      </div>

      <Card className="overflow-x-auto">
        <table className="w-full min-w-[920px] border-collapse text-left text-xs">
          <thead className="border-b border-border-default bg-surface-subtle text-ink-muted">
            <tr>
              <th className="px-3 py-2.5 font-medium">Code</th>
              <th className="px-3 py-2.5 font-medium">District</th>
              <th className="px-3 py-2.5 font-medium text-right">Reservoirs</th>
              <th className="px-3 py-2.5 font-medium text-right">Lakes</th>
              <th className="px-3 py-2.5 font-medium text-right">Tanks</th>
              <th className="px-3 py-2.5 font-medium text-right">Rivers</th>
              <th className="px-3 py-2.5 font-medium text-right">GW</th>
              <th className="px-3 py-2.5 font-medium text-right">Total</th>
              <th className="px-3 py-2.5 font-medium text-right">Verified</th>
              <th className="px-3 py-2.5 font-medium text-right">Published</th>
              <th className="px-3 py-2.5 font-medium text-right">Obs.</th>
              <th className="px-3 py-2.5 font-medium">Completeness</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-subtle">
            {filtered.map((d) => (
              <tr
                key={d.districtCode}
                onClick={() => onSelectDistrict(d.districtCode)}
                className="cursor-pointer transition-colors hover:bg-surface-subtle"
              >
                <td className="px-3 py-2 font-mono font-semibold text-civic-navy whitespace-nowrap">
                  {d.districtCode}
                </td>
                <td className="px-3 py-2 text-ink-primary whitespace-nowrap">
                  <div className="flex items-center gap-2">
                    <span>{locale === 'ta' ? d.districtNameTa : d.districtNameEn}</span>
                    {d.hasSyntheticData ? <Badge tone="provenance">Demo</Badge> : null}
                  </div>
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-ink-secondary">
                  {d.byCategory.RESERVOIR}
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-ink-secondary">
                  {d.byCategory.LAKE}
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-ink-secondary">
                  {d.byCategory.TANK_POND}
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-ink-secondary">
                  {d.byCategory.RIVER_STATION}
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-ink-secondary">
                  {d.byCategory.GROUNDWATER_STATION}
                </td>
                <td className="px-3 py-2 text-right font-semibold tabular-nums text-civic-navy">
                  {d.totalResources}
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-status-success-fg">
                  {d.verifiedResources}
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-water-teal">
                  {d.publishedResources}
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-ink-secondary">
                  {d.observationCount}
                </td>
                <td className="px-3 py-2 whitespace-nowrap">
                  {d.totalResources === 0 ? (
                    <span className="text-ink-muted">No records</span>
                  ) : d.incompleteResources > 0 ? (
                    <Badge tone="warning">
                      {d.incompleteResources} {it.waterWorkflow.incompleteBadge}
                    </Badge>
                  ) : (
                    <Badge tone="success">Complete</Badge>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
