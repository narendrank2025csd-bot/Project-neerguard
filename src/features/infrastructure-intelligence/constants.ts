import type { BadgeTone } from '../../components/ui/Badge.tsx';
import type { SupportedLocale, VerificationStatus } from '../../../shared/enums.ts';
import type {
  InfrastructureCategory,
  InfrastructureDataSource,
  InfrastructureHealthStatus,
  InfrastructureMaintenanceStatus,
  InfrastructureOperationalStatus,
  ReservoirDataQuality,
} from '../../../shared/infrastructure-intelligence.ts';
import type { WaterPublicationStatus } from '../../../shared/water-resources.ts';

import { TN_DISTRICTS_REFERENCE } from '../../../shared/tn-districts.ts';

export const TN_DISTRICT_OPTIONS = TN_DISTRICTS_REFERENCE;

export const CONDITION_COLORS: Record<InfrastructureHealthStatus, string> = {
  GOOD: '#15803d',
  NEEDS_INSPECTION: '#d97706',
  MAINTENANCE_REQUIRED: '#ea580c',
  CRITICAL: '#b91c1c',
  UNDER_MAINTENANCE: '#0369a1',
  DECOMMISSIONED: '#64748b',
};

export function conditionBadgeTone(status: InfrastructureHealthStatus): BadgeTone {
  switch (status) {
    case 'GOOD':
      return 'success';
    case 'NEEDS_INSPECTION':
    case 'MAINTENANCE_REQUIRED':
      return 'warning';
    case 'CRITICAL':
      return 'danger';
    case 'UNDER_MAINTENANCE':
      return 'info';
    case 'DECOMMISSIONED':
    default:
      return 'neutral';
  }
}

export function operationalBadgeTone(status: InfrastructureOperationalStatus): BadgeTone {
  switch (status) {
    case 'OPERATIONAL':
      return 'success';
    case 'DEGRADED':
      return 'warning';
    case 'OFFLINE':
      return 'danger';
    case 'UNDER_MAINTENANCE':
      return 'info';
    case 'DECOMMISSIONED':
    default:
      return 'neutral';
  }
}

export function maintenanceBadgeTone(status: InfrastructureMaintenanceStatus): BadgeTone {
  switch (status) {
    case 'UP_TO_DATE':
    case 'COMPLETED':
      return 'success';
    case 'SCHEDULED':
    case 'IN_PROGRESS':
      return 'info';
    case 'OVERDUE':
      return 'danger';
    default:
      return 'neutral';
  }
}

export function dataSourceBadgeTone(source: InfrastructureDataSource): BadgeTone {
  switch (source) {
    case 'SYNTHETIC_DEMO':
      return 'provenance';
    case 'MANUAL_ENTRY':
      return 'neutral';
    case 'IMPORTED_UNVERIFIED':
    case 'SENSOR_IOT':
      return 'warning';
    case 'VERIFIED_IMPORT':
      return 'info';
    case 'LIVE_OPERATIONAL':
      return 'success';
    default:
      return 'neutral';
  }
}

export function qualityBadgeTone(quality: ReservoirDataQuality): BadgeTone {
  switch (quality) {
    case 'MEASURED':
      return 'success';
    case 'PROVISIONAL':
      return 'info';
    case 'ESTIMATED':
      return 'warning';
    case 'SIMULATED':
    default:
      return 'provenance';
  }
}

export function verificationBadgeTone(status: VerificationStatus): BadgeTone {
  switch (status) {
    case 'VERIFIED':
      return 'success';
    case 'PENDING_VERIFICATION':
      return 'info';
    case 'REJECTED':
      return 'danger';
    case 'UNVERIFIED':
    default:
      return 'warning';
  }
}

export function publicationBadgeTone(status: WaterPublicationStatus): BadgeTone {
  switch (status) {
    case 'PUBLISHED':
      return 'success';
    case 'UNPUBLISHED':
      return 'warning';
    case 'DRAFT':
    default:
      return 'neutral';
  }
}

export function buildCategoryMarkerSvg(
  category: InfrastructureCategory,
  fill: string,
  dashed = false,
): string {
  const dashAttr = dashed ? ' stroke-dasharray="2.5 1.5"' : '';
  switch (category) {
    case 'RESERVOIR':
      return `<svg width="24" height="24" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><circle cx="12" cy="12" r="9.5" fill="${fill}" stroke="#ffffff" stroke-width="2"${dashAttr}/><path d="M7 13c1.5-2 3.5-2 5 0s3.5 2 5 0" fill="none" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round"/></svg>`;
    case 'TREATMENT_PLANT':
      return `<svg width="22" height="22" viewBox="0 0 22 22" xmlns="http://www.w3.org/2000/svg"><rect x="2.5" y="2.5" width="17" height="17" rx="3" fill="${fill}" stroke="#ffffff" stroke-width="2"${dashAttr}/><path d="M11 6.5L14.5 12a3.5 3.5 0 01-7 0L11 6.5z" fill="#ffffff"/></svg>`;
    case 'STORAGE_TANK':
      return `<svg width="22" height="22" viewBox="0 0 22 22" xmlns="http://www.w3.org/2000/svg"><polygon points="11,2 20,7 20,15 11,20 2,15 2,7" fill="${fill}" stroke="#ffffff" stroke-width="1.8"${dashAttr}/><rect x="7.5" y="8" width="7" height="6" rx="1" fill="#ffffff"/></svg>`;
    case 'PUMPING_STATION':
      return `<svg width="22" height="22" viewBox="0 0 22 22" xmlns="http://www.w3.org/2000/svg"><polygon points="11,2 20,11 11,20 2,11" fill="${fill}" stroke="#ffffff" stroke-width="1.8"${dashAttr}/><circle cx="11" cy="11" r="3" fill="#ffffff"/></svg>`;
    case 'PIPELINE':
      return `<svg width="22" height="22" viewBox="0 0 22 22" xmlns="http://www.w3.org/2000/svg"><rect x="2" y="6" width="18" height="10" rx="2" fill="${fill}" stroke="#ffffff" stroke-width="1.8"${dashAttr}/><line x1="6" y1="11" x2="16" y2="11" stroke="#ffffff" stroke-width="2" stroke-linecap="round"/></svg>`;
    case 'SUPPLY_CONNECTION':
      return `<svg width="20" height="20" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg"><circle cx="10" cy="10" r="7" fill="${fill}" stroke="#ffffff" stroke-width="1.8"${dashAttr}/><line x1="7" y1="10" x2="13" y2="10" stroke="#ffffff" stroke-width="1.8"/><line x1="10" y1="7" x2="10" y2="13" stroke="#ffffff" stroke-width="1.8"/></svg>`;
    case 'MONITORING_STATION':
      return `<svg width="20" height="20" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg"><polygon points="10,2 18,17 2,17" fill="${fill}" stroke="#ffffff" stroke-width="1.8"${dashAttr}/><circle cx="10" cy="12.5" r="1.8" fill="#ffffff"/></svg>`;
    case 'LAKE':
      return `<svg width="22" height="22" viewBox="0 0 22 22" xmlns="http://www.w3.org/2000/svg"><ellipse cx="11" cy="11" rx="9" ry="7" fill="${fill}" stroke="#ffffff" stroke-width="1.8"${dashAttr}/><path d="M6 12c1.5-1.5 3.5-1.5 5 0s3.5 1.5 5 0" fill="none" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round"/></svg>`;
    case 'TANK_POND':
      return `<svg width="20" height="20" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg"><rect x="3" y="4" width="14" height="12" rx="4" fill="${fill}" stroke="#ffffff" stroke-width="1.8"${dashAttr}/><path d="M6 10.5c1.5-1.2 2.5-1.2 4 0s2.5 1.2 4 0" fill="none" stroke="#ffffff" stroke-width="1.5" stroke-linecap="round"/></svg>`;
    case 'RIVER_STATION':
      return `<svg width="22" height="22" viewBox="0 0 22 22" xmlns="http://www.w3.org/2000/svg"><circle cx="11" cy="11" r="8.5" fill="${fill}" stroke="#ffffff" stroke-width="1.8"${dashAttr}/><path d="M5 10c2-2 4 2 6 0s4 2 6 0M5 13.5c2-2 4 2 6 0s4 2 6 0" fill="none" stroke="#ffffff" stroke-width="1.4" stroke-linecap="round"/></svg>`;
    case 'GROUNDWATER_STATION':
      return `<svg width="22" height="22" viewBox="0 0 22 22" xmlns="http://www.w3.org/2000/svg"><rect x="3" y="3" width="16" height="16" rx="8" fill="${fill}" stroke="#ffffff" stroke-width="1.8"${dashAttr}/><line x1="11" y1="6" x2="11" y2="15" stroke="#ffffff" stroke-width="1.8"/><polyline points="8,12.5 11,15.5 14,12.5" fill="none" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    case 'DISTRIBUTION_FACILITY':
    default:
      return `<svg width="22" height="22" viewBox="0 0 22 22" xmlns="http://www.w3.org/2000/svg"><rect x="3" y="4" width="16" height="14" rx="2" fill="${fill}" stroke="#ffffff" stroke-width="1.8"${dashAttr}/><rect x="7" y="8" width="3" height="6" fill="#ffffff"/><rect x="12" y="8" width="3" height="6" fill="#ffffff"/></svg>`;
  }
}

export function formatInfraDateTime(iso: string | null | undefined, locale: SupportedLocale): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(locale === 'ta' ? 'ta-IN' : 'en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatInfraDate(iso: string | null | undefined, locale: SupportedLocale): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString(locale === 'ta' ? 'ta-IN' : 'en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}
