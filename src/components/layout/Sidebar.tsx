import * as DialogPrimitive from '@radix-ui/react-dialog';
import {
  Activity,
  Building2,
  ChevronDown,
  ChevronRight,
  Database,
  Droplets,
  FileBarChart,
  LayoutDashboard,
  Map,
  PanelLeftClose,
  PanelLeftOpen,
  ScrollText,
  Settings,
  Sparkles,
  TrendingUp,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type { NavGroupConfig } from '../../app/navigation.ts';
import type { OperationalRouteDefinition, OperationalRouteId } from '../../app/route-config.ts';
import type { Messages } from '../../i18n/index.ts';
import { cn } from '../ui/cn.ts';
import { Tooltip } from '../ui/Tooltip.tsx';

const ICON_MAP: Record<OperationalRouteDefinition['iconName'], typeof LayoutDashboard> = {
  LayoutDashboard,
  Droplets,
  Activity,
  TrendingUp,
  Map,
  Wrench,
  Sparkles,
  FileBarChart,
  Users,
  Building2,
  Settings,
  ScrollText,
  Database,
};

export interface SidebarProps {
  groups: readonly NavGroupConfig[];
  activeRoute: OperationalRouteId;
  onSelectRoute: (routeId: OperationalRouteId) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onMobileOpenChange: (open: boolean) => void;
  t: Messages;
}

function SidebarNavContent({
  groups,
  activeRoute,
  onSelectRoute,
  collapsed,
  onCloseMobile,
  t,
}: {
  groups: readonly NavGroupConfig[];
  activeRoute: OperationalRouteId;
  onSelectRoute: (routeId: OperationalRouteId) => void;
  collapsed: boolean;
  onCloseMobile?: () => void;
  t: Messages;
}) {
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});

  const isGroupExpanded = (groupId: string): boolean => expandedGroups[groupId] ?? true;

  const toggleGroup = (groupId: string) => {
    setExpandedGroups((prev) => ({
      ...prev,
      [groupId]: !(prev[groupId] ?? true),
    }));
  };

  return (
    <nav aria-label={t.sidebar.ariaLabel} className="flex-1 overflow-y-auto px-2 py-3 space-y-4">
      {groups.length === 0 ? (
        <p className="px-3 py-2 text-xs text-ink-inverse-muted">
          {t.sidebar.noModules}
        </p>
      ) : (
        groups.map((group) => {
          const expanded = collapsed || isGroupExpanded(group.id);
          const groupLabel = t.sidebar.groups[group.id];

          return (
            <div key={group.id} className="space-y-1">
              {!collapsed ? (
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  aria-expanded={expanded}
                  className="flex w-full items-center justify-between rounded-sm px-2.5 py-1.5 text-xs font-semibold text-ink-inverse-muted hover:text-ink-inverse cursor-pointer"
                >
                  <span className="truncate">{groupLabel}</span>
                  {expanded ? (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  )}
                </button>
              ) : (
                <div className="mx-2 my-2 h-px bg-civic-slate" aria-hidden="true" />
              )}

              {expanded ? (
                <ul className="space-y-0.5">
                  {group.items.map((item) => {
                    const Icon = ICON_MAP[item.iconName];
                    const isActive = item.id === activeRoute;
                    const label = t.shell.modules[item.labelKey];

                    const button = (
                      <button
                        type="button"
                        onClick={() => {
                          onSelectRoute(item.id);
                          onCloseMobile?.();
                        }}
                        aria-current={isActive ? 'page' : undefined}
                        className={cn(
                          'flex w-full items-center gap-2.5 rounded-sm px-2.5 py-2 text-left text-sm transition-colors duration-150 cursor-pointer',
                          collapsed ? 'justify-center px-0' : undefined,
                          isActive
                            ? 'bg-water-teal font-medium text-ink-inverse'
                            : 'text-ink-inverse-muted hover:bg-civic-slate hover:text-ink-inverse',
                        )}
                      >
                        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                        {!collapsed ? (
                          <span className="min-w-0 flex-1 truncate" title={label}>
                            {label}
                          </span>
                        ) : (
                          <span className="sr-only">{label}</span>
                        )}
                      </button>
                    );

                    return (
                      <li key={item.id}>
                        {collapsed ? (
                          <Tooltip content={label} side="right">
                            {button}
                          </Tooltip>
                        ) : (
                          button
                        )}
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </div>
          );
        })
      )}
    </nav>
  );
}

function SidebarBrand({ collapsed, t }: { collapsed: boolean; t: Messages }) {
  return (
    <div
      className={cn(
        'flex h-[var(--ng-topbar-height)] shrink-0 items-center border-b border-civic-slate px-4',
        collapsed ? 'justify-center px-2' : 'gap-2.5',
      )}
    >
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-sm bg-water-teal text-ink-inverse">
        <Droplets className="h-4 w-4" aria-hidden="true" />
      </div>
      {!collapsed ? (
        <span className="truncate text-sm font-semibold tracking-wide text-ink-inverse whitespace-nowrap">
          {t.brand.shortName}
        </span>
      ) : null}
    </div>
  );
}

export function Sidebar({
  groups,
  activeRoute,
  onSelectRoute,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onMobileOpenChange,
  t,
}: SidebarProps) {
  return (
    <>
      {/* Desktop collapsible sidebar */}
      <aside
        className={cn(
          'hidden lg:flex lg:flex-col lg:shrink-0 border-r border-civic-slate bg-civic-navy text-ink-inverse transition-[width] duration-150',
          collapsed
            ? 'lg:w-[var(--ng-sidebar-width-collapsed)]'
            : 'lg:w-[var(--ng-sidebar-width)]',
        )}
      >
        <SidebarBrand collapsed={collapsed} t={t} />
        <SidebarNavContent
          groups={groups}
          activeRoute={activeRoute}
          onSelectRoute={onSelectRoute}
          collapsed={collapsed}
          t={t}
        />
        <div className="border-t border-civic-slate p-2">
          <Tooltip
            content={collapsed ? t.sidebar.expand : t.sidebar.collapse}
            side="right"
            disabled={!collapsed}
          >
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label={collapsed ? t.sidebar.expand : t.sidebar.collapse}
              aria-expanded={!collapsed}
              className={cn(
                'flex w-full items-center gap-2 rounded-sm px-2.5 py-2 text-xs font-medium text-ink-inverse-muted hover:bg-civic-slate hover:text-ink-inverse cursor-pointer',
                collapsed ? 'justify-center px-0' : undefined,
              )}
            >
              {collapsed ? (
                <PanelLeftOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <>
                  <PanelLeftClose className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{t.sidebar.collapse}</span>
                </>
              )}
            </button>
          </Tooltip>
        </div>
      </aside>

      {/* Mobile drawer (Radix Dialog for focus trapping & Escape support) */}
      <DialogPrimitive.Root open={mobileOpen} onOpenChange={onMobileOpenChange}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-civic-navy-dark/50 lg:hidden" />
          <DialogPrimitive.Content
            aria-label={t.sidebar.ariaLabel}
            className="fixed inset-y-0 left-0 z-50 flex w-[var(--ng-sidebar-width)] max-w-[85vw] flex-col bg-civic-navy text-ink-inverse shadow-overlay lg:hidden"
          >
            <div className="flex h-[var(--ng-topbar-height)] items-center justify-between border-b border-civic-slate px-4">
              <DialogPrimitive.Title className="flex items-center gap-2.5 text-sm font-semibold tracking-wide text-ink-inverse">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-sm bg-water-teal text-ink-inverse">
                  <Droplets className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="truncate">{t.brand.shortName}</span>
              </DialogPrimitive.Title>
              <DialogPrimitive.Description className="sr-only">
                {t.sidebar.ariaLabel}
              </DialogPrimitive.Description>
              <DialogPrimitive.Close
                aria-label={t.sidebar.closeMenu}
                className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-ink-inverse-muted hover:bg-civic-slate hover:text-ink-inverse cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </DialogPrimitive.Close>
            </div>
            <SidebarNavContent
              groups={groups}
              activeRoute={activeRoute}
              onSelectRoute={onSelectRoute}
              collapsed={false}
              onCloseMobile={() => onMobileOpenChange(false)}
              t={t}
            />
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </>
  );
}
