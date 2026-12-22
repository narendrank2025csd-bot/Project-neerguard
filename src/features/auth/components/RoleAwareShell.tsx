import { useState } from 'react';
import type { AuthenticatedUserDto } from '../../../../shared/auth.ts';
import type { SupportedLocale } from '../../../../shared/enums.ts';
import { AppLayout } from '../../../app/AppLayout.tsx';
import { getDefaultRouteForRole } from '../../../app/navigation.ts';
import { findRouteDefinition, type OperationalRouteId } from '../../../app/route-config.ts';
import { EmptyState } from '../../../components/ui/EmptyState.tsx';
import { hasPermission, PERMISSIONS } from '../../../../shared/permissions.ts';
import { CommandCentreView } from '../../command-centre/CommandCentreView.tsx';
import { ComplaintOperationsView } from '../../complaint-ops/ComplaintOperationsView.tsx';
import { ModulePlaceholderView } from '../../dashboard/ModulePlaceholderView.tsx';
import { DataImportsView } from '../../data-imports/DataImportsView.tsx';
import { GeographicIntelligenceView } from '../../geographic-intelligence/GeographicIntelligenceView.tsx';
import { InfrastructureIntelligenceView } from '../../infrastructure-intelligence/InfrastructureIntelligenceView.tsx';
import { LeakageIntelligenceView } from '../../leakage-intelligence/LeakageIntelligenceView.tsx';
import { WaterIntelligenceView } from '../../water-intelligence/WaterIntelligenceView.tsx';
import type { Messages } from '../../../i18n/index.ts';

export interface RoleAwareShellProps {
  t: Messages;
  profile: AuthenticatedUserDto;
  locale: SupportedLocale;
  onLocaleChange: (locale: SupportedLocale) => void;
  onLogout: () => void | Promise<void>;
}

/**
 * Authenticated, approved-user operational shell delegating layout and navigation
 * to Stage 5 AppLayout while consuming Stage 4 profile & role strictly from AuthProvider.
 */
export function RoleAwareShell({
  t,
  profile,
  locale,
  onLocaleChange,
  onLogout,
}: RoleAwareShellProps) {
  const defaultRoute = getDefaultRouteForRole(profile.role);
  const [activeRoute, setActiveRoute] = useState<OperationalRouteId | null>(defaultRoute);

  const selectedRoute = activeRoute ? findRouteDefinition(activeRoute) : undefined;
  const canReadCommandCentre = hasPermission(profile.role, PERMISSIONS.COMMAND_CENTRE_READ);
  const canReadWaterIntelligence = hasPermission(profile.role, PERMISSIONS.WATER_BALANCE_READ);
  const canReadLeakageIntelligence = hasPermission(profile.role, PERMISSIONS.LEAKAGE_READ);
  const canReadGeographic = hasPermission(profile.role, PERMISSIONS.GIS_READ);
  const canReadInspections = hasPermission(profile.role, PERMISSIONS.INSPECTIONS_READ);

  if (!activeRoute || !selectedRoute) {
    return (
      <main id="main-content" className="mx-auto flex min-h-screen max-w-xl items-center px-6 py-16">
        <EmptyState
          title={t.sidebar.noModules}
          description={t.auth.accessDeniedBody}
        />
      </main>
    );
  }

  return (
    <AppLayout
      profile={profile}
      locale={locale}
      onLocaleChange={onLocaleChange}
      activeRoute={activeRoute}
      onSelectRoute={setActiveRoute}
      onLogout={onLogout}
      t={t}
    >
      {selectedRoute.id === 'command_centre' && canReadCommandCentre ? (
        <CommandCentreView profile={profile} locale={locale} t={t} onNavigate={setActiveRoute} />
      ) : selectedRoute.id === 'water_intelligence' && canReadWaterIntelligence ? (
        <WaterIntelligenceView profile={profile} locale={locale} t={t} />
      ) : selectedRoute.id === 'leakage_intelligence' && canReadLeakageIntelligence ? (
        <LeakageIntelligenceView profile={profile} locale={locale} t={t} />
      ) : selectedRoute.id === 'geographic_intelligence' && canReadGeographic ? (
        <GeographicIntelligenceView
          profile={profile}
          locale={locale}
          t={t}
          onNavigate={setActiveRoute}
        />
      ) : selectedRoute.id === 'infrastructure_intelligence' && canReadGeographic ? (
        <InfrastructureIntelligenceView
          profile={profile}
          locale={locale}
          t={t}
          onNavigate={setActiveRoute}
        />
      ) : selectedRoute.id === 'data_imports' && canReadGeographic ? (
        <DataImportsView profile={profile} locale={locale} t={t} />
      ) : selectedRoute.id === 'maintenance' && canReadInspections ? (
        <ComplaintOperationsView profile={profile} locale={locale} t={t} />
      ) : (
        <ModulePlaceholderView route={selectedRoute} profile={profile} t={t} />
      )}
    </AppLayout>
  );
}
