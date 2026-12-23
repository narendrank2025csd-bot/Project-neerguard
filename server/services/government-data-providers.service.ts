import { TN_DISTRICT_NAV_ANCHORS } from '../../shared/gis-explorer.ts';
import {
  GOVERNMENT_DATA_PROVIDERS,
  type DistrictInfrastructureItemDto,
  type DistrictWaterProfileDto,
  type GovernmentDataProviderDto,
  type GovernmentDataProvidersSummaryDto,
} from '../../shared/government-data-providers.ts';
import {
  findAdminDistrictByCode,
  getDistrictLocalBodyCounts,
  getLocalBodiesByDistrict,
  getSubdivisionsByDistrict,
  getWardsByLocalBody,
} from '../../shared/tn-admin-directory.ts';
import type { CitizenPortalService } from './citizen-portal.service.ts';
import type { InfrastructureIntelligenceService } from './infrastructure-intelligence.service.ts';

/**
 * Adapter interface for future authorised Tamil Nadu government water data integrations.
 * Unconnected providers MUST return `INTEGRATION_PENDING` instead of fabricated data.
 */
export interface WaterDataProviderAdapter {
  readonly metadata: GovernmentDataProviderDto;
  checkConnectivity(): Promise<{ connected: boolean; status: string; checkedAt: string }>;
  fetchDistrictResources(districtCode: string): Promise<{
    available: boolean;
    reason: 'ACTIVE_OPEN_DATA' | 'PENDING_OFFICIAL_INTEGRATION' | 'PENDING_LIVE_VERIFICATION';
    records: readonly unknown[];
  }>;
}

class PendingGovernmentProviderAdapter implements WaterDataProviderAdapter {
  constructor(readonly metadata: GovernmentDataProviderDto) {}

  async checkConnectivity() {
    return {
      connected: this.metadata.connected,
      status: this.metadata.verificationStatus,
      checkedAt: new Date().toISOString(),
    };
  }

  async fetchDistrictResources(_districtCode: string) {
    return {
      available: this.metadata.connected,
      reason:
        this.metadata.verificationStatus === 'ACTIVE_OPEN_DATA'
          ? ('ACTIVE_OPEN_DATA' as const)
          : this.metadata.verificationStatus === 'PENDING_LIVE_VERIFICATION'
            ? ('PENDING_LIVE_VERIFICATION' as const)
            : ('PENDING_OFFICIAL_INTEGRATION' as const),
      records: [] as const,
    };
  }
}

export class GovernmentDataProvidersService {
  private readonly adapters: readonly WaterDataProviderAdapter[];

  constructor(
    private readonly citizenPortalService: CitizenPortalService,
    private readonly infrastructureService?: InfrastructureIntelligenceService,
  ) {
    this.adapters = GOVERNMENT_DATA_PROVIDERS.map(
      (metadata) => new PendingGovernmentProviderAdapter(metadata),
    );
  }

  listProviders(): GovernmentDataProvidersSummaryDto {
    const providers = this.adapters.map((a) => a.metadata);
    return {
      governmentDatabaseConnected: false,
      totalProviders: providers.length,
      activeOpenDataProviders: providers.filter((p) => p.verificationStatus === 'ACTIVE_OPEN_DATA')
        .length,
      pendingProviders: providers.filter(
        (p) =>
          p.verificationStatus === 'PENDING_OFFICIAL_INTEGRATION' ||
          p.verificationStatus === 'PENDING_LIVE_VERIFICATION',
      ).length,
      restrictedProviders: providers.filter(
        (p) => p.verificationStatus === 'RESTRICTED_MANUAL_ACCESS',
      ).length,
      providers,
    };
  }

  getProviderById(id: string): GovernmentDataProviderDto | null {
    const normalized = id.trim().toLowerCase();
    return this.adapters.find((a) => a.metadata.id === normalized)?.metadata ?? null;
  }

  async getDistrictWaterProfile(districtCode: string): Promise<DistrictWaterProfileDto | null> {
    const district = findAdminDistrictByCode(districtCode);
    if (!district) return null;

    const counts = getDistrictLocalBodyCounts(district.code);
    const localBodies = getLocalBodiesByDistrict(district.code);
    const taluks = getSubdivisionsByDistrict(district.code);
    const sampleWards = localBodies.flatMap((lb) => getWardsByLocalBody(lb.id)).slice(0, 50);
    const navAnchor = TN_DISTRICT_NAV_ANCHORS[district.code] ?? null;

    // Fetch water supply & announcements strictly from CitizenPortalService
    const portalMode = this.citizenPortalService.getPersistenceMode();
    const infraMode = this.infrastructureService?.getPersistenceMode() ?? 'UNCONFIGURED';
    const allDistrictSupply = await this.citizenPortalService.getDistricts({});
    const supplyRecord =
      allDistrictSupply.find((d) => d.code.toUpperCase() === district.code.toUpperCase()) ?? null;

    const allAnnouncements = this.citizenPortalService.getAnnouncements();
    const districtAnnouncements = allAnnouncements.filter(
      (a) => a.districtCode === null || a.districtCode.toUpperCase() === district.code.toUpperCase(),
    );

    // Fetch infrastructure items strictly honoring fail-closed isolation
    let infraItems: DistrictInfrastructureItemDto[] = [];
    if (this.infrastructureService && infraMode !== 'UNCONFIGURED') {
      const features = await this.infrastructureService.getMapFeatures(
        { hasStatewideRead: true, districtIds: [], zoneIds: [] },
        { districtCode: district.code },
      );
      infraItems = features
        .filter((f) => !(infraMode === 'POSTGRES' && f.dataSource === 'SYNTHETIC_DEMO'))
        .map((f) => ({
          assetRef: f.assetRef,
          nameEn: f.nameEn,
          nameTa: f.nameTa,
          category: f.category,
          operationalStatus: f.operationalStatus,
          conditionStatus: f.conditionStatus,
          capacityValue: f.capacityValue,
          capacityUnit: f.capacityUnit,
          lat: f.lat,
          lng: f.lng,
          dataSource: f.dataSource,
          isSyntheticDemo: f.dataSource === 'SYNTHETIC_DEMO',
        }));
    }

    const reservoirsAndLakes = infraItems.filter(
      (item) =>
        item.category === 'RESERVOIR' ||
        item.category === 'LAKE' ||
        item.category === 'TANK_POND',
    );
    const syntheticDemoIncluded =
      infraItems.some((i) => i.isSyntheticDemo) ||
      portalMode === 'IN_MEMORY_DEMO' && (supplyRecord !== null || districtAnnouncements.length > 0);

    const effectiveMode =
      infraMode === 'POSTGRES' || portalMode === 'POSTGRES'
        ? 'POSTGRES'
        : infraMode === 'IN_MEMORY_DEMO' || portalMode === 'IN_MEMORY_DEMO'
          ? 'IN_MEMORY_DEMO'
          : 'UNCONFIGURED';

    return {
      district: {
        code: district.code,
        nameEn: district.nameEn,
        nameTa: district.nameTa,
        stateCode: 'TN',
        navAnchor,
        navAnchorNote: navAnchor ? 'APPROX_CITY_HQ_NAV_ONLY' : 'UNAVAILABLE',
        boundaryPolygonStatus: 'PENDING_OFFICIAL_IMPORT',
      },
      administrativeDetails: {
        urbanLocalBodiesCount: counts.urban,
        ruralLocalBodiesCount: counts.rural,
        taluksCount: taluks.length,
        taluksStatus: taluks.length > 0 ? 'VERIFIED_COMPLETE' : 'PENDING_OFFICIAL_IMPORT',
        localBodies,
        taluks,
        wardsAvailableCount: sampleWards.length,
        wardsStatus: sampleWards.length > 0 ? 'VERIFIED_COMPLETE' : 'PENDING_OFFICIAL_IMPORT',
        sampleWards,
      },
      waterResources: {
        status: reservoirsAndLakes.length > 0 ? 'AVAILABLE' : 'PENDING_OFFICIAL_INTEGRATION',
        reservoirsAndLakes,
        sourceNoteEn:
          reservoirsAndLakes.length > 0
            ? syntheticDemoIncluded
              ? 'Includes SYNTHETIC_DEMO reservoir entries; not live WRD/CWC telemetry.'
              : 'Loaded from connected PostgreSQL infrastructure registry.'
            : 'No verified reservoir, lake, or WRD/India-WRIS dataset is connected for this district yet.',
        sourceNoteTa:
          reservoirsAndLakes.length > 0
            ? syntheticDemoIncluded
              ? 'SYNTHETIC_DEMO மாதிரி நீர்த்தேக்கப் பதிவுகள் உள்ளன; நேரடி WRD/CWC அளவீடு அல்ல.'
              : 'இணைக்கப்பட்ட PostgreSQL பதிவேட்டிலிருந்து பெறப்பட்டது.'
            : 'இந்த மாவட்டத்திற்கான சரிபார்க்கப்பட்ட நீர்த்தேக்கம், ஏரி அல்லது WRD/India-WRIS தரவு இன்னும் இணைக்கப்படவில்லை.',
      },
      infrastructure: {
        status: infraItems.length > 0 ? 'AVAILABLE' : 'PENDING_OFFICIAL_INTEGRATION',
        totalCount: infraItems.length,
        syntheticDemoIncluded,
        items: infraItems,
      },
      supplyInformation: {
        status: supplyRecord ? 'AVAILABLE' : 'PENDING_OFFICIAL_INTEGRATION',
        record: supplyRecord,
      },
      groundwaterReports: {
        status: 'PENDING_OFFICIAL_INTEGRATION',
        observationsCount: 0,
        sourceOrg: 'SG&SWRDC / CGWB / NWDP',
        sourceUrl: 'https://nwdp.nwic.gov.in/',
      },
      announcements: districtAnnouncements,
      persistenceMode: effectiveMode,
      dataOrigin: syntheticDemoIncluded ? 'SYNTHETIC_DEMO' : 'SYSTEM',
      providerStatuses: this.adapters.map((a) => ({
        id: a.metadata.id,
        category: a.metadata.category,
        providerNameEn: a.metadata.providerNameEn,
        providerNameTa: a.metadata.providerNameTa,
        verificationStatus: a.metadata.verificationStatus,
        connected: a.metadata.connected,
      })),
    };
  }
}
