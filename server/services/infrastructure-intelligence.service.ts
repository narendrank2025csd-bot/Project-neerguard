import crypto from 'node:crypto';
import {
  computeStoragePct,
  INFRASTRUCTURE_CATEGORIES,
  INFRASTRUCTURE_DATA_SOURCES,
  INFRASTRUCTURE_HEALTH_STATUSES,
  type CreateInfrastructureAssetInput,
  type FacilityMonitoringDto,
  type InfrastructureAssetDto,
  type InfrastructureCategory,
  type InfrastructureDataSource,
  type InfrastructureFilterQuery,
  type InfrastructureHealthStatus,
  type InfrastructureMapFeatureDto,
  type InfrastructureOverviewDto,
  type LinkIncidentAssetInput,
  type RecordInfrastructureInspectionInput,
  type RecordInfrastructureMaintenanceInput,
  type RecordReservoirObservationInput,
  type ReservoirSummaryDto,
  type UpdateInfrastructureAssetInput,
  type UpdateInfrastructureStatusInput,
} from '../../shared/infrastructure-intelligence.ts';
import type { UserRole, VerificationStatus } from '../../shared/enums.ts';
import type { AccessScope } from '../../shared/permissions.ts';
import { defaultObservationMethodForOrigin } from '../../shared/provenance.ts';
import {
  findTnDistrictByCode,
  TN_DISTRICTS_REFERENCE,
} from '../../shared/tn-districts.ts';
import {
  createInMemoryInfrastructureRepository,
  type InfrastructureRepository,
} from '../db/repositories/infrastructure-intelligence.repository.ts';
import { AppError } from '../middleware/error-handler.ts';

export interface InfrastructureActor {
  userId: string;
  role: UserRole;
}

/**
 * Computes the deterministic district UUID alias used in legacy jurisdiction
 * rows/scopes without importing demonstration seed datasets into runtime services.
 */
function districtAliasUuid(code: string): string {
  const hash = crypto
    .createHash('sha256')
    .update(`neerguard:SYNTH-TN-DEMO-V1:district:${code.toUpperCase()}`)
    .digest('hex');
  const timeLow = hash.slice(0, 8);
  const timeMid = hash.slice(8, 12);
  const timeHi = `5${hash.slice(13, 16)}`;
  const clockSeq = ((parseInt(hash.slice(16, 18), 16) & 0x3f) | 0x80)
    .toString(16)
    .padStart(2, '0');
  const clockRest = hash.slice(18, 20);
  const node = hash.slice(20, 32);
  return `${timeLow}-${timeMid}-${timeHi}-${clockSeq}${clockRest}-${node}`;
}

const DISTRICT_ALIAS_BY_CODE = new Map<string, string>(
  TN_DISTRICTS_REFERENCE.map((d) => [d.code.toUpperCase(), districtAliasUuid(d.code)]),
);

function getDistrictMeta(code: string) {
  const ref = findTnDistrictByCode(code);
  if (!ref) return null;
  return {
    code: ref.code,
    id: DISTRICT_ALIAS_BY_CODE.get(ref.code.toUpperCase()) ?? ref.code,
    nameEn: ref.nameEn,
    nameTa: ref.nameTa,
  };
}

/**
 * Deterministic schematic Tamil Nadu demonstration registry covering all 8 infrastructure
 * categories. Strictly tagged `SYNTHETIC_DEMO` — coordinates, capacities, and reservoir
 * series are illustrative placeholders and MUST NOT be presented as verified government data.
 */
export function createSeedInfrastructureAssets(): InfrastructureAssetDto[] {
  const che = getDistrictMeta('TN-CHE')!;
  const cbe = getDistrictMeta('TN-CBE')!;
  const mdu = getDistrictMeta('TN-MDU')!;
  const tryD = getDistrictMeta('TN-TRY')!;

  return [
    {
      id: 'seed-infra-res-01',
      assetRef: 'TN-CHE-RES-01',
      nameEn: 'Chembarambakkam Demo Reservoir',
      nameTa: 'செம்பரம்பாக்கம் மாதிரி நீர்த்தேக்கம்',
      category: 'RESERVOIR',
      districtId: che.id,
      districtCode: che.code,
      districtNameEn: che.nameEn,
      districtNameTa: che.nameTa,
      adminJurisdiction: 'CMWSSB Bulk Source Circle (Demo)',
      lat: 13.012,
      lng: 80.06,
      coordinateStatus: 'MAPPED',
      operationalStatus: 'OPERATIONAL',
      conditionStatus: 'GOOD',
      maintenanceStatus: 'UP_TO_DATE',
      installationDate: '1985-06-01',
      capacityValue: 103.2,
      capacityUnit: 'MCM',
      lastInspectionAt: '2026-12-10T09:00:00.000Z',
      dataSource: 'SYNTHETIC_DEMO',
      technicalSpecs: { fullReservoirLevelM: 26.0, deadStorageMcm: 4.5 },
      rowVersion: 2,
      createdAt: '2026-01-10T00:00:00.000Z',
      updatedAt: '2026-12-21T06:00:00.000Z',
      inspections: [
        {
          id: 'seed-insp-01',
          inspectionDate: '2026-12-10',
          conditionObserved: 'GOOD',
          findings: 'Embankment shutters and spillway gauges inspected cleanly (schematic demo note).',
          recommendedAction: 'Continue bi-monthly pre-monsoon gauge calibration check.',
          recordedByUserId: 'seed-eng-che',
          recordedByRole: 'ENGINEER',
          dataSource: 'SYNTHETIC_DEMO',
          recordedAt: '2026-12-10T09:00:00.000Z',
        },
      ],
      maintenanceRecords: [
        {
          id: 'seed-mnt-01',
          maintenanceType: 'CALIBRATION',
          description: 'Annual ultrasonic level sensor recalibration (demo record).',
          maintenanceStatus: 'COMPLETED',
          scheduledDate: '2026-11-20',
          completedDate: '2026-11-21',
          remarks: 'Verified against staff gauge reading.',
          recordedByUserId: 'seed-eng-che',
          recordedByRole: 'ENGINEER',
          recordedAt: '2026-11-21T11:30:00.000Z',
        },
      ],
      reservoirObservations: [
        {
          id: 'seed-robs-101',
          recordedAt: '2026-12-15T06:00:00.000Z',
          storageCapacityMcm: 103.2,
          storedVolumeMcm: 72.1,
          storagePct: 69.9,
          waterLevelM: 21.8,
          inflowMld: 240,
          outflowMld: 215,
          dataQuality: 'SIMULATED',
          dataSource: 'SYNTHETIC_DEMO',
          recordedByUserId: 'seed-eng-che',
          sourceId: 'synth-tn-demo-v1',
          sourceName: 'Synthetic Tamil Nadu Demo Fixture',
          observationMethod: 'SYNTHETIC_GENERATOR',
          ingestedAt: '2026-12-15T06:00:00.000Z',
          verificationStatus: 'UNVERIFIED',
        },
        {
          id: 'seed-robs-102',
          recordedAt: '2026-12-18T06:00:00.000Z',
          storageCapacityMcm: 103.2,
          storedVolumeMcm: 74.8,
          storagePct: 72.5,
          waterLevelM: 22.2,
          inflowMld: 280,
          outflowMld: 210,
          dataQuality: 'SIMULATED',
          dataSource: 'SYNTHETIC_DEMO',
          recordedByUserId: 'seed-eng-che',
          sourceId: 'synth-tn-demo-v1',
          sourceName: 'Synthetic Tamil Nadu Demo Fixture',
          observationMethod: 'SYNTHETIC_GENERATOR',
          ingestedAt: '2026-12-18T06:00:00.000Z',
          verificationStatus: 'UNVERIFIED',
        },
        {
          id: 'seed-robs-103',
          recordedAt: '2026-12-21T06:00:00.000Z',
          storageCapacityMcm: 103.2,
          storedVolumeMcm: 76.4,
          storagePct: 74.0,
          waterLevelM: 22.5,
          inflowMld: 265,
          outflowMld: 220,
          dataQuality: 'SIMULATED',
          dataSource: 'SYNTHETIC_DEMO',
          recordedByUserId: 'seed-eng-che',
          sourceId: 'synth-tn-demo-v1',
          sourceName: 'Synthetic Tamil Nadu Demo Fixture',
          observationMethod: 'SYNTHETIC_GENERATOR',
          ingestedAt: '2026-12-21T06:00:00.000Z',
          verificationStatus: 'UNVERIFIED',
        },
      ],
      statusHistory: [
        {
          id: 'seed-hist-01',
          previousOperationalStatus: null,
          newOperationalStatus: 'OPERATIONAL',
          previousConditionStatus: null,
          newConditionStatus: 'GOOD',
          reason: 'Seeded schematic demonstration baseline',
          actorUserId: 'system-seed',
          actorRole: 'SYSTEM',
          changedAt: '2026-01-10T00:00:00.000Z',
        },
      ],
      incidentLinks: [],
    },
    {
      id: 'seed-infra-res-02',
      assetRef: 'TN-CBE-RES-01',
      nameEn: 'Siruvani Intake Demo Reservoir',
      nameTa: 'சிறுவாணி மாதிரி நீர்த்தேக்கம்',
      category: 'RESERVOIR',
      districtId: cbe.id,
      districtCode: cbe.code,
      districtNameEn: cbe.nameEn,
      districtNameTa: cbe.nameTa,
      adminJurisdiction: 'TWAD Western Circle (Demo)',
      lat: 10.968,
      lng: 76.689,
      coordinateStatus: 'MAPPED',
      operationalStatus: 'DEGRADED',
      conditionStatus: 'NEEDS_INSPECTION',
      maintenanceStatus: 'SCHEDULED',
      installationDate: '1978-04-12',
      capacityValue: 18.4,
      capacityUnit: 'MCM',
      lastInspectionAt: '2026-11-02T07:30:00.000Z',
      dataSource: 'SYNTHETIC_DEMO',
      technicalSpecs: { fullReservoirLevelM: 14.5, deadStorageMcm: 1.2 },
      rowVersion: 1,
      createdAt: '2026-01-15T00:00:00.000Z',
      updatedAt: '2026-12-21T05:30:00.000Z',
      inspections: [],
      maintenanceRecords: [],
      reservoirObservations: [
        {
          id: 'seed-robs-201',
          recordedAt: '2026-12-15T06:00:00.000Z',
          storageCapacityMcm: 18.4,
          storedVolumeMcm: 11.4,
          storagePct: 62.0,
          waterLevelM: 10.2,
          inflowMld: 92,
          outflowMld: 98,
          dataQuality: 'SIMULATED',
          dataSource: 'SYNTHETIC_DEMO',
          recordedByUserId: 'seed-eng-cbe',
          sourceId: 'synth-tn-demo-v1',
          sourceName: 'Synthetic Tamil Nadu Demo Fixture',
          observationMethod: 'SYNTHETIC_GENERATOR',
          ingestedAt: '2026-12-15T06:00:00.000Z',
          verificationStatus: 'UNVERIFIED',
        },
        {
          id: 'seed-robs-202',
          recordedAt: '2026-12-18T06:00:00.000Z',
          storageCapacityMcm: 18.4,
          storedVolumeMcm: 11.0,
          storagePct: 59.8,
          waterLevelM: 9.9,
          inflowMld: 86,
          outflowMld: 96,
          dataQuality: 'SIMULATED',
          dataSource: 'SYNTHETIC_DEMO',
          recordedByUserId: 'seed-eng-cbe',
          sourceId: 'synth-tn-demo-v1',
          sourceName: 'Synthetic Tamil Nadu Demo Fixture',
          observationMethod: 'SYNTHETIC_GENERATOR',
          ingestedAt: '2026-12-18T06:00:00.000Z',
          verificationStatus: 'UNVERIFIED',
        },
        {
          id: 'seed-robs-203',
          recordedAt: '2026-12-21T06:00:00.000Z',
          storageCapacityMcm: 18.4,
          storedVolumeMcm: 10.7,
          storagePct: 58.2,
          waterLevelM: 9.6,
          inflowMld: 82,
          outflowMld: 95,
          dataQuality: 'SIMULATED',
          dataSource: 'SYNTHETIC_DEMO',
          recordedByUserId: 'seed-eng-cbe',
          sourceId: 'synth-tn-demo-v1',
          sourceName: 'Synthetic Tamil Nadu Demo Fixture',
          observationMethod: 'SYNTHETIC_GENERATOR',
          ingestedAt: '2026-12-21T06:00:00.000Z',
          verificationStatus: 'UNVERIFIED',
        },
      ],
      statusHistory: [
        {
          id: 'seed-hist-02',
          previousOperationalStatus: 'OPERATIONAL',
          newOperationalStatus: 'DEGRADED',
          previousConditionStatus: 'GOOD',
          newConditionStatus: 'NEEDS_INSPECTION',
          reason: 'Storage dipped below 60% threshold (demo scenario)',
          actorUserId: 'seed-eng-cbe',
          actorRole: 'ENGINEER',
          changedAt: '2026-12-18T08:00:00.000Z',
        },
      ],
      incidentLinks: [],
    },
    {
      id: 'seed-infra-wtp-01',
      assetRef: 'TN-CHE-WTP-01',
      nameEn: 'Kilpauk Treatment Plant (Demo)',
      nameTa: 'கீழ்ப்பாக்கம் குடிநீர் சுத்திகரிப்பு நிலையம் (மாதிரி)',
      category: 'TREATMENT_PLANT',
      districtId: che.id,
      districtCode: che.code,
      districtNameEn: che.nameEn,
      districtNameTa: che.nameTa,
      adminJurisdiction: 'CMWSSB Treatment Wing (Demo)',
      lat: 13.078,
      lng: 80.242,
      coordinateStatus: 'MAPPED',
      operationalStatus: 'OPERATIONAL',
      conditionStatus: 'GOOD',
      maintenanceStatus: 'UP_TO_DATE',
      installationDate: '1992-03-18',
      capacityValue: 270,
      capacityUnit: 'MLD',
      lastInspectionAt: '2026-12-05T10:00:00.000Z',
      dataSource: 'SYNTHETIC_DEMO',
      technicalSpecs: {
        treatmentProcess: 'Rapid Sand Filtration & Chlorination (Demo)',
        designFlowMld: 270,
      },
      rowVersion: 1,
      createdAt: '2026-02-01T00:00:00.000Z',
      updatedAt: '2026-12-19T12:00:00.000Z',
      inspections: [],
      maintenanceRecords: [],
      reservoirObservations: [],
      statusHistory: [],
      incidentLinks: [],
    },
    {
      id: 'seed-infra-ps-01',
      assetRef: 'TN-TRY-PS-01',
      nameEn: 'Srirangam Booster Pumping Station (Demo)',
      nameTa: 'ஸ்ரீரங்கம் நீர் உந்து நிலையம் (மாதிரி)',
      category: 'PUMPING_STATION',
      districtId: tryD.id,
      districtCode: tryD.code,
      districtNameEn: tryD.nameEn,
      districtNameTa: tryD.nameTa,
      adminJurisdiction: 'TCMC Distribution Division (Demo)',
      lat: 10.862,
      lng: 78.69,
      coordinateStatus: 'MAPPED',
      operationalStatus: 'UNDER_MAINTENANCE',
      conditionStatus: 'MAINTENANCE_REQUIRED',
      maintenanceStatus: 'IN_PROGRESS',
      installationDate: '2004-09-10',
      capacityValue: 480,
      capacityUnit: 'LPS',
      lastInspectionAt: '2026-12-18T11:00:00.000Z',
      dataSource: 'SYNTHETIC_DEMO',
      technicalSpecs: {
        pumpCountTotal: 4,
        pumpCountAvailable: 3,
        operatingHoursDaily: 16.5,
        ratedHeadM: 42,
      },
      rowVersion: 2,
      createdAt: '2026-02-10T00:00:00.000Z',
      updatedAt: '2026-12-20T09:00:00.000Z',
      inspections: [],
      maintenanceRecords: [
        {
          id: 'seed-mnt-02',
          maintenanceType: 'CORRECTIVE',
          description: 'Standby Pump #4 mechanical seal overhaul (demo record).',
          maintenanceStatus: 'IN_PROGRESS',
          scheduledDate: '2026-12-19',
          completedDate: null,
          remarks: 'Expected completion within 48 hours.',
          recordedByUserId: 'seed-eng-try',
          recordedByRole: 'ENGINEER',
          recordedAt: '2026-12-19T14:00:00.000Z',
        },
      ],
      reservoirObservations: [],
      statusHistory: [],
      incidentLinks: [
        {
          id: 'seed-lnk-01',
          incidentType: 'COMPLAINT',
          incidentRef: 'NG-TN-2026-1002',
          note: 'Reported low morning pressure downstream in West Chithirai Street.',
          linkedByUserId: 'seed-eng-try',
          linkedByRole: 'ENGINEER',
          linkedAt: '2026-12-19T14:20:00.000Z',
        },
      ],
    },
    {
      id: 'seed-infra-oht-01',
      assetRef: 'TN-MDU-OHT-01',
      nameEn: 'KK Nagar Overhead Tank (Demo)',
      nameTa: 'கே.கே. நகர் மேல்நிலைத் தொட்டி (மாதிரி)',
      category: 'STORAGE_TANK',
      districtId: mdu.id,
      districtCode: mdu.code,
      districtNameEn: mdu.nameEn,
      districtNameTa: mdu.nameTa,
      adminJurisdiction: 'MCMC Overhead Tank Operations (Demo)',
      lat: 9.932,
      lng: 78.148,
      coordinateStatus: 'MAPPED',
      operationalStatus: 'OPERATIONAL',
      conditionStatus: 'GOOD',
      maintenanceStatus: 'UP_TO_DATE',
      installationDate: '2009-11-22',
      capacityValue: 2500,
      capacityUnit: 'KL',
      lastInspectionAt: '2026-12-17T09:30:00.000Z',
      dataSource: 'SYNTHETIC_DEMO',
      technicalSpecs: { serviceAreaDescription: 'KK Nagar East & Community Hall sectors' },
      rowVersion: 1,
      createdAt: '2026-03-01T00:00:00.000Z',
      updatedAt: '2026-12-17T10:30:00.000Z',
      inspections: [],
      maintenanceRecords: [],
      reservoirObservations: [],
      statusHistory: [],
      incidentLinks: [
        {
          id: 'seed-lnk-02',
          incidentType: 'COMPLAINT',
          incidentRef: 'NG-TN-2026-1003',
          note: 'Overnight overflow resolved by float valve recalibration.',
          linkedByUserId: 'seed-eng-mdu',
          linkedByRole: 'ENGINEER',
          linkedAt: '2026-12-17T10:30:00.000Z',
        },
      ],
    },
    {
      id: 'seed-infra-pipe-01',
      assetRef: 'TN-CHE-PIPE-05',
      nameEn: 'Royapuram North Feeder Main (Demo)',
      nameTa: 'ராயபுரம் வடக்கு பிரதான குழாய் (மாதிரி)',
      category: 'PIPELINE',
      districtId: che.id,
      districtCode: che.code,
      districtNameEn: che.nameEn,
      districtNameTa: che.nameTa,
      adminJurisdiction: 'CMWSSB Zone V Maintenance (Demo)',
      lat: 13.112,
      lng: 80.295,
      coordinateStatus: 'MAPPED',
      operationalStatus: 'DEGRADED',
      conditionStatus: 'CRITICAL',
      maintenanceStatus: 'OVERDUE',
      installationDate: '1997-08-05',
      capacityValue: 4200,
      capacityUnit: 'M',
      lastInspectionAt: '2026-12-20T10:05:00.000Z',
      dataSource: 'SYNTHETIC_DEMO',
      technicalSpecs: {
        material: 'DI',
        diameterMm: 200,
        lengthM: 4200,
        nominalPressureBar: 3.5,
      },
      rowVersion: 3,
      createdAt: '2026-03-10T00:00:00.000Z',
      updatedAt: '2026-12-21T04:15:00.000Z',
      inspections: [],
      maintenanceRecords: [],
      reservoirObservations: [],
      statusHistory: [],
      incidentLinks: [
        {
          id: 'seed-lnk-03',
          incidentType: 'COMPLAINT',
          incidentRef: 'NG-TN-2026-1001',
          note: '200mm flange gasket seepage reported near MS Koil junction.',
          linkedByUserId: 'seed-eng-che',
          linkedByRole: 'ENGINEER',
          linkedAt: '2026-12-20T10:15:00.000Z',
        },
        {
          id: 'seed-lnk-04',
          incidentType: 'LEAKAGE',
          incidentRef: 'ANM-CHE-Z05-001',
          note: 'Correlated night-flow spike alert on Royapuram Zone 05 inlet.',
          linkedByUserId: 'seed-eng-che',
          linkedByRole: 'ENGINEER',
          linkedAt: '2026-12-20T11:00:00.000Z',
        },
      ],
    },
    {
      id: 'seed-infra-mon-01',
      assetRef: 'TN-CBE-MON-02',
      nameEn: 'RS Puram Pressure Monitoring Node (Demo)',
      nameTa: 'ஆர்.எஸ்.புரம் அழுத்த கண்காணிப்பு முனை (மாதிரி)',
      category: 'MONITORING_STATION',
      districtId: cbe.id,
      districtCode: cbe.code,
      districtNameEn: cbe.nameEn,
      districtNameTa: cbe.nameTa,
      adminJurisdiction: 'CCMC Water Supply Division (Demo)',
      lat: 11.008,
      lng: 76.95,
      coordinateStatus: 'MAPPED',
      operationalStatus: 'OPERATIONAL',
      conditionStatus: 'NEEDS_INSPECTION',
      maintenanceStatus: 'SCHEDULED',
      installationDate: '2023-05-14',
      capacityValue: null,
      capacityUnit: null,
      lastInspectionAt: '2026-10-15T08:00:00.000Z',
      dataSource: 'SYNTHETIC_DEMO',
      technicalSpecs: { sensorType: 'Pressure transducer (demo placeholder — no live SCADA)' },
      rowVersion: 1,
      createdAt: '2026-04-01T00:00:00.000Z',
      updatedAt: '2026-12-18T08:00:00.000Z',
      inspections: [],
      maintenanceRecords: [],
      reservoirObservations: [],
      statusHistory: [],
      incidentLinks: [],
    },
    {
      id: 'seed-infra-con-01',
      assetRef: 'TN-CBE-CON-09',
      nameEn: 'Gandhipuram Commercial Supply Cluster (Demo)',
      nameTa: 'காந்திபுரம் வணிக விநியோக இணைப்புத் தொகுப்பு (மாதிரி)',
      category: 'SUPPLY_CONNECTION',
      districtId: cbe.id,
      districtCode: cbe.code,
      districtNameEn: cbe.nameEn,
      districtNameTa: cbe.nameTa,
      adminJurisdiction: 'CCMC Billing & Connections (Demo)',
      lat: null,
      lng: null,
      coordinateStatus: 'UNMAPPED',
      operationalStatus: 'OPERATIONAL',
      conditionStatus: 'GOOD',
      maintenanceStatus: 'UP_TO_DATE',
      installationDate: '2016-01-20',
      capacityValue: null,
      capacityUnit: null,
      lastInspectionAt: null,
      dataSource: 'SYNTHETIC_DEMO',
      technicalSpecs: { connectionCount: 142, serviceAreaDescription: 'Gandhipuram Central Bus Stand Ward' },
      rowVersion: 1,
      createdAt: '2026-04-05T00:00:00.000Z',
      updatedAt: '2026-12-10T08:00:00.000Z',
      inspections: [],
      maintenanceRecords: [],
      reservoirObservations: [],
      statusHistory: [],
      incidentLinks: [],
    },
    {
      id: 'seed-infra-fac-01',
      assetRef: 'TN-MDU-FAC-03',
      nameEn: 'Tallakulam Distribution Control Depot (Demo)',
      nameTa: 'தல்லாகுளம் விநியோகக் கட்டுப்பாட்டு மையம் (மாதிரி)',
      category: 'DISTRIBUTION_FACILITY',
      districtId: mdu.id,
      districtCode: mdu.code,
      districtNameEn: mdu.nameEn,
      districtNameTa: mdu.nameTa,
      adminJurisdiction: 'MCMC North Distribution Circle (Demo)',
      lat: 9.939,
      lng: 78.132,
      coordinateStatus: 'MAPPED',
      operationalStatus: 'OPERATIONAL',
      conditionStatus: 'GOOD',
      maintenanceStatus: 'UP_TO_DATE',
      installationDate: '2011-07-04',
      capacityValue: null,
      capacityUnit: null,
      lastInspectionAt: '2026-12-01T09:00:00.000Z',
      dataSource: 'SYNTHETIC_DEMO',
      technicalSpecs: { serviceAreaDescription: 'Zone III valve balancing and chlorination depot' },
      rowVersion: 1,
      createdAt: '2026-04-12T00:00:00.000Z',
      updatedAt: '2026-12-12T09:00:00.000Z',
      inspections: [],
      maintenanceRecords: [],
      reservoirObservations: [],
      statusHistory: [],
      incidentLinks: [],
    },
  ];
}

export class InfrastructureIntelligenceService {
  private readonly repository: InfrastructureRepository;

  constructor(repository?: InfrastructureRepository) {
    this.repository =
      repository ?? createInMemoryInfrastructureRepository(createSeedInfrastructureAssets());
  }

  getPersistenceMode(): 'POSTGRES' | 'IN_MEMORY_DEMO' | 'UNCONFIGURED' {
    return this.repository.mode;
  }

  private canAccessDistrict(scope: AccessScope, asset: InfrastructureAssetDto): boolean {
    if (scope.hasStatewideRead) return true;
    return (
      scope.districtIds.includes(asset.districtId) ||
      scope.districtIds.includes(asset.districtCode)
    );
  }

  private assertScope(scope: AccessScope, asset: InfrastructureAssetDto): void {
    if (!this.canAccessDistrict(scope, asset)) {
      throw new AppError(
        403,
        'DISTRICT_ACCESS_DENIED',
        'You are not authorised to access infrastructure assets in this district.',
      );
    }
  }

  private assertDistrictCodeScope(scope: AccessScope, districtCode: string): {
    id: string;
    code: string;
    nameEn: string;
    nameTa: string;
  } {
    const meta = getDistrictMeta(districtCode);
    if (!meta) {
      throw new AppError(400, 'VALIDATION_ERROR', `Unrecognized district code: ${districtCode}.`);
    }
    if (
      !scope.hasStatewideRead &&
      !scope.districtIds.includes(meta.id) &&
      !scope.districtIds.includes(meta.code)
    ) {
      throw new AppError(
        403,
        'DISTRICT_ACCESS_DENIED',
        'You are not authorised to register assets in this district.',
      );
    }
    return meta;
  }

  private filterAssets(
    assets: readonly InfrastructureAssetDto[],
    scope: AccessScope,
    filters: InfrastructureFilterQuery,
  ): InfrastructureAssetDto[] {
    const searchLower = filters.search?.trim().toLowerCase() ?? '';
    return assets.filter((a) => {
      if (!this.canAccessDistrict(scope, a)) return false;
      if (filters.category && a.category !== filters.category) return false;
      if (filters.districtCode && a.districtCode !== filters.districtCode) return false;
      if (filters.conditionStatus && a.conditionStatus !== filters.conditionStatus) return false;
      if (filters.operationalStatus && a.operationalStatus !== filters.operationalStatus) return false;
      if (filters.dataSource && a.dataSource !== filters.dataSource) return false;
      if (
        filters.minLat !== undefined &&
        filters.maxLat !== undefined &&
        filters.minLng !== undefined &&
        filters.maxLng !== undefined
      ) {
        if (a.lat === null || a.lng === null) return false;
        if (
          a.lat < filters.minLat ||
          a.lat > filters.maxLat ||
          a.lng < filters.minLng ||
          a.lng > filters.maxLng
        ) {
          return false;
        }
      }
      if (searchLower) {
        const hay =
          `${a.assetRef} ${a.nameEn} ${a.nameTa} ${a.districtNameEn} ${a.adminJurisdiction}`.toLowerCase();
        if (!hay.includes(searchLower)) return false;
      }
      return true;
    });
  }

  async getOverview(
    scope: AccessScope,
    filters: InfrastructureFilterQuery = {},
  ): Promise<InfrastructureOverviewDto> {
    const all = await this.repository.listAll();
    const scoped = this.filterAssets(all, scope, filters);

    const byCategory = INFRASTRUCTURE_CATEGORIES.reduce(
      (acc, k) => {
        acc[k] = 0;
        return acc;
      },
      {} as Record<InfrastructureCategory, number>,
    );
    const byCondition = INFRASTRUCTURE_HEALTH_STATUSES.reduce(
      (acc, k) => {
        acc[k] = 0;
        return acc;
      },
      {} as Record<InfrastructureHealthStatus, number>,
    );
    const byDataSource = INFRASTRUCTURE_DATA_SOURCES.reduce(
      (acc, k) => {
        acc[k] = 0;
        return acc;
      },
      {} as Record<InfrastructureDataSource, number>,
    );

    let mappedAssets = 0;
    let totalReservoirCapacityMcm = 0;
    let reservoirsWithCapacity = 0;
    let totalReservoirStoredMcm = 0;
    let reservoirsWithObservation = 0;
    let linkedComplaintsCount = 0;
    let linkedLeakageCount = 0;

    for (const a of scoped) {
      byCategory[a.category] += 1;
      byCondition[a.conditionStatus] += 1;
      byDataSource[a.dataSource] += 1;
      if (a.coordinateStatus === 'MAPPED') mappedAssets += 1;
      if (a.category === 'RESERVOIR') {
        if (a.capacityUnit === 'MCM' && a.capacityValue != null) {
          totalReservoirCapacityMcm += a.capacityValue;
          reservoirsWithCapacity += 1;
        }
        const latest = a.reservoirObservations[a.reservoirObservations.length - 1];
        if (latest) {
          totalReservoirStoredMcm += latest.storedVolumeMcm;
          reservoirsWithObservation += 1;
        }
      }
      linkedComplaintsCount += a.incidentLinks.filter((l) => l.incidentType === 'COMPLAINT').length;
      linkedLeakageCount += a.incidentLinks.filter((l) => l.incidentType === 'LEAKAGE').length;
    }

    const capacityOrNull =
      reservoirsWithCapacity > 0 ? Math.round(totalReservoirCapacityMcm * 10) / 10 : null;
    const storedOrNull =
      reservoirsWithObservation > 0 ? Math.round(totalReservoirStoredMcm * 10) / 10 : null;

    return {
      totalAssets: scoped.length,
      mappedAssets,
      unmappedAssets: scoped.length - mappedAssets,
      byCategory,
      byCondition,
      byDataSource,
      healthyCount: byCondition.GOOD,
      needsAttentionCount: byCondition.NEEDS_INSPECTION + byCondition.MAINTENANCE_REQUIRED,
      criticalCount: byCondition.CRITICAL,
      underMaintenanceCount: byCondition.UNDER_MAINTENANCE,
      decommissionedCount: byCondition.DECOMMISSIONED,
      reservoirCount: byCategory.RESERVOIR,
      totalReservoirCapacityMcm: capacityOrNull,
      totalReservoirStoredMcm: storedOrNull,
      averageReservoirStoragePct:
        storedOrNull != null && capacityOrNull != null
          ? computeStoragePct(storedOrNull, capacityOrNull)
          : null,
      treatmentPlantCount: byCategory.TREATMENT_PLANT,
      pumpingStationCount: byCategory.PUMPING_STATION,
      linkedComplaintsCount,
      linkedLeakageCount,
      hasSyntheticData: byDataSource.SYNTHETIC_DEMO > 0,
      persistenceMode: this.repository.mode,
      lastUpdatedAt: new Date().toISOString(),
    };
  }

  async listAssets(
    scope: AccessScope,
    filters: InfrastructureFilterQuery = {},
  ): Promise<InfrastructureAssetDto[]> {
    const all = await this.repository.listAll();
    return this.filterAssets(all, scope, filters);
  }

  async getAssetByRef(scope: AccessScope, assetRef: string): Promise<InfrastructureAssetDto> {
    const asset = await this.repository.findByRef(assetRef);
    if (!asset) {
      throw new AppError(404, 'ASSET_NOT_FOUND', 'Infrastructure asset not found.');
    }
    this.assertScope(scope, asset);
    return asset;
  }

  async getMapFeatures(
    scope: AccessScope,
    filters: InfrastructureFilterQuery = {},
  ): Promise<InfrastructureMapFeatureDto[]> {
    const assets = await this.listAssets(scope, filters);
    return assets.map((a) => ({
      assetRef: a.assetRef,
      nameEn: a.nameEn,
      nameTa: a.nameTa,
      category: a.category,
      districtCode: a.districtCode,
      districtNameEn: a.districtNameEn,
      districtNameTa: a.districtNameTa,
      adminJurisdiction: a.adminJurisdiction,
      lat: a.lat,
      lng: a.lng,
      coordinateStatus: a.coordinateStatus,
      operationalStatus: a.operationalStatus,
      conditionStatus: a.conditionStatus,
      maintenanceStatus: a.maintenanceStatus,
      capacityValue: a.capacityValue,
      capacityUnit: a.capacityUnit,
      dataSource: a.dataSource,
      linkedComplaintCount: a.incidentLinks.filter((l) => l.incidentType === 'COMPLAINT').length,
      linkedLeakageCount: a.incidentLinks.filter((l) => l.incidentType === 'LEAKAGE').length,
    }));
  }

  async getReservoirs(scope: AccessScope): Promise<ReservoirSummaryDto[]> {
    const assets = await this.listAssets(scope, { category: 'RESERVOIR' });
    return assets.map((a) => ({
      assetRef: a.assetRef,
      nameEn: a.nameEn,
      nameTa: a.nameTa,
      districtCode: a.districtCode,
      districtNameEn: a.districtNameEn,
      districtNameTa: a.districtNameTa,
      storageCapacityMcm: a.capacityUnit === 'MCM' ? a.capacityValue : null,
      latestObservation:
        a.reservoirObservations.length > 0
          ? a.reservoirObservations[a.reservoirObservations.length - 1]
          : null,
      trend: a.reservoirObservations,
      dataSource: a.dataSource,
    }));
  }

  async getFacilities(scope: AccessScope): Promise<FacilityMonitoringDto> {
    const all = await this.listAssets(scope);
    const treatmentPlants = all.filter((a) => a.category === 'TREATMENT_PLANT');
    const pumpingStations = all.filter((a) => a.category === 'PUMPING_STATION');
    const hasSyntheticData = [...treatmentPlants, ...pumpingStations].some(
      (a) => a.dataSource === 'SYNTHETIC_DEMO',
    );
    return {
      treatmentPlants,
      pumpingStations,
      scadaIntegrationStatus: 'NOT_CONNECTED',
      hasSyntheticData,
    };
  }

  async createAsset(
    scope: AccessScope,
    actor: InfrastructureActor,
    input: CreateInfrastructureAssetInput,
  ): Promise<InfrastructureAssetDto> {
    const district = this.assertDistrictCodeScope(scope, input.districtCode);
    const nowIso = new Date().toISOString();
    return this.repository.create({
      assetRef: input.assetRef.toUpperCase(),
      nameEn: input.nameEn,
      nameTa: input.nameTa,
      category: input.category,
      districtId: district.id,
      districtCode: district.code,
      districtNameEn: district.nameEn,
      districtNameTa: district.nameTa,
      adminJurisdiction: input.adminJurisdiction,
      lat: input.lat ?? null,
      lng: input.lng ?? null,
      operationalStatus: input.operationalStatus,
      conditionStatus: input.conditionStatus,
      maintenanceStatus: input.maintenanceStatus,
      installationDate: input.installationDate ?? null,
      capacityValue: input.capacityValue ?? null,
      capacityUnit: input.capacityUnit ?? null,
      dataSource: input.dataSource,
      technicalSpecs: input.technicalSpecs ?? {},
      actorUserId: actor.userId,
      actorRole: actor.role,
      createdAt: nowIso,
    });
  }

  async updateAsset(
    scope: AccessScope,
    assetRef: string,
    input: UpdateInfrastructureAssetInput,
  ): Promise<InfrastructureAssetDto> {
    const asset = await this.getAssetByRef(scope, assetRef);
    return this.repository.update({
      assetId: asset.id,
      expectedVersion: input.expectedVersion,
      nameEn: input.nameEn,
      nameTa: input.nameTa,
      adminJurisdiction: input.adminJurisdiction,
      lat: input.lat,
      lng: input.lng,
      installationDate: input.installationDate,
      capacityValue: input.capacityValue,
      capacityUnit: input.capacityUnit,
      maintenanceStatus: input.maintenanceStatus,
      dataSource: input.dataSource,
      technicalSpecs: input.technicalSpecs ?? undefined,
      updatedAt: new Date().toISOString(),
    });
  }

  async updateAssetStatus(
    scope: AccessScope,
    assetRef: string,
    actor: InfrastructureActor,
    input: UpdateInfrastructureStatusInput,
  ): Promise<InfrastructureAssetDto> {
    const asset = await this.getAssetByRef(scope, assetRef);
    return this.repository.updateStatus({
      assetId: asset.id,
      expectedVersion: input.expectedVersion,
      previousOperationalStatus: asset.operationalStatus,
      previousConditionStatus: asset.conditionStatus,
      operationalStatus: input.operationalStatus,
      conditionStatus: input.conditionStatus,
      maintenanceStatus: input.maintenanceStatus,
      reason: input.reason,
      actorUserId: actor.userId,
      actorRole: actor.role,
      changedAt: new Date().toISOString(),
    });
  }

  async recordInspection(
    scope: AccessScope,
    assetRef: string,
    actor: InfrastructureActor,
    input: RecordInfrastructureInspectionInput,
  ): Promise<InfrastructureAssetDto> {
    const asset = await this.getAssetByRef(scope, assetRef);
    return this.repository.addInspection({
      assetId: asset.id,
      inspectionDate: input.inspectionDate,
      conditionObserved: input.conditionObserved,
      findings: input.findings,
      recommendedAction: input.recommendedAction,
      recordedByUserId: actor.userId,
      recordedByRole: actor.role,
      dataSource: input.dataSource ?? asset.dataSource,
      recordedAt: new Date().toISOString(),
    });
  }

  async recordMaintenance(
    scope: AccessScope,
    assetRef: string,
    actor: InfrastructureActor,
    input: RecordInfrastructureMaintenanceInput,
  ): Promise<InfrastructureAssetDto> {
    const asset = await this.getAssetByRef(scope, assetRef);
    return this.repository.addMaintenance({
      assetId: asset.id,
      maintenanceType: input.maintenanceType,
      description: input.description,
      maintenanceStatus: input.maintenanceStatus,
      scheduledDate: input.scheduledDate,
      completedDate: input.completedDate ?? null,
      remarks: input.remarks ?? null,
      recordedByUserId: actor.userId,
      recordedByRole: actor.role,
      recordedAt: new Date().toISOString(),
    });
  }

  async recordReservoirObservation(
    scope: AccessScope,
    assetRef: string,
    actor: InfrastructureActor,
    input: RecordReservoirObservationInput,
  ): Promise<InfrastructureAssetDto> {
    const asset = await this.getAssetByRef(scope, assetRef);
    if (asset.category !== 'RESERVOIR') {
      throw new AppError(
        400,
        'INVALID_ASSET_CATEGORY',
        'Reservoir observations can only be recorded for RESERVOIR assets.',
      );
    }
    const capacityMcm = asset.capacityUnit === 'MCM' ? asset.capacityValue : null;
    const effectiveSource: InfrastructureDataSource = input.dataSource ?? asset.dataSource;
    const requestedVerification: VerificationStatus = input.verificationStatus ?? 'UNVERIFIED';

    // Stage 15A guard: synthetic observations can never be flagged as VERIFIED or MEASURED.
    if (effectiveSource === 'SYNTHETIC_DEMO') {
      if (requestedVerification === 'VERIFIED') {
        throw new AppError(
          400,
          'SYNTHETIC_VERIFICATION_FORBIDDEN',
          'Synthetic demonstration observations cannot receive VERIFIED status.',
        );
      }
      if (input.dataQuality === 'MEASURED') {
        throw new AppError(
          400,
          'SYNTHETIC_MEASURED_FORBIDDEN',
          'Synthetic demonstration observations cannot be classified as MEASURED operational data.',
        );
      }
    }

    if (
      requestedVerification === 'VERIFIED' &&
      (effectiveSource === 'IMPORTED_UNVERIFIED' || effectiveSource === 'SENSOR_IOT')
    ) {
      throw new AppError(
        400,
        'UNVERIFIED_SOURCE_MISMATCH',
        `Observations with dataSource ${effectiveSource} require an authorised verification workflow before receiving VERIFIED status.`,
      );
    }

    return this.repository.addReservoirObservation({
      assetId: asset.id,
      recordedAt: input.recordedAt,
      storageCapacityMcm: capacityMcm,
      storedVolumeMcm: input.storedVolumeMcm,
      storagePct: computeStoragePct(input.storedVolumeMcm, capacityMcm),
      waterLevelM: input.waterLevelM ?? null,
      inflowMld: input.inflowMld ?? null,
      outflowMld: input.outflowMld ?? null,
      dataQuality: input.dataQuality,
      dataSource: effectiveSource,
      recordedByUserId: actor.userId,
      sourceId: input.sourceId ?? null,
      sourceName: input.sourceName ?? null,
      observationMethod:
        input.observationMethod ?? defaultObservationMethodForOrigin(effectiveSource),
      ingestedAt: new Date().toISOString(),
      verificationStatus: requestedVerification,
    });
  }

  async linkIncident(
    scope: AccessScope,
    assetRef: string,
    actor: InfrastructureActor,
    input: LinkIncidentAssetInput,
  ): Promise<InfrastructureAssetDto> {
    const asset = await this.getAssetByRef(scope, assetRef);
    return this.repository.linkIncident({
      assetId: asset.id,
      incidentType: input.incidentType,
      incidentRef: input.incidentRef,
      note: input.note ?? null,
      linkedByUserId: actor.userId,
      linkedByRole: actor.role,
      linkedAt: new Date().toISOString(),
    });
  }

  async unlinkIncident(
    scope: AccessScope,
    assetRef: string,
    linkId: string,
  ): Promise<InfrastructureAssetDto> {
    const asset = await this.getAssetByRef(scope, assetRef);
    return this.repository.unlinkIncident(asset.id, linkId);
  }
}
