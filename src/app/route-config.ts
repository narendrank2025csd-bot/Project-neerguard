import { PERMISSIONS, type Permission } from '../../shared/permissions.ts';
import type { Messages } from '../i18n/index.ts';

export type OperationalRouteId =
  | 'command_centre'
  | 'water_intelligence'
  | 'leakage_intelligence'
  | 'predictive_analytics'
  | 'geographic_intelligence'
  | 'infrastructure_intelligence'
  | 'data_imports'
  | 'maintenance'
  | 'ai_assistant'
  | 'reports'
  | 'admin_users'
  | 'admin_departments'
  | 'admin_settings'
  | 'admin_audit';

export type PublicRouteId = 'overview' | 'design_system' | 'login' | 'register';

export type ModuleLabelKey = keyof Messages['shell']['modules'];

export type NavGroupId = 'oversight' | 'analytics' | 'operations' | 'reporting' | 'administration';

export interface OperationalRouteDefinition {
  id: OperationalRouteId;
  moduleNumber: string;
  path: string;
  group: NavGroupId;
  labelKey: ModuleLabelKey;
  descriptionKey: keyof Messages['shell']['moduleDescriptions'];
  requiredPermission: Permission;
  targetStage: number;
  iconName:
    | 'LayoutDashboard'
    | 'Droplets'
    | 'Activity'
    | 'TrendingUp'
    | 'Map'
    | 'Wrench'
    | 'Sparkles'
    | 'FileBarChart'
    | 'Users'
    | 'Building2'
    | 'Settings'
    | 'ScrollText'
    | 'Database';
}

/**
 * Authoritative route configuration for all 8 operational modules
 * and strictly separated System Administration routes.
 * Permission checks consume shared/permissions.ts directly.
 */
export const OPERATIONAL_ROUTES: readonly OperationalRouteDefinition[] = [
  {
    id: 'command_centre',
    moduleNumber: '01',
    path: '/command-centre',
    group: 'oversight',
    labelKey: 'command_centre',
    descriptionKey: 'command_centre',
    requiredPermission: PERMISSIONS.COMMAND_CENTRE_READ,
    targetStage: 6,
    iconName: 'LayoutDashboard',
  },
  {
    id: 'water_intelligence',
    moduleNumber: '02',
    path: '/water-intelligence',
    group: 'analytics',
    labelKey: 'water_intelligence',
    descriptionKey: 'water_intelligence',
    requiredPermission: PERMISSIONS.WATER_BALANCE_READ,
    targetStage: 7,
    iconName: 'Droplets',
  },
  {
    id: 'leakage_intelligence',
    moduleNumber: '03',
    path: '/leakage-intelligence',
    group: 'analytics',
    labelKey: 'leakage_intelligence',
    descriptionKey: 'leakage_intelligence',
    requiredPermission: PERMISSIONS.LEAKAGE_READ,
    targetStage: 8,
    iconName: 'Activity',
  },
  {
    id: 'predictive_analytics',
    moduleNumber: '04',
    path: '/predictive-analytics',
    group: 'analytics',
    labelKey: 'predictive_analytics',
    descriptionKey: 'predictive_analytics',
    requiredPermission: PERMISSIONS.PREDICTIVE_READ,
    targetStage: 11,
    iconName: 'TrendingUp',
  },
  {
    id: 'geographic_intelligence',
    moduleNumber: '05',
    path: '/geographic-intelligence',
    group: 'operations',
    labelKey: 'geographic_intelligence',
    descriptionKey: 'geographic_intelligence',
    requiredPermission: PERMISSIONS.GIS_READ,
    targetStage: 9,
    iconName: 'Map',
  },
  {
    id: 'infrastructure_intelligence',
    moduleNumber: '13',
    path: '/infrastructure-intelligence',
    group: 'operations',
    labelKey: 'infrastructure_intelligence',
    descriptionKey: 'infrastructure_intelligence',
    requiredPermission: PERMISSIONS.GIS_READ,
    targetStage: 13,
    iconName: 'Building2',
  },
  {
    id: 'data_imports',
    moduleNumber: '14',
    path: '/data-imports',
    group: 'operations',
    labelKey: 'data_imports',
    descriptionKey: 'data_imports',
    requiredPermission: PERMISSIONS.GIS_READ,
    targetStage: 14,
    iconName: 'Database',
  },
  {
    id: 'maintenance',
    moduleNumber: '06',
    path: '/maintenance',
    group: 'operations',
    labelKey: 'maintenance',
    descriptionKey: 'maintenance',
    requiredPermission: PERMISSIONS.INSPECTIONS_READ,
    targetStage: 10,
    iconName: 'Wrench',
  },
  {
    id: 'ai_assistant',
    moduleNumber: '07',
    path: '/ai-assistant',
    group: 'reporting',
    labelKey: 'ai_assistant',
    descriptionKey: 'ai_assistant',
    requiredPermission: PERMISSIONS.AI_QUERY,
    targetStage: 12,
    iconName: 'Sparkles',
  },
  {
    id: 'reports',
    moduleNumber: '08',
    path: '/reports',
    group: 'reporting',
    labelKey: 'reports',
    descriptionKey: 'reports',
    requiredPermission: PERMISSIONS.REPORTS_CONSOLIDATED,
    targetStage: 13,
    iconName: 'FileBarChart',
  },
  {
    id: 'admin_users',
    moduleNumber: '09',
    path: '/admin/users',
    group: 'administration',
    labelKey: 'admin_users',
    descriptionKey: 'admin_users',
    requiredPermission: PERMISSIONS.USERS_APPROVE,
    targetStage: 14,
    iconName: 'Users',
  },
  {
    id: 'admin_departments',
    moduleNumber: '10',
    path: '/admin/departments',
    group: 'administration',
    labelKey: 'admin_departments',
    descriptionKey: 'admin_departments',
    requiredPermission: PERMISSIONS.DEPARTMENTS_MANAGE,
    targetStage: 14,
    iconName: 'Building2',
  },
  {
    id: 'admin_settings',
    moduleNumber: '11',
    path: '/admin/settings',
    group: 'administration',
    labelKey: 'admin_settings',
    descriptionKey: 'admin_settings',
    requiredPermission: PERMISSIONS.SETTINGS_MANAGE,
    targetStage: 14,
    iconName: 'Settings',
  },
  {
    id: 'admin_audit',
    moduleNumber: '12',
    path: '/admin/audit-logs',
    group: 'administration',
    labelKey: 'admin_audit',
    descriptionKey: 'admin_audit',
    requiredPermission: PERMISSIONS.AUDIT_LOGS_READ,
    targetStage: 14,
    iconName: 'ScrollText',
  },
];

export function findRouteDefinition(id: OperationalRouteId): OperationalRouteDefinition | undefined {
  return OPERATIONAL_ROUTES.find((route) => route.id === id);
}
