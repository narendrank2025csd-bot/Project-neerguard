import type { DistrictComparisonRowDto } from '../../../shared/command-centre.ts';
import type { SupportedLocale } from '../../../shared/enums.ts';
import type { Messages } from '../../i18n/index.ts';
import { DataTable, type DataTableColumn } from '../dashboard/DataTable.tsx';
import { StatusBadge } from '../dashboard/StatusBadge.tsx';

function formatNum(value: number | null, digits = 1): string {
  if (value === null || !Number.isFinite(value)) {
    return '—';
  }
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: digits }).format(value);
}

export interface DistrictComparisonTableProps {
  rows: readonly DistrictComparisonRowDto[];
  loading: boolean;
  locale: SupportedLocale;
  t: Messages;
}

export function DistrictComparisonTable({
  rows,
  loading,
  locale,
  t,
}: DistrictComparisonTableProps) {
  const columns: readonly DataTableColumn<DistrictComparisonRowDto>[] = [
    {
      key: 'district',
      header: t.commandCentre.table.district,
      sortable: true,
      sortValue: (row) => (locale === 'ta' ? row.nameTa : row.nameEn),
      render: (row) => (
        <div className="min-w-0">
          <p className="font-medium text-ink-primary">
            {locale === 'ta' ? row.nameTa : row.nameEn}
          </p>
          <p className="font-mono text-xs text-ink-muted">{row.code}</p>
        </div>
      ),
    },
    {
      key: 'sivKl',
      header: t.commandCentre.table.sivKl,
      align: 'right',
      sortable: true,
      sortValue: (row) => (row.snapshotCount > 0 ? row.sivKl : Number.NEGATIVE_INFINITY),
      render: (row) => (
        <span className="font-mono text-xs">
          {row.snapshotCount > 0 ? formatNum(row.sivKl, 0) : '—'}
        </span>
      ),
    },
    {
      key: 'nrwPct',
      header: t.commandCentre.table.nrwPct,
      align: 'right',
      sortable: true,
      sortValue: (row) => row.nrwPct ?? Number.NEGATIVE_INFINITY,
      render: (row) => (
        <span className="font-mono text-xs">
          {row.nrwPct !== null ? `${formatNum(row.nrwPct, 1)}%` : '—'}
        </span>
      ),
    },
    {
      key: 'ufwPct',
      header: t.commandCentre.table.ufwPct,
      align: 'right',
      sortable: true,
      sortValue: (row) => row.ufwPct ?? Number.NEGATIVE_INFINITY,
      render: (row) => (
        <span className="font-mono text-xs">
          {row.ufwPct !== null ? `${formatNum(row.ufwPct, 1)}%` : '—'}
        </span>
      ),
    },
    {
      key: 'residualKl',
      header: t.commandCentre.table.residualKl,
      align: 'right',
      sortable: true,
      sortValue: (row) =>
        row.snapshotCount > 0 ? row.estimatedResidualRealLossKl : Number.NEGATIVE_INFINITY,
      render: (row) => (
        <span className="font-mono text-xs">
          {row.snapshotCount > 0 ? formatNum(row.estimatedResidualRealLossKl, 0) : '—'}
        </span>
      ),
    },
    {
      key: 'completeness',
      header: t.commandCentre.table.completeness,
      align: 'right',
      sortable: true,
      sortValue: (row) => row.dataCompletenessPct,
      render: (row) => (
        <span className="font-mono text-xs">
          {row.snapshotCount > 0 ? `${formatNum(row.dataCompletenessPct, 0)}%` : '—'}
        </span>
      ),
    },
    {
      key: 'confidence',
      header: t.commandCentre.table.confidence,
      align: 'center',
      sortable: true,
      sortValue: (row) => row.confidenceScore,
      render: (row) => {
        const status =
          row.confidenceBand === 'HIGH'
            ? 'COMPLETED'
            : row.confidenceBand === 'MEDIUM'
              ? 'IN_PROGRESS'
              : row.confidenceBand === 'LOW'
                ? 'HIGH'
                : 'PLANNED';
        return (
          <StatusBadge
            status={status}
            label={t.commandCentre.confidence[row.confidenceBand]}
          />
        );
      },
    },
    {
      key: 'anomalies',
      header: t.commandCentre.table.openAnomalies,
      align: 'right',
      sortable: true,
      sortValue: (row) => row.openAnomaliesCount,
      render: (row) => (
        <span className="font-mono text-xs">{row.openAnomaliesCount}</span>
      ),
    },
    {
      key: 'inspections',
      header: t.commandCentre.table.activeInspections,
      align: 'right',
      sortable: true,
      sortValue: (row) => row.activeInspectionsCount,
      render: (row) => (
        <span className="font-mono text-xs">{row.activeInspectionsCount}</span>
      ),
    },
  ];

  return (
    <DataTable
      caption={t.commandCentre.table.caption}
      columns={columns}
      rows={rows}
      rowKey={(row) => row.districtId}
      loading={loading}
      emptyTitle={t.commandCentre.empty.tableTitle}
      emptyDescription={t.commandCentre.empty.tableBody}
    />
  );
}
