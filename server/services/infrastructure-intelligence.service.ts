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
import {
  WATER_RESOURCE_CATEGORIES,
  computeResourceCompleteness,
  isEligibleForPublicExposure,
  isVerificationStatusValidForPublication,
  isWaterResourceCategory,
  validateMeasurementCompatibility,
  type DistrictWaterResourceSummaryDto,
  type PublicWaterObservationDto,
  type PublicWaterObservationsQuery,
  type PublicWaterResourceDto,
  type PublicWaterResourcesQuery,
  type PublicationOverviewDto,
  type PublishRecordInput,
  type RecordWaterMeasurementInput,
  type ToggleResourceActiveInput,
  type UnpublishRecordInput,
  type VerificationQueueItemDto,
  type VerifyRecordInput,
  type WaterResourceCategory,
  type WaterResourceObservationDto,
  type WaterResourcePublicationEventDto,
} from '../../shared/water-resources.ts';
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

  private enrichAsset(asset: InfrastructureAssetDto): InfrastructureAssetDto {
    const obsCount =
      (asset.waterObservations?.length ?? 0) + (asset.reservoirObservations?.length ?? 0);
    return {
      ...asset,
      isActive: asset.isActive ?? true,
      verificationStatus: asset.verificationStatus ?? 'UNVERIFIED',
      publicationStatus: asset.publicationStatus ?? 'DRAFT',
      waterObservations: asset.waterObservations ?? [],
      publicationHistory: asset.publicationHistory ?? [],
      completeness: computeResourceCompleteness({
        nameEn: asset.nameEn,
        nameTa: asset.nameTa,
        lat: asset.lat,
        lng: asset.lng,
        capacityValue: asset.capacityValue,
        sourceProvider: asset.sourceProvider ?? null,
        sourceReference: asset.sourceReference ?? null,
        installationDate: asset.installationDate,
        observationCount: obsCount,
      }),
    };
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
      if (filters.isActive !== undefined && (a.isActive ?? true) !== filters.isActive) return false;
      if (
        filters.verificationStatus &&
        (a.verificationStatus ?? 'UNVERIFIED') !== filters.verificationStatus
      ) {
        return false;
      }
      if (
        filters.publicationStatus &&
        (a.publicationStatus ?? 'DRAFT') !== filters.publicationStatus
      ) {
        return false;
      }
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
    return this.filterAssets(all, scope, filters).map((a) => this.enrichAsset(a));
  }

  async getAssetByRef(scope: AccessScope, assetRef: string): Promise<InfrastructureAssetDto> {
    const asset = await this.repository.findByRef(assetRef);
    if (!asset) {
      throw new AppError(404, 'ASSET_NOT_FOUND', 'Infrastructure asset not found.');
    }
    this.assertScope(scope, asset);
    return this.enrichAsset(asset);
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
      sourceProvider: input.sourceProvider ?? null,
      sourceReference: input.sourceReference ?? null,
      technicalSpecs: input.technicalSpecs ?? {},
      actorUserId: actor.userId,
      actorRole: actor.role,
      createdAt: nowIso,
    }).then((a) => this.enrichAsset(a));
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
      sourceProvider: input.sourceProvider,
      sourceReference: input.sourceReference,
      technicalSpecs: input.technicalSpecs ?? undefined,
      updatedAt: new Date().toISOString(),
    }).then((a) => this.enrichAsset(a));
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

  // --- Phase 5: Water Resource Management, 38-District Completeness & 3-Stage Workflow ---

  async getDistrictSummary(
    scope: AccessScope,
    search?: string,
  ): Promise<DistrictWaterResourceSummaryDto[]> {
    const all = (await this.repository.listAll())
      .filter((a) => this.canAccessDistrict(scope, a))
      .map((a) => this.enrichAsset(a));
    const searchLower = search?.trim().toLowerCase() ?? '';

    return TN_DISTRICTS_REFERENCE.filter((d) => {
      if (!searchLower) return true;
      return `${d.code} ${d.nameEn} ${d.nameTa}`.toLowerCase().includes(searchLower);
    }).map((d) => {
      const districtAssets = all.filter(
        (a) => a.districtCode.toUpperCase() === d.code.toUpperCase(),
      );
      const byCategory = WATER_RESOURCE_CATEGORIES.reduce(
        (acc, c) => {
          acc[c] = 0;
          return acc;
        },
        {} as Record<WaterResourceCategory, number>,
      );
      let activeResources = 0;
      let inactiveResources = 0;
      let verifiedResources = 0;
      let publishedResources = 0;
      let incompleteResources = 0;
      let observationCount = 0;
      let pendingVerificationCount = 0;
      let hasSyntheticData = false;

      for (const a of districtAssets) {
        if (isWaterResourceCategory(a.category)) {
          byCategory[a.category] += 1;
        }
        if (a.isActive ?? true) activeResources += 1;
        else inactiveResources += 1;
        if (a.verificationStatus === 'VERIFIED') verifiedResources += 1;
        if (a.publicationStatus === 'PUBLISHED') publishedResources += 1;
        if (a.completeness && !a.completeness.isComplete) incompleteResources += 1;
        if (a.verificationStatus === 'PENDING_VERIFICATION' || a.verificationStatus === 'UNVERIFIED') {
          if (a.dataSource !== 'SYNTHETIC_DEMO') pendingVerificationCount += 1;
        }
        const wObs = a.waterObservations ?? [];
        observationCount += wObs.length + a.reservoirObservations.length;
        pendingVerificationCount += wObs.filter(
          (o) => o.verificationStatus === 'PENDING_VERIFICATION' && o.dataOrigin !== 'SYNTHETIC_DEMO',
        ).length;
        if (a.dataSource === 'SYNTHETIC_DEMO') hasSyntheticData = true;
      }

      return {
        districtCode: d.code,
        districtNameEn: d.nameEn,
        districtNameTa: d.nameTa,
        totalResources: districtAssets.length,
        activeResources,
        inactiveResources,
        verifiedResources,
        publishedResources,
        incompleteResources,
        byCategory,
        observationCount,
        pendingVerificationCount,
        hasSyntheticData,
      };
    });
  }

  async setAssetActive(
    scope: AccessScope,
    assetRef: string,
    actor: InfrastructureActor,
    input: ToggleResourceActiveInput,
  ): Promise<InfrastructureAssetDto> {
    const asset = await this.getAssetByRef(scope, assetRef);
    const updated = await this.repository.setAssetActive({
      assetId: asset.id,
      assetRef: asset.assetRef,
      expectedVersion: input.expectedVersion,
      isActive: input.isActive,
      reason: input.reason,
      actorUserId: actor.userId,
      actorRole: actor.role,
      changedAt: new Date().toISOString(),
    });
    return this.enrichAsset(updated);
  }

  async recordWaterObservation(
    scope: AccessScope,
    assetRef: string,
    actor: InfrastructureActor,
    input: RecordWaterMeasurementInput,
  ): Promise<{ asset: InfrastructureAssetDto; observation: WaterResourceObservationDto }> {
    const asset = await this.getAssetByRef(scope, assetRef);
    if ((asset.isActive ?? true) === false) {
      throw new AppError(
        409,
        'RESOURCE_INACTIVE',
        'Cannot record new measurements on a deactivated water resource.',
      );
    }

    const compat = validateMeasurementCompatibility(input.measurementType, input.value, input.unit);
    if (!compat.ok) {
      throw new AppError(400, compat.code, compat.message);
    }

    const existingObs = asset.waterObservations ?? [];
    if (input.supersedesObservationId) {
      const target = existingObs.find((o) => o.id === input.supersedesObservationId);
      if (!target) {
        throw new AppError(
          404,
          'SUPERSEDED_OBSERVATION_NOT_FOUND',
          'The referenced observation to correct was not found on this resource.',
        );
      }
    } else {
      const targetTime = new Date(input.observedAt).getTime();
      const duplicate = existingObs.find(
        (o) =>
          o.measurementType === input.measurementType &&
          o.unit === input.unit &&
          o.value === input.value &&
          new Date(o.observedAt).getTime() === targetTime,
      );
      if (duplicate) {
        throw new AppError(
          409,
          'DUPLICATE_OBSERVATION',
          'An identical measurement for this resource, metric, unit, and timestamp already exists. Submit a correction record with a reason instead.',
        );
      }
    }

    const initialVerification: VerificationStatus =
      input.dataOrigin === 'SYNTHETIC_DEMO' ? 'UNVERIFIED' : 'PENDING_VERIFICATION';

    const result = await this.repository.addWaterObservation({
      assetId: asset.id,
      assetRef: asset.assetRef,
      measurementType: input.measurementType,
      value: input.value,
      unit: input.unit,
      observedAt: new Date(input.observedAt).toISOString(),
      dataOrigin: input.dataOrigin,
      sourceProvider: input.sourceProvider ?? asset.sourceProvider ?? null,
      sourceReference: input.sourceReference ?? asset.sourceReference ?? null,
      collectionMethod: input.collectionMethod ?? defaultObservationMethodForOrigin(input.dataOrigin),
      recordedByUserId: actor.userId,
      recordedByRole: actor.role,
      importBatchRef: input.importBatchRef ?? null,
      verificationStatus: initialVerification,
      supersedesObservationId: input.supersedesObservationId ?? null,
      correctionReason: input.correctionReason ?? null,
      recordedAt: new Date().toISOString(),
    });
    return { asset: this.enrichAsset(result.asset), observation: result.observation };
  }

  async verifyWaterObservation(
    scope: AccessScope,
    observationId: string,
    actor: InfrastructureActor,
    input: VerifyRecordInput,
  ): Promise<{ asset: InfrastructureAssetDto; observation: WaterResourceObservationDto }> {
    const found = await this.repository.findObservationById(observationId);
    if (!found) {
      throw new AppError(404, 'OBSERVATION_NOT_FOUND', 'Water resource observation not found.');
    }
    this.assertScope(scope, found.asset);

    if (found.observation.dataOrigin === 'SYNTHETIC_DEMO' && input.decision === 'VERIFIED') {
      throw new AppError(
        400,
        'SYNTHETIC_VERIFICATION_FORBIDDEN',
        'Synthetic demonstration observations cannot be verified as official measurements.',
      );
    }

    if (found.observation.recordedByUserId === actor.userId) {
      throw new AppError(
        403,
        'SELF_VERIFICATION_FORBIDDEN',
        'Separation of duties: the officer who recorded this measurement cannot verify or reject their own submission.',
      );
    }

    const result = await this.repository.verifyWaterObservation(observationId, {
      decision: input.decision,
      note: input.note?.trim() || null,
      actorUserId: actor.userId,
      actorRole: actor.role,
      verifiedAt: new Date().toISOString(),
    });
    return { asset: this.enrichAsset(result.asset), observation: result.observation };
  }

  async publishWaterObservation(
    scope: AccessScope,
    observationId: string,
    actor: InfrastructureActor,
    input: PublishRecordInput,
  ): Promise<{ asset: InfrastructureAssetDto; observation: WaterResourceObservationDto }> {
    const found = await this.repository.findObservationById(observationId);
    if (!found) {
      throw new AppError(404, 'OBSERVATION_NOT_FOUND', 'Water resource observation not found.');
    }
    this.assertScope(scope, found.asset);

    if (found.observation.dataOrigin === 'SYNTHETIC_DEMO') {
      throw new AppError(
        400,
        'SYNTHETIC_PUBLICATION_FORBIDDEN',
        'Synthetic demonstration observations cannot be published to citizens.',
      );
    }

    if (found.observation.recordedByUserId === actor.userId) {
      throw new AppError(
        403,
        'SELF_PUBLICATION_FORBIDDEN',
        'Separation of duties: the officer who recorded this measurement cannot publish their own submission.',
      );
    }

    if (
      !isVerificationStatusValidForPublication(
        found.observation.dataOrigin,
        found.observation.verificationStatus,
      )
    ) {
      throw new AppError(
        400,
        'VERIFICATION_REQUIRED_FOR_PUBLICATION',
        'Only independently verified non-synthetic observations may be published.',
      );
    }

    const result = await this.repository.publishWaterObservation(observationId, {
      note: input.note?.trim() || null,
      actorUserId: actor.userId,
      actorRole: actor.role,
      changedAt: new Date().toISOString(),
    });
    return { asset: this.enrichAsset(result.asset), observation: result.observation };
  }

  async unpublishWaterObservation(
    scope: AccessScope,
    observationId: string,
    actor: InfrastructureActor,
    input: UnpublishRecordInput,
  ): Promise<{ asset: InfrastructureAssetDto; observation: WaterResourceObservationDto }> {
    const found = await this.repository.findObservationById(observationId);
    if (!found) {
      throw new AppError(404, 'OBSERVATION_NOT_FOUND', 'Water resource observation not found.');
    }
    this.assertScope(scope, found.asset);

    const result = await this.repository.unpublishWaterObservation(observationId, {
      note: input.note.trim(),
      actorUserId: actor.userId,
      actorRole: actor.role,
      changedAt: new Date().toISOString(),
    });
    return { asset: this.enrichAsset(result.asset), observation: result.observation };
  }

  async verifyAsset(
    scope: AccessScope,
    assetRef: string,
    actor: InfrastructureActor,
    input: VerifyRecordInput,
  ): Promise<InfrastructureAssetDto> {
    const asset = await this.getAssetByRef(scope, assetRef);

    if (asset.dataSource === 'SYNTHETIC_DEMO' && input.decision === 'VERIFIED') {
      throw new AppError(
        400,
        'SYNTHETIC_VERIFICATION_FORBIDDEN',
        'Synthetic demonstration resources cannot be verified as official records.',
      );
    }

    if (asset.registeredByUserId && asset.registeredByUserId === actor.userId) {
      throw new AppError(
        403,
        'SELF_VERIFICATION_FORBIDDEN',
        'Separation of duties: the officer who registered this resource cannot verify or reject their own submission.',
      );
    }

    const updated = await this.repository.verifyAsset(asset.id, {
      decision: input.decision,
      note: input.note?.trim() || null,
      actorUserId: actor.userId,
      actorRole: actor.role,
      verifiedAt: new Date().toISOString(),
    });
    return this.enrichAsset(updated);
  }

  async publishAsset(
    scope: AccessScope,
    assetRef: string,
    actor: InfrastructureActor,
    input: PublishRecordInput,
  ): Promise<InfrastructureAssetDto> {
    const asset = await this.getAssetByRef(scope, assetRef);

    if (asset.dataSource === 'SYNTHETIC_DEMO') {
      throw new AppError(
        400,
        'SYNTHETIC_PUBLICATION_FORBIDDEN',
        'Synthetic demonstration resources cannot be published to citizens.',
      );
    }

    if (asset.registeredByUserId && asset.registeredByUserId === actor.userId) {
      throw new AppError(
        403,
        'SELF_PUBLICATION_FORBIDDEN',
        'Separation of duties: the officer who registered this resource cannot publish their own submission.',
      );
    }

    if (
      !isVerificationStatusValidForPublication(
        asset.dataSource,
        asset.verificationStatus ?? 'UNVERIFIED',
      )
    ) {
      throw new AppError(
        400,
        'VERIFICATION_REQUIRED_FOR_PUBLICATION',
        'Only independently verified non-synthetic resources may be published.',
      );
    }

    const updated = await this.repository.publishAsset(asset.id, {
      note: input.note?.trim() || null,
      actorUserId: actor.userId,
      actorRole: actor.role,
      changedAt: new Date().toISOString(),
    });
    return this.enrichAsset(updated);
  }

  async unpublishAsset(
    scope: AccessScope,
    assetRef: string,
    actor: InfrastructureActor,
    input: UnpublishRecordInput,
  ): Promise<InfrastructureAssetDto> {
    const asset = await this.getAssetByRef(scope, assetRef);
    const updated = await this.repository.unpublishAsset(asset.id, {
      note: input.note.trim(),
      actorUserId: actor.userId,
      actorRole: actor.role,
      changedAt: new Date().toISOString(),
    });
    return this.enrichAsset(updated);
  }

  async getVerificationQueue(scope: AccessScope): Promise<VerificationQueueItemDto[]> {
    const assets = (await this.repository.listAll())
      .filter((a) => this.canAccessDistrict(scope, a))
      .map((a) => this.enrichAsset(a));

    const queue: VerificationQueueItemDto[] = [];

    for (const a of assets) {
      const verStatus = a.verificationStatus ?? 'UNVERIFIED';
      if (
        (verStatus === 'PENDING_VERIFICATION' || verStatus === 'UNVERIFIED') &&
        a.dataSource !== 'SYNTHETIC_DEMO'
      ) {
        queue.push({
          entityType: 'RESOURCE',
          id: a.assetRef,
          assetRef: a.assetRef,
          assetNameEn: a.nameEn,
          assetNameTa: a.nameTa,
          category: a.category,
          districtCode: a.districtCode,
          districtNameEn: a.districtNameEn,
          dataOrigin: a.dataSource,
          verificationStatus: verStatus,
          publicationStatus: a.publicationStatus ?? 'DRAFT',
          submittedByUserId: a.registeredByUserId ?? null,
          submittedAt: a.createdAt,
          sourceProvider: a.sourceProvider ?? null,
          sourceReference: a.sourceReference ?? null,
          measurementSummary: null,
          isDuplicateWarning: false,
        });
      }

      const wObs = a.waterObservations ?? [];
      for (const obs of wObs) {
        if (obs.verificationStatus === 'PENDING_VERIFICATION' && obs.dataOrigin !== 'SYNTHETIC_DEMO') {
          const dupCount = wObs.filter(
            (other) =>
              other.id !== obs.id &&
              other.measurementType === obs.measurementType &&
              other.unit === obs.unit &&
              other.observedAt.slice(0, 10) === obs.observedAt.slice(0, 10),
          ).length;
          queue.push({
            entityType: 'OBSERVATION',
            id: obs.id,
            assetRef: a.assetRef,
            assetNameEn: a.nameEn,
            assetNameTa: a.nameTa,
            category: a.category,
            districtCode: a.districtCode,
            districtNameEn: a.districtNameEn,
            dataOrigin: obs.dataOrigin,
            verificationStatus: obs.verificationStatus,
            publicationStatus: obs.publicationStatus,
            submittedByUserId: obs.recordedByUserId,
            submittedAt: obs.recordedAt,
            sourceProvider: obs.sourceProvider,
            sourceReference: obs.sourceReference,
            measurementSummary: {
              measurementType: obs.measurementType,
              value: obs.value,
              unit: obs.unit,
              observedAt: obs.observedAt,
              collectionMethod: obs.collectionMethod,
              supersedesObservationId: obs.supersedesObservationId,
              correctionReason: obs.correctionReason,
            },
            isDuplicateWarning: dupCount > 0,
          });
        }
      }
    }

    return queue.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  }

  async getPublicationOverview(scope: AccessScope): Promise<PublicationOverviewDto> {
    const assets = (await this.repository.listAll())
      .filter((a) => this.canAccessDistrict(scope, a))
      .map((a) => this.enrichAsset(a));

    const items: VerificationQueueItemDto[] = [];
    const history: WaterResourcePublicationEventDto[] = [];
    let readyToPublishResources = 0;
    let publishedResources = 0;
    let unpublishedResources = 0;
    let readyToPublishObservations = 0;
    let publishedObservations = 0;
    let unpublishedObservations = 0;

    for (const a of assets) {
      for (const e of a.publicationHistory ?? []) {
        history.push(e);
      }
      const ver = a.verificationStatus ?? 'UNVERIFIED';
      const pub = a.publicationStatus ?? 'DRAFT';
      if (ver === 'VERIFIED' && a.dataSource !== 'SYNTHETIC_DEMO') {
        if (pub === 'PUBLISHED') publishedResources += 1;
        else if (pub === 'UNPUBLISHED') unpublishedResources += 1;
        else readyToPublishResources += 1;

        items.push({
          entityType: 'RESOURCE',
          id: a.assetRef,
          assetRef: a.assetRef,
          assetNameEn: a.nameEn,
          assetNameTa: a.nameTa,
          category: a.category,
          districtCode: a.districtCode,
          districtNameEn: a.districtNameEn,
          dataOrigin: a.dataSource,
          verificationStatus: ver,
          publicationStatus: pub,
          submittedByUserId: a.registeredByUserId ?? null,
          submittedAt: a.verifiedAt ?? a.updatedAt,
          sourceProvider: a.sourceProvider ?? null,
          sourceReference: a.sourceReference ?? null,
          measurementSummary: null,
          isDuplicateWarning: false,
        });
      }

      for (const obs of a.waterObservations ?? []) {
        if (obs.verificationStatus === 'VERIFIED' && obs.dataOrigin !== 'SYNTHETIC_DEMO') {
          if (obs.publicationStatus === 'PUBLISHED') publishedObservations += 1;
          else if (obs.publicationStatus === 'UNPUBLISHED') unpublishedObservations += 1;
          else readyToPublishObservations += 1;

          items.push({
            entityType: 'OBSERVATION',
            id: obs.id,
            assetRef: a.assetRef,
            assetNameEn: a.nameEn,
            assetNameTa: a.nameTa,
            category: a.category,
            districtCode: a.districtCode,
            districtNameEn: a.districtNameEn,
            dataOrigin: obs.dataOrigin,
            verificationStatus: obs.verificationStatus,
            publicationStatus: obs.publicationStatus,
            submittedByUserId: obs.recordedByUserId,
            submittedAt: obs.verifiedAt ?? obs.recordedAt,
            sourceProvider: obs.sourceProvider,
            sourceReference: obs.sourceReference,
            measurementSummary: {
              measurementType: obs.measurementType,
              value: obs.value,
              unit: obs.unit,
              observedAt: obs.observedAt,
              collectionMethod: obs.collectionMethod,
              supersedesObservationId: obs.supersedesObservationId,
              correctionReason: obs.correctionReason,
            },
            isDuplicateWarning: false,
          });
        }
      }
    }

    history.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return {
      readyToPublishResources,
      publishedResources,
      unpublishedResources,
      readyToPublishObservations,
      publishedObservations,
      unpublishedObservations,
      items: items.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)),
      history: history.slice(0, 100),
    };
  }

  private toPublicObservation(obs: WaterResourceObservationDto): PublicWaterObservationDto {
    return {
      measurementType: obs.measurementType,
      value: obs.value,
      unit: obs.unit,
      observedAt: obs.observedAt,
      dataOrigin: obs.dataOrigin,
      sourceProvider: obs.sourceProvider,
      sourceReference: obs.sourceReference,
      collectionMethod: obs.collectionMethod,
      verifiedAt: obs.verifiedAt!,
      publishedAt: obs.publishedAt!,
    };
  }

  async listPublicWaterResources(query: PublicWaterResourcesQuery): Promise<{
    items: PublicWaterResourceDto[];
    total: number;
    page: number;
    limit: number;
    persistenceMode: 'POSTGRES' | 'IN_MEMORY_DEMO' | 'UNCONFIGURED';
  }> {
    if (this.repository.mode === 'UNCONFIGURED') {
      return {
        items: [],
        total: 0,
        page: query.page,
        limit: query.limit,
        persistenceMode: 'UNCONFIGURED',
      };
    }

    const searchLower = query.search?.trim().toLowerCase() ?? '';
    const all = await this.repository.listAll();
    const eligible = all.filter((a) => {
      if (!isWaterResourceCategory(a.category)) return false;
      if (
        !isEligibleForPublicExposure({
          isActive: a.isActive ?? true,
          dataOrigin: a.dataSource,
          verificationStatus: a.verificationStatus ?? 'UNVERIFIED',
          publicationStatus: a.publicationStatus ?? 'DRAFT',
        })
      ) {
        return false;
      }
      if (query.districtCode && a.districtCode.toUpperCase() !== query.districtCode.toUpperCase()) {
        return false;
      }
      if (query.category && a.category !== query.category) return false;
      if (searchLower) {
        const hay = `${a.assetRef} ${a.nameEn} ${a.nameTa} ${a.districtNameEn}`.toLowerCase();
        if (!hay.includes(searchLower)) return false;
      }
      return true;
    });

    const total = eligible.length;
    const offset = (query.page - 1) * query.limit;
    const pageItems = eligible.slice(offset, offset + query.limit).map((a) => {
      const pubObs = (a.waterObservations ?? [])
        .filter((o) =>
          isEligibleForPublicExposure({
            isActive: true,
            dataOrigin: o.dataOrigin,
            verificationStatus: o.verificationStatus,
            publicationStatus: o.publicationStatus,
          }),
        )
        .sort((x, y) => y.observedAt.localeCompare(x.observedAt));

      return {
        assetRef: a.assetRef,
        nameEn: a.nameEn,
        nameTa: a.nameTa,
        category: a.category as WaterResourceCategory,
        districtCode: a.districtCode,
        districtNameEn: a.districtNameEn,
        districtNameTa: a.districtNameTa,
        adminJurisdiction: a.adminJurisdiction,
        lat: a.lat,
        lng: a.lng,
        coordinateStatus: a.coordinateStatus,
        capacityValue: a.capacityValue,
        capacityUnit: a.capacityUnit,
        dataOrigin: a.dataSource,
        sourceProvider: a.sourceProvider ?? null,
        sourceReference: a.sourceReference ?? null,
        verifiedAt: a.verifiedAt!,
        publishedAt: a.publishedAt!,
        latestObservation: pubObs[0] ? this.toPublicObservation(pubObs[0]) : null,
      };
    });

    return {
      items: pageItems,
      total,
      page: query.page,
      limit: query.limit,
      persistenceMode: this.repository.mode,
    };
  }

  async getPublicWaterResourceDetail(
    assetRef: string,
    query: PublicWaterObservationsQuery,
  ): Promise<{
    resource: PublicWaterResourceDto;
    observations: PublicWaterObservationDto[];
    totalObservations: number;
    page: number;
    limit: number;
  } | null> {
    if (this.repository.mode === 'UNCONFIGURED') {
      return null;
    }

    const asset = await this.repository.findByRef(assetRef);
    if (!asset || !isWaterResourceCategory(asset.category)) return null;

    if (
      !isEligibleForPublicExposure({
        isActive: asset.isActive ?? true,
        dataOrigin: asset.dataSource,
        verificationStatus: asset.verificationStatus ?? 'UNVERIFIED',
        publicationStatus: asset.publicationStatus ?? 'DRAFT',
      })
    ) {
      return null;
    }

    const fromMs = query.from ? new Date(query.from).getTime() : null;
    const toMs = query.to ? new Date(query.to).getTime() : null;

    const allPubObs = (asset.waterObservations ?? [])
      .filter((o) => {
        if (
          !isEligibleForPublicExposure({
            isActive: true,
            dataOrigin: o.dataOrigin,
            verificationStatus: o.verificationStatus,
            publicationStatus: o.publicationStatus,
          })
        ) {
          return false;
        }
        if (query.measurementType && o.measurementType !== query.measurementType) return false;
        const obsMs = new Date(o.observedAt).getTime();
        if (fromMs !== null && Number.isFinite(fromMs) && obsMs < fromMs) return false;
        if (toMs !== null && Number.isFinite(toMs) && obsMs > toMs) return false;
        return true;
      })
      .sort((a, b) => b.observedAt.localeCompare(a.observedAt));

    const offset = (query.page - 1) * query.limit;
    const pageObs = allPubObs.slice(offset, offset + query.limit).map((o) => this.toPublicObservation(o));

    return {
      resource: {
        assetRef: asset.assetRef,
        nameEn: asset.nameEn,
        nameTa: asset.nameTa,
        category: asset.category as WaterResourceCategory,
        districtCode: asset.districtCode,
        districtNameEn: asset.districtNameEn,
        districtNameTa: asset.districtNameTa,
        adminJurisdiction: asset.adminJurisdiction,
        lat: asset.lat,
        lng: asset.lng,
        coordinateStatus: asset.coordinateStatus,
        capacityValue: asset.capacityValue,
        capacityUnit: asset.capacityUnit,
        dataOrigin: asset.dataSource,
        sourceProvider: asset.sourceProvider ?? null,
        sourceReference: asset.sourceReference ?? null,
        verifiedAt: asset.verifiedAt!,
        publishedAt: asset.publishedAt!,
        latestObservation: allPubObs[0] ? this.toPublicObservation(allPubObs[0]) : null,
      },
      observations: pageObs,
      totalObservations: allPubObs.length,
      page: query.page,
      limit: query.limit,
    };
  }

  async getPublicDistrictWaterSummary(): Promise<{
    persistenceMode: 'POSTGRES' | 'IN_MEMORY_DEMO' | 'UNCONFIGURED';
    districts: Array<{
      districtCode: string;
      districtNameEn: string;
      districtNameTa: string;
      publishedResourceCount: number;
      byCategory: Record<WaterResourceCategory, number>;
    }>;
  }> {
    const mode = this.repository.mode;
    const all = mode === 'UNCONFIGURED' ? [] : await this.repository.listAll();
    const published = all.filter(
      (a) =>
        isWaterResourceCategory(a.category) &&
        isEligibleForPublicExposure({
          isActive: a.isActive ?? true,
          dataOrigin: a.dataSource,
          verificationStatus: a.verificationStatus ?? 'UNVERIFIED',
          publicationStatus: a.publicationStatus ?? 'DRAFT',
        }),
    );

    const districts = TN_DISTRICTS_REFERENCE.map((d) => {
      const matched = published.filter(
        (a) => a.districtCode.toUpperCase() === d.code.toUpperCase(),
      );
      const byCategory = WATER_RESOURCE_CATEGORIES.reduce(
        (acc, c) => {
          acc[c] = 0;
          return acc;
        },
        {} as Record<WaterResourceCategory, number>,
      );
      for (const m of matched) {
        if (isWaterResourceCategory(m.category)) byCategory[m.category] += 1;
      }
      return {
        districtCode: d.code,
        districtNameEn: d.nameEn,
        districtNameTa: d.nameTa,
        publishedResourceCount: matched.length,
        byCategory,
      };
    });

    return { persistenceMode: mode, districts };
  }
}
