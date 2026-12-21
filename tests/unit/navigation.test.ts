import { describe, expect, it } from 'vitest';
import {
  getDefaultRouteForRole,
  getPermittedRoutesForRole,
  getVisibleNavGroups,
} from '../../src/app/navigation.ts';

describe('Role-aware navigation (consuming shared/permissions.ts)', () => {
  it('returns empty navigation for null role', () => {
    expect(getPermittedRoutesForRole(null)).toEqual([]);
    expect(getVisibleNavGroups(null)).toEqual([]);
    expect(getDefaultRouteForRole(null)).toBeNull();
  });

  it('gives GOV_ADMIN operational oversight & reporting without System Administration', () => {
    const ids = getPermittedRoutesForRole('GOV_ADMIN').map((route) => route.id);
    expect(ids).toContain('command_centre');
    expect(ids).toContain('water_intelligence');
    expect(ids).toContain('leakage_intelligence');
    expect(ids).toContain('predictive_analytics');
    expect(ids).toContain('geographic_intelligence');
    expect(ids).toContain('maintenance');
    expect(ids).toContain('ai_assistant');
    expect(ids).toContain('reports');
    expect(ids).not.toContain('admin_users');
    expect(ids).not.toContain('admin_departments');
    expect(ids).not.toContain('admin_settings');
    expect(ids).not.toContain('admin_audit');
    expect(getDefaultRouteForRole('GOV_ADMIN')).toBe('command_centre');
  });

  it('gives ENGINEER analytics, GIS, maintenance, AI & zone reports without admin or command centre', () => {
    const ids = getPermittedRoutesForRole('ENGINEER').map((route) => route.id);
    expect(ids).toContain('water_intelligence');
    expect(ids).toContain('leakage_intelligence');
    expect(ids).toContain('predictive_analytics');
    expect(ids).toContain('geographic_intelligence');
    expect(ids).toContain('maintenance');
    expect(ids).toContain('ai_assistant');
    expect(ids).toContain('reports');
    expect(ids).not.toContain('command_centre');
    expect(ids).not.toContain('admin_users');
    expect(ids).not.toContain('admin_audit');
  });

  it('restricts FIELD_OFFICER strictly to maintenance and read-only AI assistant', () => {
    const ids = getPermittedRoutesForRole('FIELD_OFFICER').map((route) => route.id);
    expect(ids).toEqual(['maintenance', 'ai_assistant']);
    expect(getDefaultRouteForRole('FIELD_OFFICER')).toBe('maintenance');
  });

  it('isolates SYSTEM_ADMIN strictly to administration routes with zero operational water modules', () => {
    const ids = getPermittedRoutesForRole('SYSTEM_ADMIN').map((route) => route.id);
    expect(ids).toEqual([
      'admin_users',
      'admin_departments',
      'admin_settings',
      'admin_audit',
    ]);
    expect(ids).not.toContain('command_centre');
    expect(ids).not.toContain('water_intelligence');
    expect(ids).not.toContain('leakage_intelligence');
    expect(ids).not.toContain('maintenance');
    expect(getDefaultRouteForRole('SYSTEM_ADMIN')).toBe('admin_users');
  });

  it('groups visible items cleanly and omits empty navigation groups', () => {
    const adminGroups = getVisibleNavGroups('SYSTEM_ADMIN');
    expect(adminGroups).toHaveLength(1);
    expect(adminGroups[0].id).toBe('administration');

    const fieldGroups = getVisibleNavGroups('FIELD_OFFICER');
    expect(fieldGroups.map((group) => group.id)).toEqual(['operations', 'reporting']);
  });
});
