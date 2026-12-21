import type { CommandCentreOverviewDto } from '../../../shared/command-centre.ts';
import type { Messages } from '../../i18n/index.ts';
import { MetricCard } from '../dashboard/MetricCard.tsx';

function formatNumber(value: number | null | undefined, maximumFractionDigits = 1): string | null {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return null;
  }
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits }).format(value);
}

export interface CommandCentreKpisProps {
  overview: CommandCentreOverviewDto | null;
  loading: boolean;
  t: Messages;
}

export function CommandCentreKpis({ overview, loading, t }: CommandCentreKpisProps) {
  const wb = overview?.waterBalance;
  const anomalies = overview?.anomalies;
  const inspections = overview?.inspections;
  const hasSnapshots = (wb?.snapshotCount ?? 0) > 0;

  return (
    <section
      aria-label={t.commandCentre.kpis.sectionLabel}
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
    >
      <MetricCard
        label={t.commandCentre.kpis.sivLabel}
        value={hasSnapshots ? formatNumber(wb?.sivMld, 2) : null}
        unit={hasSnapshots ? 'MLD' : undefined}
        basisLabel={t.commandCentre.basis.derived}
        contextLabel={
          hasSnapshots
            ? `${formatNumber(wb?.sivKl, 0) ?? '—'} kL`
            : t.commandCentre.empty.noSnapshotsShort
        }
        loading={loading}
      />

      <MetricCard
        label={t.commandCentre.kpis.nrwLabel}
        value={hasSnapshots && wb?.nrwPct != null ? formatNumber(wb.nrwPct, 1) : null}
        unit={hasSnapshots && wb?.nrwPct != null ? '%' : undefined}
        basisLabel={t.commandCentre.kpis.nrwNote}
        contextLabel={
          hasSnapshots
            ? `${formatNumber(wb?.nrwKl, 0) ?? '—'} kL`
            : t.commandCentre.empty.noSnapshotsShort
        }
        loading={loading}
      />

      <MetricCard
        label={t.commandCentre.kpis.residualLabel}
        value={hasSnapshots ? formatNumber(wb?.estimatedResidualRealLossKl, 0) : null}
        unit={hasSnapshots ? 'kL' : undefined}
        basisLabel={t.commandCentre.kpis.residualNotMeasured}
        contextLabel={
          hasSnapshots
            ? `±${formatNumber(wb?.uncertaintyMarginKl, 0) ?? '0'} kL`
            : t.commandCentre.empty.noSnapshotsShort
        }
        loading={loading}
      />

      <MetricCard
        label={t.commandCentre.kpis.openOperationsLabel}
        value={
          overview
            ? `${anomalies?.openCount ?? 0} / ${inspections?.activeCount ?? 0}`
            : null
        }
        basisLabel={t.commandCentre.kpis.openAnomaliesVsInspections}
        contextLabel={
          overview
            ? `${t.commandCentre.kpis.confirmedPrefix}: ${anomalies?.confirmedLeakCount ?? 0}`
            : undefined
        }
        loading={loading}
      />
    </section>
  );
}
