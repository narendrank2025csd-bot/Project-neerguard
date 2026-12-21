import type { SupportedLocale } from '../../../shared/enums.ts';
import type { GeographicUnmappedItemDto } from '../../../shared/geographic-intelligence.ts';
import { Badge } from '../../components/ui/Badge.tsx';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/Card.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import type { Messages } from '../../i18n/index.ts';

export interface UnmappedRecordsPanelProps {
  items: readonly GeographicUnmappedItemDto[];
  locale: SupportedLocale;
  t: Messages;
}

export function UnmappedRecordsPanel({ items, locale, t }: UnmappedRecordsPanelProps) {
  const gt = t.geographicIntelligence;

  return (
    <Card>
      <CardHeader className="py-3.5">
        <CardTitle>{gt.unmapped.title}</CardTitle>
        <p className="mt-1 text-xs text-ink-muted">{gt.unmapped.subtitle}</p>
      </CardHeader>
      <CardContent className="p-0">
        {items.length === 0 ? (
          <div className="p-6">
            <EmptyState title={gt.unmapped.empty} description={gt.unmapped.subtitle} />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border-subtle bg-surface-subtle text-[11px] uppercase tracking-wide text-ink-secondary">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">{gt.unmapped.colEntity}</th>
                  <th className="px-4 py-2.5 font-semibold">{gt.unmapped.colCode}</th>
                  <th className="px-4 py-2.5 font-semibold">{gt.unmapped.colName}</th>
                  <th className="px-4 py-2.5 font-semibold">{gt.unmapped.colReason}</th>
                  <th className="px-4 py-2.5 font-semibold">{gt.unmapped.colDetail}</th>
                  <th className="px-4 py-2.5 font-semibold">{gt.unmapped.colOrigin}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {items.map((item, idx) => (
                  <tr
                    key={`${item.entityType}-${item.entityId}-${idx}`}
                    className="hover:bg-surface-hover"
                  >
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <Badge tone="neutral">{gt.entityTypes[item.entityType]}</Badge>
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap font-mono text-[11px] text-ink-primary">
                      {item.entityCode}
                    </td>
                    <td className="px-4 py-2.5 text-ink-primary">
                      {locale === 'ta' ? item.nameTa : item.nameEn}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <Badge tone="warning">{gt.qualityCodes[item.reasonCode]}</Badge>
                    </td>
                    <td className="px-4 py-2.5 text-ink-muted">{item.reasonDetail}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <Badge tone="provenance">{item.dataOrigin}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
