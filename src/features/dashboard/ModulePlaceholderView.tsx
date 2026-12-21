import { ShieldCheck } from 'lucide-react';
import type { AuthenticatedUserDto } from '../../../shared/auth.ts';
import type { OperationalRouteDefinition } from '../../app/route-config.ts';
import { PageHeader } from '../../components/layout/PageHeader.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import type { Messages } from '../../i18n/index.ts';
import { ChartContainer } from './ChartContainer.tsx';
import { MetricCard } from './MetricCard.tsx';
import { SectionHeader } from './SectionHeader.tsx';

export interface ModulePlaceholderViewProps {
  route: OperationalRouteDefinition;
  profile: AuthenticatedUserDto;
  t: Messages;
}

/**
 * Honest Stage 5 workspace placeholder for upcoming Stage 6–14 operational modules.
 * Displays zero fabricated operational figures.
 */
export function ModulePlaceholderView({
  route,
  profile,
  t,
}: ModulePlaceholderViewProps) {
  const title = t.shell.modules[route.labelKey];
  const description = t.shell.moduleDescriptions[route.descriptionKey];
  const roleLabel = profile.role ? t.roles[profile.role] : t.roles.UNASSIGNED;
  const scopeLabel = profile.scope.hasStatewideRead
    ? t.shell.statewide
    : `${t.shell.scopedCounts}: ${profile.scope.districtIds.length} / ${profile.scope.zoneIds.length}`;
  const stageLabel = `${t.shell.stagePrefix} ${String(route.targetStage).padStart(2, '0')}`;

  return (
    <div className="space-y-6">
      <PageHeader
        title={title}
        subtitle={description}
        metadata={[
          `${t.shell.modulePrefix} ${route.moduleNumber}`,
          stageLabel,
          roleLabel,
          scopeLabel,
        ]}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label={t.dashboard.placeholders.slotOne}
          basisLabel={t.dashboard.awaitingIntegration}
          emptyLabel="—"
        />
        <MetricCard
          label={t.dashboard.placeholders.slotTwo}
          basisLabel={t.dashboard.awaitingIntegration}
          emptyLabel="—"
        />
        <MetricCard
          label={t.dashboard.placeholders.slotThree}
          basisLabel={t.dashboard.awaitingIntegration}
          emptyLabel="—"
        />
        <MetricCard
          label={t.dashboard.placeholders.slotFour}
          basisLabel={t.dashboard.awaitingIntegration}
          emptyLabel="—"
        />
      </div>

      <section className="space-y-3">
        <SectionHeader
          title={t.shell.workspaceFoundation}
          description={t.shell.upcomingDescription}
        />
        <ChartContainer
          title={title}
          subtitle={stageLabel}
          originLabel={t.dashboard.noOperationalData}
          emptyTitle={t.shell.emptyModuleTitle}
          emptyDescription={t.shell.emptyModuleBody}
        />
      </section>

      <EmptyState
        icon={<ShieldCheck className="h-5 w-5" aria-hidden="true" />}
        title={t.shell.accessVerifiedTitle}
        description={t.shell.accessVerifiedBody}
      />
    </div>
  );
}
