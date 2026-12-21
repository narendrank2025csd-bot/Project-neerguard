import type { GeographicDataQualityResponseDto } from '../../../shared/geographic-intelligence.ts';
import { Badge, type BadgeTone } from '../../components/ui/Badge.tsx';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/Card.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import type { Messages } from '../../i18n/index.ts';

export interface GeographicDataQualityPanelProps {
  dataQuality: GeographicDataQualityResponseDto;
  t: Messages;
}

function severityBadgeTone(severity: 'ERROR' | 'WARNING' | 'INFO'): BadgeTone {
  if (severity === 'ERROR') return 'danger';
  if (severity === 'WARNING') return 'warning';
  return 'info';
}

export function GeographicDataQualityPanel({ dataQuality, t }: GeographicDataQualityPanelProps) {
  const gt = t.geographicIntelligence;
  const s = dataQuality.summary;

  const stats = [
    { label: gt.dataQuality.totalChecked, value: s.totalChecked },
    { label: gt.dataQuality.valid, value: s.validCount },
    { label: gt.dataQuality.warnings, value: s.warningCount },
    { label: gt.dataQuality.invalid, value: s.invalidCount },
    { label: gt.dataQuality.missingDistricts, value: s.missingDistrictBoundaries },
    { label: gt.dataQuality.missingZones, value: s.missingZoneBoundaries },
    { label: gt.dataQuality.missingPostgis, value: s.missingPostgisGeomCount },
    { label: gt.dataQuality.centroidFallbacks, value: s.zoneCentroidFallbackCount },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map((stat) => (
          <Card key={stat.label} padded className="p-3.5">
            <div className="text-[11px] font-medium text-ink-muted">{stat.label}</div>
            <div className="mt-1 text-xl font-semibold tabular-nums text-civic-navy">
              {stat.value}
            </div>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader className="py-3.5">
          <CardTitle>{gt.dataQuality.title}</CardTitle>
          <p className="mt-1 text-xs text-ink-muted">{gt.dataQuality.subtitle}</p>
        </CardHeader>
        <CardContent className="p-0">
          {dataQuality.issues.length === 0 ? (
            <div className="p-6">
              <EmptyState title={gt.dataQuality.empty} description={gt.dataQuality.subtitle} />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border-subtle bg-surface-subtle text-[11px] uppercase tracking-wide text-ink-secondary">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">{gt.dataQuality.colSeverity}</th>
                    <th className="px-4 py-2.5 font-semibold">{gt.dataQuality.colEntity}</th>
                    <th className="px-4 py-2.5 font-semibold">{gt.dataQuality.colCode}</th>
                    <th className="px-4 py-2.5 font-semibold">{gt.dataQuality.colIssue}</th>
                    <th className="px-4 py-2.5 font-semibold">{gt.dataQuality.colDetail}</th>
                    <th className="px-4 py-2.5 font-semibold">{gt.dataQuality.colOrigin}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {dataQuality.issues.map((issue, idx) => (
                    <tr
                      key={`${issue.entityId}-${issue.code}-${idx}`}
                      className="hover:bg-surface-hover"
                    >
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <Badge tone={severityBadgeTone(issue.severity)}>
                          {gt.qualitySeverities[issue.severity]}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap text-ink-primary">
                        {gt.entityTypes[issue.entityType]}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap font-mono text-[11px] text-ink-primary">
                        {issue.entityCode}
                      </td>
                      <td className="px-4 py-2.5 text-ink-primary">
                        {gt.qualityCodes[issue.code]}
                      </td>
                      <td className="px-4 py-2.5 text-ink-muted">{issue.detail}</td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <Badge tone="provenance">{issue.dataOrigin}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
