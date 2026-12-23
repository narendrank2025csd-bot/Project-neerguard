import crypto from 'node:crypto';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type {
  ObservationMethod,
  UserRole,
  VerificationStatus,
} from '../../../shared/enums.ts';
import {
  computeStoragePct,
  type CapacityUnit,
  type IncidentLinkType,
  type InfrastructureAssetDto,
  type InfrastructureCategory,
  type InfrastructureDataSource,
  type InfrastructureHealthStatus,
  type InfrastructureIncidentLinkDto,
  type InfrastructureInspectionDto,
  type InfrastructureMaintenanceDto,
  type InfrastructureMaintenanceStatus,
  type InfrastructureOperationalStatus,
  type InfrastructureStatusHistoryDto,
  type InfrastructureTechnicalSpecs,
  type ReservoirDataQuality,
  type ReservoirObservationDto,
} from '../../../shared/infrastructure-intelligence.ts';
import type {
  WaterMeasurementType,
  WaterPublicationStatus,
  WaterResourceObservationDto,
  WaterResourcePublicationEventDto,
  WaterWorkflowAction,
} from '../../../shared/water-resources.ts';
import { AppError } from '../../middleware/error-handler.ts';
import { wrapDatabaseError } from '../errors.ts';
import type { NeerguardDatabase } from '../index.ts';
import {
  infrastructureIncidentLinks,
  infrastructureInspections,
  infrastructureMaintenanceRecords,
  infrastructureRegistryAssets,
  infrastructureStatusHistory,
  reservoirObservations,
  waterResourceObservations,
  waterResourcePublicationHistory,
} from '../schema/infrastructure-intelligence.ts';

export interface CreateInfrastructureAssetPayload {
  assetRef: string;
  nameEn: string;
  nameTa: string;
  category: InfrastructureCategory;
  districtId: string;
  districtCode: string;
  districtNameEn: string;
  districtNameTa: string;
  adminJurisdiction: string;
  lat: number | null;
  lng: number | null;
  operationalStatus: InfrastructureOperationalStatus;
  conditionStatus: InfrastructureHealthStatus;
  maintenanceStatus: InfrastructureMaintenanceStatus;
  installationDate: string | null;
  capacityValue: number | null;
  capacityUnit: CapacityUnit | null;
  dataSource: InfrastructureDataSource;
  sourceProvider?: string | null;
  sourceReference?: string | null;
  technicalSpecs: InfrastructureTechnicalSpecs;
  actorUserId: string;
  actorRole: UserRole;
  createdAt: string;
}

export interface UpdateInfrastructureAssetPayload {
  assetId: string;
  expectedVersion: number;
  nameEn?: string;
  nameTa?: string;
  adminJurisdiction?: string;
  lat?: number | null;
  lng?: number | null;
  installationDate?: string | null;
  capacityValue?: number | null;
  capacityUnit?: CapacityUnit | null;
  maintenanceStatus?: InfrastructureMaintenanceStatus;
  dataSource?: InfrastructureDataSource;
  sourceProvider?: string | null;
  sourceReference?: string | null;
  technicalSpecs?: InfrastructureTechnicalSpecs;
  updatedAt: string;
}

export interface UpdateInfrastructureStatusPayload {
  assetId: string;
  expectedVersion: number;
  previousOperationalStatus: InfrastructureOperationalStatus;
  previousConditionStatus: InfrastructureHealthStatus;
  operationalStatus: InfrastructureOperationalStatus;
  conditionStatus: InfrastructureHealthStatus;
  maintenanceStatus?: InfrastructureMaintenanceStatus;
  reason: string;
  actorUserId: string;
  actorRole: UserRole;
  changedAt: string;
}

export interface AddInspectionPayload {
  assetId: string;
  inspectionDate: string;
  conditionObserved: InfrastructureHealthStatus;
  findings: string;
  recommendedAction: string;
  recordedByUserId: string;
  recordedByRole: UserRole;
  dataSource: InfrastructureDataSource;
  recordedAt: string;
}

export interface AddMaintenancePayload {
  assetId: string;
  maintenanceType: InfrastructureMaintenanceDto['maintenanceType'];
  description: string;
  maintenanceStatus: InfrastructureMaintenanceStatus;
  scheduledDate: string;
  completedDate: string | null;
  remarks: string | null;
  recordedByUserId: string;
  recordedByRole: UserRole;
  recordedAt: string;
}

export interface AddReservoirObservationPayload {
  assetId: string;
  recordedAt: string;
  storageCapacityMcm: number | null;
  storedVolumeMcm: number;
  storagePct: number | null;
  waterLevelM: number | null;
  inflowMld: number | null;
  outflowMld: number | null;
  dataQuality: ReservoirDataQuality;
  dataSource: InfrastructureDataSource;
  recordedByUserId: string;
  sourceId?: string | null;
  sourceName?: string | null;
  observationMethod?: ObservationMethod;
  ingestedAt?: string;
  verificationStatus?: VerificationStatus;
}

export interface LinkIncidentPayload {
  assetId: string;
  incidentType: IncidentLinkType;
  incidentRef: string;
  note: string | null;
  linkedByUserId: string;
  linkedByRole: UserRole;
  linkedAt: string;
}

export interface SetAssetActivePayload {
  assetId: string;
  assetRef: string;
  expectedVersion: number;
  isActive: boolean;
  reason: string;
  actorUserId: string;
  actorRole: UserRole;
  changedAt: string;
}

export interface AddWaterObservationPayload {
  assetId: string;
  assetRef: string;
  measurementType: WaterMeasurementType;
  value: number;
  unit: string;
  observedAt: string;
  dataOrigin: InfrastructureDataSource;
  sourceProvider: string | null;
  sourceReference: string | null;
  collectionMethod: ObservationMethod;
  recordedByUserId: string;
  recordedByRole: UserRole;
  importBatchRef: string | null;
  verificationStatus: VerificationStatus;
  supersedesObservationId: string | null;
  correctionReason: string | null;
  recordedAt: string;
}

export interface VerifyWorkflowPayload {
  decision: 'VERIFIED' | 'REJECTED';
  note: string | null;
  actorUserId: string;
  actorRole: UserRole;
  verifiedAt: string;
}

export interface PublishWorkflowPayload {
  note: string | null;
  actorUserId: string;
  actorRole: UserRole;
  changedAt: string;
}

export interface InfrastructureRepository {
  readonly mode: 'POSTGRES' | 'IN_MEMORY_DEMO' | 'UNCONFIGURED';
  listAll(): Promise<InfrastructureAssetDto[]>;
  findByRef(assetRef: string): Promise<InfrastructureAssetDto | null>;
  findObservationById(
    observationId: string,
  ): Promise<{ asset: InfrastructureAssetDto; observation: WaterResourceObservationDto } | null>;
  create(payload: CreateInfrastructureAssetPayload): Promise<InfrastructureAssetDto>;
  update(payload: UpdateInfrastructureAssetPayload): Promise<InfrastructureAssetDto>;
  updateStatus(payload: UpdateInfrastructureStatusPayload): Promise<InfrastructureAssetDto>;
  setAssetActive(payload: SetAssetActivePayload): Promise<InfrastructureAssetDto>;
  addInspection(payload: AddInspectionPayload): Promise<InfrastructureAssetDto>;
  addMaintenance(payload: AddMaintenancePayload): Promise<InfrastructureAssetDto>;
  addReservoirObservation(payload: AddReservoirObservationPayload): Promise<InfrastructureAssetDto>;
  addWaterObservation(payload: AddWaterObservationPayload): Promise<{
    asset: InfrastructureAssetDto;
    observation: WaterResourceObservationDto;
  }>;
  verifyWaterObservation(
    observationId: string,
    payload: VerifyWorkflowPayload,
  ): Promise<{ asset: InfrastructureAssetDto; observation: WaterResourceObservationDto }>;
  publishWaterObservation(
    observationId: string,
    payload: PublishWorkflowPayload,
  ): Promise<{ asset: InfrastructureAssetDto; observation: WaterResourceObservationDto }>;
  unpublishWaterObservation(
    observationId: string,
    payload: PublishWorkflowPayload,
  ): Promise<{ asset: InfrastructureAssetDto; observation: WaterResourceObservationDto }>;
  verifyAsset(assetId: string, payload: VerifyWorkflowPayload): Promise<InfrastructureAssetDto>;
  publishAsset(assetId: string, payload: PublishWorkflowPayload): Promise<InfrastructureAssetDto>;
  unpublishAsset(assetId: string, payload: PublishWorkflowPayload): Promise<InfrastructureAssetDto>;
  linkIncident(payload: LinkIncidentPayload): Promise<InfrastructureAssetDto>;
  unlinkIncident(assetId: string, linkId: string): Promise<InfrastructureAssetDto>;
}

/**
 * Explicit fail-closed repository used when PostgreSQL is unavailable and
 * ENABLE_IN_MEMORY_DEMO is not explicitly enabled in non-production environments.
 */
export function createUnconfiguredInfrastructureRepository(): InfrastructureRepository {
  const unavailable = () =>
    new AppError(
      503,
      'DATABASE_NOT_CONFIGURED',
      'PostgreSQL is not configured in this environment. Infrastructure registry and reservoir records require a live database connection.',
    );

  return {
    mode: 'UNCONFIGURED',
    async listAll() {
      throw unavailable();
    },
    async findByRef() {
      throw unavailable();
    },
    async findObservationById() {
      throw unavailable();
    },
    async create() {
      throw unavailable();
    },
    async update() {
      throw unavailable();
    },
    async updateStatus() {
      throw unavailable();
    },
    async setAssetActive() {
      throw unavailable();
    },
    async addInspection() {
      throw unavailable();
    },
    async addMaintenance() {
      throw unavailable();
    },
    async addReservoirObservation() {
      throw unavailable();
    },
    async addWaterObservation() {
      throw unavailable();
    },
    async verifyWaterObservation() {
      throw unavailable();
    },
    async publishWaterObservation() {
      throw unavailable();
    },
    async unpublishWaterObservation() {
      throw unavailable();
    },
    async verifyAsset() {
      throw unavailable();
    },
    async publishAsset() {
      throw unavailable();
    },
    async unpublishAsset() {
      throw unavailable();
    },
    async linkIncident() {
      throw unavailable();
    },
    async unlinkIncident() {
      throw unavailable();
    },
  };
}

function cloneAsset(asset: InfrastructureAssetDto): InfrastructureAssetDto {
  return {
    ...asset,
    technicalSpecs: { ...asset.technicalSpecs },
    inspections: asset.inspections.map((i) => ({ ...i })),
    maintenanceRecords: asset.maintenanceRecords.map((m) => ({ ...m })),
    reservoirObservations: asset.reservoirObservations.map((r) => ({ ...r })),
    waterObservations: (asset.waterObservations ?? []).map((o) => ({ ...o })),
    publicationHistory: (asset.publicationHistory ?? []).map((e) => ({ ...e })),
    statusHistory: asset.statusHistory.map((h) => ({ ...h })),
    incidentLinks: asset.incidentLinks.map((l) => ({ ...l })),
  };
}

/**
 * Deterministic in-memory repository used when PostgreSQL is unconfigured.
 * Every seeded record is explicitly marked `SYNTHETIC_DEMO` with schematic
 * Tamil Nadu bounding-box coordinates — never represented as verified government records.
 */
export function createInMemoryInfrastructureRepository(
  initialAssets: InfrastructureAssetDto[],
): InfrastructureRepository {
  const store: InfrastructureAssetDto[] = initialAssets.map(cloneAsset);

  const findMutableOrThrow = (assetId: string): InfrastructureAssetDto => {
    const found = store.find((a) => a.id === assetId);
    if (!found) {
      throw new AppError(404, 'ASSET_NOT_FOUND', 'Infrastructure asset not found.');
    }
    return found;
  };

  const assertVersion = (asset: InfrastructureAssetDto, expectedVersion: number) => {
    if (asset.rowVersion !== expectedVersion) {
      throw new AppError(
        409,
        'VERSION_CONFLICT',
        'This asset was modified by another officer. Refresh and retry.',
      );
    }
  };

  return {
    mode: 'IN_MEMORY_DEMO',

    async listAll() {
      return store.map(cloneAsset);
    },

    async findByRef(assetRef: string) {
      const normalized = assetRef.trim().toUpperCase();
      const found = store.find((a) => a.assetRef.toUpperCase() === normalized);
      return found ? cloneAsset(found) : null;
    },

    async findObservationById(observationId: string) {
      for (const asset of store) {
        const found = (asset.waterObservations ?? []).find((o) => o.id === observationId);
        if (found) {
          return { asset: cloneAsset(asset), observation: { ...found } };
        }
      }
      return null;
    },

    async create(payload) {
      const dup = store.find((a) => a.assetRef.toUpperCase() === payload.assetRef.toUpperCase());
      if (dup) {
        throw new AppError(
          409,
          'DUPLICATE_ASSET_REF',
          `An infrastructure asset with reference ${payload.assetRef} already exists.`,
        );
      }

      const newAsset: InfrastructureAssetDto = {
        id: crypto.randomUUID(),
        assetRef: payload.assetRef.toUpperCase(),
        nameEn: payload.nameEn,
        nameTa: payload.nameTa,
        category: payload.category,
        districtId: payload.districtId,
        districtCode: payload.districtCode,
        districtNameEn: payload.districtNameEn,
        districtNameTa: payload.districtNameTa,
        adminJurisdiction: payload.adminJurisdiction,
        lat: payload.lat,
        lng: payload.lng,
        coordinateStatus: payload.lat !== null && payload.lng !== null ? 'MAPPED' : 'UNMAPPED',
        operationalStatus: payload.operationalStatus,
        conditionStatus: payload.conditionStatus,
        maintenanceStatus: payload.maintenanceStatus,
        installationDate: payload.installationDate,
        capacityValue: payload.capacityValue,
        capacityUnit: payload.capacityUnit,
        lastInspectionAt: null,
        dataSource: payload.dataSource,
        sourceProvider: payload.sourceProvider ?? null,
        sourceReference: payload.sourceReference ?? null,
        registeredByUserId: payload.actorUserId,
        isActive: true,
        verificationStatus: 'UNVERIFIED',
        verifiedByUserId: null,
        verifiedAt: null,
        verificationNote: null,
        publicationStatus: 'DRAFT',
        publishedByUserId: null,
        publishedAt: null,
        unpublishedByUserId: null,
        unpublishedAt: null,
        publicationNote: null,
        technicalSpecs: { ...payload.technicalSpecs },
        rowVersion: 1,
        createdAt: payload.createdAt,
        updatedAt: payload.createdAt,
        inspections: [],
        maintenanceRecords: [],
        reservoirObservations: [],
        waterObservations: [],
        publicationHistory: [],
        statusHistory: [
          {
            id: crypto.randomUUID(),
            previousOperationalStatus: null,
            newOperationalStatus: payload.operationalStatus,
            previousConditionStatus: null,
            newConditionStatus: payload.conditionStatus,
            reason: 'Initial asset registration',
            actorUserId: payload.actorUserId,
            actorRole: payload.actorRole,
            changedAt: payload.createdAt,
          },
        ],
        incidentLinks: [],
      };
      store.unshift(newAsset);
      return cloneAsset(newAsset);
    },

    async update(payload) {
      const asset = findMutableOrThrow(payload.assetId);
      assertVersion(asset, payload.expectedVersion);

      if (payload.nameEn !== undefined) asset.nameEn = payload.nameEn;
      if (payload.nameTa !== undefined) asset.nameTa = payload.nameTa;
      if (payload.adminJurisdiction !== undefined) {
        asset.adminJurisdiction = payload.adminJurisdiction;
      }
      if (payload.lat !== undefined) asset.lat = payload.lat;
      if (payload.lng !== undefined) asset.lng = payload.lng;
      asset.coordinateStatus = asset.lat !== null && asset.lng !== null ? 'MAPPED' : 'UNMAPPED';
      if (payload.installationDate !== undefined) asset.installationDate = payload.installationDate;
      if (payload.capacityValue !== undefined) asset.capacityValue = payload.capacityValue;
      if (payload.capacityUnit !== undefined) asset.capacityUnit = payload.capacityUnit;
      if (payload.maintenanceStatus !== undefined) {
        asset.maintenanceStatus = payload.maintenanceStatus;
      }
      if (payload.dataSource !== undefined) asset.dataSource = payload.dataSource;
      if (payload.sourceProvider !== undefined) asset.sourceProvider = payload.sourceProvider;
      if (payload.sourceReference !== undefined) asset.sourceReference = payload.sourceReference;
      if (payload.technicalSpecs !== undefined) {
        asset.technicalSpecs = { ...asset.technicalSpecs, ...payload.technicalSpecs };
      }
      asset.rowVersion += 1;
      asset.updatedAt = payload.updatedAt;
      return cloneAsset(asset);
    },

    async updateStatus(payload) {
      const asset = findMutableOrThrow(payload.assetId);
      assertVersion(asset, payload.expectedVersion);

      asset.operationalStatus = payload.operationalStatus;
      asset.conditionStatus = payload.conditionStatus;
      if (payload.maintenanceStatus) asset.maintenanceStatus = payload.maintenanceStatus;
      asset.rowVersion += 1;
      asset.updatedAt = payload.changedAt;
      (asset.statusHistory as InfrastructureStatusHistoryDto[]).unshift({
        id: crypto.randomUUID(),
        previousOperationalStatus: payload.previousOperationalStatus,
        newOperationalStatus: payload.operationalStatus,
        previousConditionStatus: payload.previousConditionStatus,
        newConditionStatus: payload.conditionStatus,
        reason: payload.reason,
        actorUserId: payload.actorUserId,
        actorRole: payload.actorRole,
        changedAt: payload.changedAt,
      });
      return cloneAsset(asset);
    },

    async setAssetActive(payload) {
      const asset = findMutableOrThrow(payload.assetId);
      assertVersion(asset, payload.expectedVersion);
      asset.isActive = payload.isActive;
      asset.rowVersion += 1;
      asset.updatedAt = payload.changedAt;
      if (!asset.publicationHistory) asset.publicationHistory = [];
      (asset.publicationHistory as WaterResourcePublicationEventDto[]).unshift({
        id: crypto.randomUUID(),
        entityType: 'RESOURCE',
        entityId: asset.id,
        assetRef: asset.assetRef,
        action: payload.isActive ? 'ACTIVATED' : 'DEACTIVATED',
        previousVerificationStatus: asset.verificationStatus ?? 'UNVERIFIED',
        newVerificationStatus: asset.verificationStatus ?? 'UNVERIFIED',
        previousPublicationStatus: asset.publicationStatus ?? 'DRAFT',
        newPublicationStatus: asset.publicationStatus ?? 'DRAFT',
        note: payload.reason,
        actorUserId: payload.actorUserId,
        actorRole: payload.actorRole,
        createdAt: payload.changedAt,
      });
      (asset.statusHistory as InfrastructureStatusHistoryDto[]).unshift({
        id: crypto.randomUUID(),
        previousOperationalStatus: asset.operationalStatus,
        newOperationalStatus: asset.operationalStatus,
        previousConditionStatus: asset.conditionStatus,
        newConditionStatus: asset.conditionStatus,
        reason: `${payload.isActive ? 'Resource activated' : 'Resource deactivated'}: ${payload.reason}`,
        actorUserId: payload.actorUserId,
        actorRole: payload.actorRole,
        changedAt: payload.changedAt,
      });
      return cloneAsset(asset);
    },

    async addInspection(payload) {
      const asset = findMutableOrThrow(payload.assetId);
      const prevCondition = asset.conditionStatus;
      (asset.inspections as InfrastructureInspectionDto[]).unshift({
        id: crypto.randomUUID(),
        inspectionDate: payload.inspectionDate,
        conditionObserved: payload.conditionObserved,
        findings: payload.findings,
        recommendedAction: payload.recommendedAction,
        recordedByUserId: payload.recordedByUserId,
        recordedByRole: payload.recordedByRole,
        dataSource: payload.dataSource,
        recordedAt: payload.recordedAt,
      });
      asset.lastInspectionAt = payload.recordedAt;
      asset.conditionStatus = payload.conditionObserved;
      asset.updatedAt = payload.recordedAt;
      asset.rowVersion += 1;
      if (prevCondition !== payload.conditionObserved) {
        (asset.statusHistory as InfrastructureStatusHistoryDto[]).unshift({
          id: crypto.randomUUID(),
          previousOperationalStatus: asset.operationalStatus,
          newOperationalStatus: asset.operationalStatus,
          previousConditionStatus: prevCondition,
          newConditionStatus: payload.conditionObserved,
          reason: `Inspection recorded (${payload.inspectionDate})`,
          actorUserId: payload.recordedByUserId,
          actorRole: payload.recordedByRole,
          changedAt: payload.recordedAt,
        });
      }
      return cloneAsset(asset);
    },

    async addMaintenance(payload) {
      const asset = findMutableOrThrow(payload.assetId);
      (asset.maintenanceRecords as InfrastructureMaintenanceDto[]).unshift({
        id: crypto.randomUUID(),
        maintenanceType: payload.maintenanceType,
        description: payload.description,
        maintenanceStatus: payload.maintenanceStatus,
        scheduledDate: payload.scheduledDate,
        completedDate: payload.completedDate,
        remarks: payload.remarks,
        recordedByUserId: payload.recordedByUserId,
        recordedByRole: payload.recordedByRole,
        recordedAt: payload.recordedAt,
      });
      asset.maintenanceStatus = payload.maintenanceStatus;
      asset.updatedAt = payload.recordedAt;
      asset.rowVersion += 1;
      return cloneAsset(asset);
    },

    async addReservoirObservation(payload) {
      const asset = findMutableOrThrow(payload.assetId);
      const storagePct =
        payload.storagePct ??
        computeStoragePct(payload.storedVolumeMcm, payload.storageCapacityMcm);
      (asset.reservoirObservations as ReservoirObservationDto[]).push({
        id: crypto.randomUUID(),
        recordedAt: payload.recordedAt,
        storageCapacityMcm: payload.storageCapacityMcm,
        storedVolumeMcm: payload.storedVolumeMcm,
        storagePct,
        waterLevelM: payload.waterLevelM,
        inflowMld: payload.inflowMld,
        outflowMld: payload.outflowMld,
        dataQuality: payload.dataQuality,
        dataSource: payload.dataSource,
        recordedByUserId: payload.recordedByUserId,
        sourceId: payload.sourceId ?? null,
        sourceName: payload.sourceName ?? null,
        observationMethod: payload.observationMethod ?? 'UNKNOWN',
        ingestedAt: payload.ingestedAt ?? new Date().toISOString(),
        verificationStatus: payload.verificationStatus ?? 'UNVERIFIED',
      });
      (asset.reservoirObservations as ReservoirObservationDto[]).sort((a, b) =>
        a.recordedAt.localeCompare(b.recordedAt),
      );
      asset.updatedAt = new Date().toISOString();
      asset.rowVersion += 1;
      return cloneAsset(asset);
    },

    async addWaterObservation(payload) {
      const asset = findMutableOrThrow(payload.assetId);
      if (!asset.waterObservations) asset.waterObservations = [];
      if (!asset.publicationHistory) asset.publicationHistory = [];
      const obs: WaterResourceObservationDto = {
        id: crypto.randomUUID(),
        assetId: asset.id,
        assetRef: asset.assetRef,
        measurementType: payload.measurementType,
        value: payload.value,
        unit: payload.unit,
        observedAt: payload.observedAt,
        dataOrigin: payload.dataOrigin,
        sourceProvider: payload.sourceProvider,
        sourceReference: payload.sourceReference,
        collectionMethod: payload.collectionMethod,
        recordedByUserId: payload.recordedByUserId,
        recordedByRole: payload.recordedByRole,
        importBatchRef: payload.importBatchRef,
        verificationStatus: payload.verificationStatus,
        verifiedByUserId: null,
        verifiedByRole: null,
        verifiedAt: null,
        verificationNote: null,
        publicationStatus: 'DRAFT',
        publishedByUserId: null,
        publishedByRole: null,
        publishedAt: null,
        unpublishedAt: null,
        unpublishedByUserId: null,
        publicationNote: null,
        supersedesObservationId: payload.supersedesObservationId,
        correctionReason: payload.correctionReason,
        recordedAt: payload.recordedAt,
        updatedAt: payload.recordedAt,
      };
      (asset.waterObservations as WaterResourceObservationDto[]).unshift(obs);
      (asset.waterObservations as WaterResourceObservationDto[]).sort((a, b) =>
        b.observedAt.localeCompare(a.observedAt),
      );
      (asset.publicationHistory as WaterResourcePublicationEventDto[]).unshift({
        id: crypto.randomUUID(),
        entityType: 'OBSERVATION',
        entityId: obs.id,
        assetRef: asset.assetRef,
        action: payload.supersedesObservationId ? 'CORRECTION_SUBMITTED' : 'SUBMITTED',
        previousVerificationStatus: null,
        newVerificationStatus: obs.verificationStatus,
        previousPublicationStatus: null,
        newPublicationStatus: 'DRAFT',
        note: payload.correctionReason ?? payload.sourceReference ?? null,
        actorUserId: payload.recordedByUserId,
        actorRole: payload.recordedByRole,
        createdAt: payload.recordedAt,
      });
      asset.updatedAt = payload.recordedAt;
      return { asset: cloneAsset(asset), observation: { ...obs } };
    },

    async verifyWaterObservation(observationId, payload) {
      for (const asset of store) {
        const list = (asset.waterObservations ?? []) as WaterResourceObservationDto[];
        const obs = list.find((o) => o.id === observationId);
        if (obs) {
          const prevVer = obs.verificationStatus;
          obs.verificationStatus = payload.decision;
          obs.verifiedByUserId = payload.actorUserId;
          obs.verifiedByRole = payload.actorRole;
          obs.verifiedAt = payload.verifiedAt;
          obs.verificationNote = payload.note;
          obs.updatedAt = payload.verifiedAt;
          if (!asset.publicationHistory) asset.publicationHistory = [];
          (asset.publicationHistory as WaterResourcePublicationEventDto[]).unshift({
            id: crypto.randomUUID(),
            entityType: 'OBSERVATION',
            entityId: obs.id,
            assetRef: asset.assetRef,
            action: payload.decision === 'VERIFIED' ? 'VERIFIED' : 'REJECTED',
            previousVerificationStatus: prevVer,
            newVerificationStatus: payload.decision,
            previousPublicationStatus: obs.publicationStatus,
            newPublicationStatus: obs.publicationStatus,
            note: payload.note,
            actorUserId: payload.actorUserId,
            actorRole: payload.actorRole,
            createdAt: payload.verifiedAt,
          });
          asset.updatedAt = payload.verifiedAt;
          return { asset: cloneAsset(asset), observation: { ...obs } };
        }
      }
      throw new AppError(404, 'OBSERVATION_NOT_FOUND', 'Water resource observation not found.');
    },

    async publishWaterObservation(observationId, payload) {
      for (const asset of store) {
        const list = (asset.waterObservations ?? []) as WaterResourceObservationDto[];
        const obs = list.find((o) => o.id === observationId);
        if (obs) {
          const prevPub = obs.publicationStatus;
          obs.publicationStatus = 'PUBLISHED';
          obs.publishedByUserId = payload.actorUserId;
          obs.publishedByRole = payload.actorRole;
          obs.publishedAt = payload.changedAt;
          obs.publicationNote = payload.note;
          obs.updatedAt = payload.changedAt;
          if (!asset.publicationHistory) asset.publicationHistory = [];
          (asset.publicationHistory as WaterResourcePublicationEventDto[]).unshift({
            id: crypto.randomUUID(),
            entityType: 'OBSERVATION',
            entityId: obs.id,
            assetRef: asset.assetRef,
            action: 'PUBLISHED',
            previousVerificationStatus: obs.verificationStatus,
            newVerificationStatus: obs.verificationStatus,
            previousPublicationStatus: prevPub,
            newPublicationStatus: 'PUBLISHED',
            note: payload.note,
            actorUserId: payload.actorUserId,
            actorRole: payload.actorRole,
            createdAt: payload.changedAt,
          });
          asset.updatedAt = payload.changedAt;
          return { asset: cloneAsset(asset), observation: { ...obs } };
        }
      }
      throw new AppError(404, 'OBSERVATION_NOT_FOUND', 'Water resource observation not found.');
    },

    async unpublishWaterObservation(observationId, payload) {
      for (const asset of store) {
        const list = (asset.waterObservations ?? []) as WaterResourceObservationDto[];
        const obs = list.find((o) => o.id === observationId);
        if (obs) {
          const prevPub = obs.publicationStatus;
          obs.publicationStatus = 'UNPUBLISHED';
          obs.unpublishedByUserId = payload.actorUserId;
          obs.unpublishedAt = payload.changedAt;
          obs.publicationNote = payload.note;
          obs.updatedAt = payload.changedAt;
          if (!asset.publicationHistory) asset.publicationHistory = [];
          (asset.publicationHistory as WaterResourcePublicationEventDto[]).unshift({
            id: crypto.randomUUID(),
            entityType: 'OBSERVATION',
            entityId: obs.id,
            assetRef: asset.assetRef,
            action: 'UNPUBLISHED',
            previousVerificationStatus: obs.verificationStatus,
            newVerificationStatus: obs.verificationStatus,
            previousPublicationStatus: prevPub,
            newPublicationStatus: 'UNPUBLISHED',
            note: payload.note,
            actorUserId: payload.actorUserId,
            actorRole: payload.actorRole,
            createdAt: payload.changedAt,
          });
          asset.updatedAt = payload.changedAt;
          return { asset: cloneAsset(asset), observation: { ...obs } };
        }
      }
      throw new AppError(404, 'OBSERVATION_NOT_FOUND', 'Water resource observation not found.');
    },

    async verifyAsset(assetId, payload) {
      const asset = findMutableOrThrow(assetId);
      const prevVer = asset.verificationStatus ?? 'UNVERIFIED';
      asset.verificationStatus = payload.decision;
      asset.verifiedByUserId = payload.actorUserId;
      asset.verifiedAt = payload.verifiedAt;
      asset.verificationNote = payload.note;
      asset.rowVersion += 1;
      asset.updatedAt = payload.verifiedAt;
      if (!asset.publicationHistory) asset.publicationHistory = [];
      (asset.publicationHistory as WaterResourcePublicationEventDto[]).unshift({
        id: crypto.randomUUID(),
        entityType: 'RESOURCE',
        entityId: asset.id,
        assetRef: asset.assetRef,
        action: payload.decision === 'VERIFIED' ? 'RESOURCE_VERIFIED' : 'RESOURCE_REJECTED',
        previousVerificationStatus: prevVer,
        newVerificationStatus: payload.decision,
        previousPublicationStatus: asset.publicationStatus ?? 'DRAFT',
        newPublicationStatus: asset.publicationStatus ?? 'DRAFT',
        note: payload.note,
        actorUserId: payload.actorUserId,
        actorRole: payload.actorRole,
        createdAt: payload.verifiedAt,
      });
      return cloneAsset(asset);
    },

    async publishAsset(assetId, payload) {
      const asset = findMutableOrThrow(assetId);
      const prevPub = asset.publicationStatus ?? 'DRAFT';
      asset.publicationStatus = 'PUBLISHED';
      asset.publishedByUserId = payload.actorUserId;
      asset.publishedAt = payload.changedAt;
      asset.publicationNote = payload.note;
      asset.rowVersion += 1;
      asset.updatedAt = payload.changedAt;
      if (!asset.publicationHistory) asset.publicationHistory = [];
      (asset.publicationHistory as WaterResourcePublicationEventDto[]).unshift({
        id: crypto.randomUUID(),
        entityType: 'RESOURCE',
        entityId: asset.id,
        assetRef: asset.assetRef,
        action: 'RESOURCE_PUBLISHED',
        previousVerificationStatus: asset.verificationStatus ?? 'UNVERIFIED',
        newVerificationStatus: asset.verificationStatus ?? 'UNVERIFIED',
        previousPublicationStatus: prevPub,
        newPublicationStatus: 'PUBLISHED',
        note: payload.note,
        actorUserId: payload.actorUserId,
        actorRole: payload.actorRole,
        createdAt: payload.changedAt,
      });
      return cloneAsset(asset);
    },

    async unpublishAsset(assetId, payload) {
      const asset = findMutableOrThrow(assetId);
      const prevPub = asset.publicationStatus ?? 'DRAFT';
      asset.publicationStatus = 'UNPUBLISHED';
      asset.unpublishedByUserId = payload.actorUserId;
      asset.unpublishedAt = payload.changedAt;
      asset.publicationNote = payload.note;
      asset.rowVersion += 1;
      asset.updatedAt = payload.changedAt;
      if (!asset.publicationHistory) asset.publicationHistory = [];
      (asset.publicationHistory as WaterResourcePublicationEventDto[]).unshift({
        id: crypto.randomUUID(),
        entityType: 'RESOURCE',
        entityId: asset.id,
        assetRef: asset.assetRef,
        action: 'RESOURCE_UNPUBLISHED',
        previousVerificationStatus: asset.verificationStatus ?? 'UNVERIFIED',
        newVerificationStatus: asset.verificationStatus ?? 'UNVERIFIED',
        previousPublicationStatus: prevPub,
        newPublicationStatus: 'UNPUBLISHED',
        note: payload.note,
        actorUserId: payload.actorUserId,
        actorRole: payload.actorRole,
        createdAt: payload.changedAt,
      });
      return cloneAsset(asset);
    },

    async linkIncident(payload) {
      const asset = findMutableOrThrow(payload.assetId);
      const normalizedRef = payload.incidentRef.trim().toUpperCase();
      const exists = asset.incidentLinks.some(
        (l) =>
          l.incidentType === payload.incidentType &&
          l.incidentRef.toUpperCase() === normalizedRef,
      );
      if (exists) {
        throw new AppError(
          409,
          'DUPLICATE_LINK',
          `${payload.incidentType} ${normalizedRef} is already linked to this asset.`,
        );
      }
      (asset.incidentLinks as InfrastructureIncidentLinkDto[]).unshift({
        id: crypto.randomUUID(),
        incidentType: payload.incidentType,
        incidentRef: normalizedRef,
        note: payload.note,
        linkedByUserId: payload.linkedByUserId,
        linkedByRole: payload.linkedByRole,
        linkedAt: payload.linkedAt,
      });
      asset.updatedAt = payload.linkedAt;
      return cloneAsset(asset);
    },

    async unlinkIncident(assetId: string, linkId: string) {
      const asset = findMutableOrThrow(assetId);
      const idx = asset.incidentLinks.findIndex((l) => l.id === linkId);
      if (idx === -1) {
        throw new AppError(404, 'LINK_NOT_FOUND', 'Incident link not found.');
      }
      (asset.incidentLinks as InfrastructureIncidentLinkDto[]).splice(idx, 1);
      asset.updatedAt = new Date().toISOString();
      return cloneAsset(asset);
    },
  };
}

type DbExecutor = Pick<NeerguardDatabase, 'select' | 'insert' | 'update' | 'delete' | 'execute'>;
type TransactionFn = <T>(
  work: (tx: DbExecutor) => Promise<T>,
  contextLabel?: string,
) => Promise<T>;

const toNum = (v: string | number | null | undefined): number | null => {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/**
 * Durable PostgreSQL / Drizzle ORM repository for Stage 13 Water Infrastructure Intelligence.
 */
export function createPostgresInfrastructureRepository(
  getDb: () => NeerguardDatabase,
  withTransaction: TransactionFn,
): InfrastructureRepository {
  async function hydrateAssets(
    exec: DbExecutor,
    rows: Array<typeof infrastructureRegistryAssets.$inferSelect>,
  ): Promise<InfrastructureAssetDto[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);

    const [inspections, maintenance, observations, waterObs, pubHistory, history, links] =
      await Promise.all([
        exec
          .select()
          .from(infrastructureInspections)
          .where(inArray(infrastructureInspections.assetId, ids))
          .orderBy(desc(infrastructureInspections.recordedAt)),
        exec
          .select()
          .from(infrastructureMaintenanceRecords)
          .where(inArray(infrastructureMaintenanceRecords.assetId, ids))
          .orderBy(desc(infrastructureMaintenanceRecords.recordedAt)),
        exec
          .select()
          .from(reservoirObservations)
          .where(inArray(reservoirObservations.assetId, ids))
          .orderBy(reservoirObservations.recordedAt),
        exec
          .select()
          .from(waterResourceObservations)
          .where(inArray(waterResourceObservations.assetId, ids))
          .orderBy(desc(waterResourceObservations.observedAt)),
        exec
          .select()
          .from(waterResourcePublicationHistory)
          .where(inArray(waterResourcePublicationHistory.assetId, ids))
          .orderBy(desc(waterResourcePublicationHistory.createdAt)),
        exec
          .select()
          .from(infrastructureStatusHistory)
          .where(inArray(infrastructureStatusHistory.assetId, ids))
          .orderBy(desc(infrastructureStatusHistory.changedAt)),
        exec
          .select()
          .from(infrastructureIncidentLinks)
          .where(inArray(infrastructureIncidentLinks.assetId, ids))
          .orderBy(desc(infrastructureIncidentLinks.linkedAt)),
      ]);

    const groupBy = <T extends { assetId: string }>(list: T[]): Map<string, T[]> => {
      const map = new Map<string, T[]>();
      for (const item of list) {
        const arr = map.get(item.assetId);
        if (arr) arr.push(item);
        else map.set(item.assetId, [item]);
      }
      return map;
    };

    const inspMap = groupBy(inspections);
    const maintMap = groupBy(maintenance);
    const obsMap = groupBy(observations);
    const waterObsMap = groupBy(waterObs);
    const pubHistMap = groupBy(pubHistory);
    const histMap = groupBy(history);
    const linkMap = groupBy(links);

    return rows.map((r) => ({
      id: r.id,
      assetRef: r.assetRef,
      nameEn: r.nameEn,
      nameTa: r.nameTa,
      category: r.category,
      districtId: r.districtId,
      districtCode: r.districtCode,
      districtNameEn: r.districtNameEn,
      districtNameTa: r.districtNameTa,
      adminJurisdiction: r.adminJurisdiction,
      lat: r.lat,
      lng: r.lng,
      coordinateStatus: r.lat !== null && r.lng !== null ? 'MAPPED' : 'UNMAPPED',
      operationalStatus: r.operationalStatus,
      conditionStatus: r.conditionStatus,
      maintenanceStatus: r.maintenanceStatus,
      installationDate: r.installationDate,
      capacityValue: toNum(r.capacityValue),
      capacityUnit: (r.capacityUnit as CapacityUnit | null) ?? null,
      lastInspectionAt: r.lastInspectionAt ? r.lastInspectionAt.toISOString() : null,
      dataSource: r.dataSource,
      sourceProvider: r.sourceProvider ?? null,
      sourceReference: r.sourceReference ?? null,
      registeredByUserId: r.registeredByUserId ?? null,
      isActive: r.isActive,
      verificationStatus: r.verificationStatus,
      verifiedByUserId: r.verifiedByUserId ?? null,
      verifiedAt: r.verifiedAt ? r.verifiedAt.toISOString() : null,
      verificationNote: r.verificationNote ?? null,
      publicationStatus: r.publicationStatus,
      publishedByUserId: r.publishedByUserId ?? null,
      publishedAt: r.publishedAt ? r.publishedAt.toISOString() : null,
      unpublishedByUserId: r.unpublishedByUserId ?? null,
      unpublishedAt: r.unpublishedAt ? r.unpublishedAt.toISOString() : null,
      publicationNote: r.publicationNote ?? null,
      technicalSpecs: r.technicalSpecs ?? {},
      rowVersion: r.rowVersion,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
      inspections: (inspMap.get(r.id) ?? []).map((i) => ({
        id: i.id,
        inspectionDate: i.inspectionDate,
        conditionObserved: i.conditionObserved,
        findings: i.findings,
        recommendedAction: i.recommendedAction,
        recordedByUserId: i.recordedByUserId,
        recordedByRole: i.recordedByRole,
        dataSource: i.dataSource,
        recordedAt: i.recordedAt.toISOString(),
      })),
      maintenanceRecords: (maintMap.get(r.id) ?? []).map((m) => ({
        id: m.id,
        maintenanceType: m.maintenanceType,
        description: m.description,
        maintenanceStatus: m.maintenanceStatus,
        scheduledDate: m.scheduledDate,
        completedDate: m.completedDate,
        remarks: m.remarks,
        recordedByUserId: m.recordedByUserId,
        recordedByRole: m.recordedByRole,
        recordedAt: m.recordedAt.toISOString(),
      })),
      reservoirObservations: (obsMap.get(r.id) ?? []).map((o) => ({
        id: o.id,
        recordedAt: o.recordedAt.toISOString(),
        storageCapacityMcm: toNum(o.storageCapacityMcm),
        storedVolumeMcm: toNum(o.storedVolumeMcm) ?? 0,
        storagePct: toNum(o.storagePct),
        waterLevelM: toNum(o.waterLevelM),
        inflowMld: toNum(o.inflowMld),
        outflowMld: toNum(o.outflowMld),
        dataQuality: o.dataQuality,
        dataSource: o.dataSource,
        recordedByUserId: o.recordedByUserId,
        sourceId: o.sourceId ?? null,
        sourceName: o.sourceName ?? null,
        observationMethod: o.observationMethod,
        ingestedAt: o.ingestedAt.toISOString(),
        verificationStatus: o.verificationStatus,
      })),
      waterObservations: (waterObsMap.get(r.id) ?? []).map((o) => ({
        id: o.id,
        assetId: o.assetId,
        assetRef: r.assetRef,
        measurementType: o.measurementType,
        value: Number(o.value),
        unit: o.unit,
        observedAt: o.observedAt.toISOString(),
        dataOrigin: o.dataOrigin,
        sourceProvider: o.sourceProvider ?? null,
        sourceReference: o.sourceReference ?? null,
        collectionMethod: o.collectionMethod,
        recordedByUserId: o.recordedByUserId,
        recordedByRole: o.recordedByRole,
        importBatchRef: o.importBatchRef ?? null,
        verificationStatus: o.verificationStatus,
        verifiedByUserId: o.verifiedByUserId ?? null,
        verifiedByRole: o.verifiedByRole ?? null,
        verifiedAt: o.verifiedAt ? o.verifiedAt.toISOString() : null,
        verificationNote: o.verificationNote ?? null,
        publicationStatus: o.publicationStatus,
        publishedByUserId: o.publishedByUserId ?? null,
        publishedByRole: o.publishedByRole ?? null,
        publishedAt: o.publishedAt ? o.publishedAt.toISOString() : null,
        unpublishedAt: o.unpublishedAt ? o.unpublishedAt.toISOString() : null,
        unpublishedByUserId: o.unpublishedByUserId ?? null,
        publicationNote: o.publicationNote ?? null,
        supersedesObservationId: o.supersedesObservationId ?? null,
        correctionReason: o.correctionReason ?? null,
        recordedAt: o.recordedAt.toISOString(),
        updatedAt: o.updatedAt.toISOString(),
      })),
      publicationHistory: (pubHistMap.get(r.id) ?? []).map((e) => ({
        id: e.id,
        entityType: e.entityType as 'RESOURCE' | 'OBSERVATION',
        entityId: e.entityId,
        assetRef: e.assetRef,
        action: e.action as WaterWorkflowAction,
        previousVerificationStatus: e.previousVerificationStatus ?? null,
        newVerificationStatus: e.newVerificationStatus ?? null,
        previousPublicationStatus: (e.previousPublicationStatus as WaterPublicationStatus) ?? null,
        newPublicationStatus: (e.newPublicationStatus as WaterPublicationStatus) ?? null,
        note: e.note ?? null,
        actorUserId: e.actorUserId,
        actorRole: e.actorRole as WaterResourcePublicationEventDto['actorRole'],
        createdAt: e.createdAt.toISOString(),
      })),
      statusHistory: (histMap.get(r.id) ?? []).map((h) => ({
        id: h.id,
        previousOperationalStatus: h.previousOperationalStatus,
        newOperationalStatus: h.newOperationalStatus,
        previousConditionStatus: h.previousConditionStatus,
        newConditionStatus: h.newConditionStatus,
        reason: h.reason,
        actorUserId: h.actorUserId,
        actorRole: h.actorRole as InfrastructureStatusHistoryDto['actorRole'],
        changedAt: h.changedAt.toISOString(),
      })),
      incidentLinks: (linkMap.get(r.id) ?? []).map((l) => ({
        id: l.id,
        incidentType: l.incidentType,
        incidentRef: l.incidentRef,
        note: l.note,
        linkedByUserId: l.linkedByUserId,
        linkedByRole: l.linkedByRole,
        linkedAt: l.linkedAt.toISOString(),
      })),
    }));
  }

  async function loadById(exec: DbExecutor, id: string): Promise<InfrastructureAssetDto> {
    const rows = await exec
      .select()
      .from(infrastructureRegistryAssets)
      .where(eq(infrastructureRegistryAssets.id, id))
      .limit(1);
    if (rows.length === 0) {
      throw new AppError(404, 'ASSET_NOT_FOUND', 'Infrastructure asset not found.');
    }
    const [hydrated] = await hydrateAssets(exec, rows);
    return hydrated;
  }

  function assertOptimisticLock(rows: Array<{ id: string }>): void {
    if (rows.length === 0) {
      throw new AppError(
        409,
        'VERSION_CONFLICT',
        'This asset was modified by another officer. Refresh and retry.',
      );
    }
  }

  return {
    mode: 'POSTGRES',

    async listAll() {
      try {
        const db = getDb();
        const rows = await db
          .select()
          .from(infrastructureRegistryAssets)
          .orderBy(desc(infrastructureRegistryAssets.updatedAt))
          .limit(500);
        return await hydrateAssets(db, rows);
      } catch (err) {
        throw wrapDatabaseError(err, 'list infrastructure assets');
      }
    },

    async findByRef(assetRef: string) {
      try {
        const normalized = assetRef.trim().toUpperCase();
        const db = getDb();
        const rows = await db
          .select()
          .from(infrastructureRegistryAssets)
          .where(sql`UPPER(${infrastructureRegistryAssets.assetRef}) = ${normalized}`)
          .limit(1);
        if (rows.length === 0) return null;
        const [hydrated] = await hydrateAssets(db, rows);
        return hydrated;
      } catch (err) {
        throw wrapDatabaseError(err, 'find infrastructure asset');
      }
    },

    async findObservationById(observationId: string) {
      try {
        const db = getDb();
        const [row] = await db
          .select()
          .from(waterResourceObservations)
          .where(eq(waterResourceObservations.id, observationId))
          .limit(1);
        if (!row) return null;
        const asset = await loadById(db, row.assetId);
        const obs = (asset.waterObservations ?? []).find((o) => o.id === row.id);
        if (!obs) return null;
        return { asset, observation: obs };
      } catch (err) {
        throw wrapDatabaseError(err, 'find water observation');
      }
    },

    async create(payload) {
      return await withTransaction(async (tx) => {
        const createdAt = new Date(payload.createdAt);
        const [inserted] = await tx
          .insert(infrastructureRegistryAssets)
          .values({
            assetRef: payload.assetRef.toUpperCase(),
            nameEn: payload.nameEn,
            nameTa: payload.nameTa,
            category: payload.category,
            districtId: payload.districtId,
            districtCode: payload.districtCode,
            districtNameEn: payload.districtNameEn,
            districtNameTa: payload.districtNameTa,
            adminJurisdiction: payload.adminJurisdiction,
            lat: payload.lat,
            lng: payload.lng,
            operationalStatus: payload.operationalStatus,
            conditionStatus: payload.conditionStatus,
            maintenanceStatus: payload.maintenanceStatus,
            installationDate: payload.installationDate,
            capacityValue: payload.capacityValue != null ? String(payload.capacityValue) : null,
            capacityUnit: payload.capacityUnit,
            dataSource: payload.dataSource,
            sourceProvider: payload.sourceProvider ?? null,
            sourceReference: payload.sourceReference ?? null,
            registeredByUserId: payload.actorUserId,
            isActive: true,
            verificationStatus: 'UNVERIFIED',
            publicationStatus: 'DRAFT',
            technicalSpecs: payload.technicalSpecs,
            rowVersion: 1,
            createdAt,
            updatedAt: createdAt,
          })
          .returning();

        await tx.insert(infrastructureStatusHistory).values({
          assetId: inserted.id,
          previousOperationalStatus: null,
          newOperationalStatus: payload.operationalStatus,
          previousConditionStatus: null,
          newConditionStatus: payload.conditionStatus,
          reason: 'Initial asset registration',
          actorUserId: payload.actorUserId,
          actorRole: payload.actorRole,
          changedAt: createdAt,
        });

        return await loadById(tx, inserted.id);
      }, 'create infrastructure asset');
    },

    async update(payload) {
      return await withTransaction(async (tx) => {
        const now = new Date(payload.updatedAt);
        const patch: Record<string, unknown> = {
          rowVersion: sql`${infrastructureRegistryAssets.rowVersion} + 1`,
          updatedAt: now,
        };
        if (payload.nameEn !== undefined) patch.nameEn = payload.nameEn;
        if (payload.nameTa !== undefined) patch.nameTa = payload.nameTa;
        if (payload.adminJurisdiction !== undefined) {
          patch.adminJurisdiction = payload.adminJurisdiction;
        }
        if (payload.lat !== undefined) patch.lat = payload.lat;
        if (payload.lng !== undefined) patch.lng = payload.lng;
        if (payload.installationDate !== undefined) patch.installationDate = payload.installationDate;
        if (payload.capacityValue !== undefined) {
          patch.capacityValue = payload.capacityValue != null ? String(payload.capacityValue) : null;
        }
        if (payload.capacityUnit !== undefined) patch.capacityUnit = payload.capacityUnit;
        if (payload.maintenanceStatus !== undefined) patch.maintenanceStatus = payload.maintenanceStatus;
        if (payload.dataSource !== undefined) patch.dataSource = payload.dataSource;
        if (payload.sourceProvider !== undefined) patch.sourceProvider = payload.sourceProvider;
        if (payload.sourceReference !== undefined) patch.sourceReference = payload.sourceReference;
        if (payload.technicalSpecs !== undefined) patch.technicalSpecs = payload.technicalSpecs;

        const updated = await tx
          .update(infrastructureRegistryAssets)
          .set(patch)
          .where(
            and(
              eq(infrastructureRegistryAssets.id, payload.assetId),
              eq(infrastructureRegistryAssets.rowVersion, payload.expectedVersion),
            ),
          )
          .returning({ id: infrastructureRegistryAssets.id });
        assertOptimisticLock(updated);
        return await loadById(tx, payload.assetId);
      }, 'update infrastructure asset');
    },

    async updateStatus(payload) {
      return await withTransaction(async (tx) => {
        const now = new Date(payload.changedAt);
        const updated = await tx
          .update(infrastructureRegistryAssets)
          .set({
            operationalStatus: payload.operationalStatus,
            conditionStatus: payload.conditionStatus,
            ...(payload.maintenanceStatus ? { maintenanceStatus: payload.maintenanceStatus } : {}),
            rowVersion: sql`${infrastructureRegistryAssets.rowVersion} + 1`,
            updatedAt: now,
          })
          .where(
            and(
              eq(infrastructureRegistryAssets.id, payload.assetId),
              eq(infrastructureRegistryAssets.rowVersion, payload.expectedVersion),
            ),
          )
          .returning({ id: infrastructureRegistryAssets.id });
        assertOptimisticLock(updated);

        await tx.insert(infrastructureStatusHistory).values({
          assetId: payload.assetId,
          previousOperationalStatus: payload.previousOperationalStatus,
          newOperationalStatus: payload.operationalStatus,
          previousConditionStatus: payload.previousConditionStatus,
          newConditionStatus: payload.conditionStatus,
          reason: payload.reason,
          actorUserId: payload.actorUserId,
          actorRole: payload.actorRole,
          changedAt: now,
        });

        return await loadById(tx, payload.assetId);
      }, 'update infrastructure asset status');
    },

    async setAssetActive(payload) {
      return await withTransaction(async (tx) => {
        const now = new Date(payload.changedAt);
        const [current] = await tx
          .select({
            operationalStatus: infrastructureRegistryAssets.operationalStatus,
            conditionStatus: infrastructureRegistryAssets.conditionStatus,
            verificationStatus: infrastructureRegistryAssets.verificationStatus,
            publicationStatus: infrastructureRegistryAssets.publicationStatus,
          })
          .from(infrastructureRegistryAssets)
          .where(eq(infrastructureRegistryAssets.id, payload.assetId))
          .limit(1);
        if (!current) {
          throw new AppError(404, 'ASSET_NOT_FOUND', 'Infrastructure asset not found.');
        }
        const updated = await tx
          .update(infrastructureRegistryAssets)
          .set({
            isActive: payload.isActive,
            rowVersion: sql`${infrastructureRegistryAssets.rowVersion} + 1`,
            updatedAt: now,
          })
          .where(
            and(
              eq(infrastructureRegistryAssets.id, payload.assetId),
              eq(infrastructureRegistryAssets.rowVersion, payload.expectedVersion),
            ),
          )
          .returning({ id: infrastructureRegistryAssets.id });
        assertOptimisticLock(updated);

        await tx.insert(infrastructureStatusHistory).values({
          assetId: payload.assetId,
          previousOperationalStatus: current.operationalStatus,
          newOperationalStatus: current.operationalStatus,
          previousConditionStatus: current.conditionStatus,
          newConditionStatus: current.conditionStatus,
          reason: `${payload.isActive ? 'Resource activated' : 'Resource deactivated'}: ${payload.reason}`,
          actorUserId: payload.actorUserId,
          actorRole: payload.actorRole,
          changedAt: now,
        });

        await tx.insert(waterResourcePublicationHistory).values({
          entityType: 'RESOURCE',
          entityId: payload.assetId,
          assetId: payload.assetId,
          assetRef: payload.assetRef,
          action: payload.isActive ? 'ACTIVATED' : 'DEACTIVATED',
          previousVerificationStatus: current.verificationStatus,
          newVerificationStatus: current.verificationStatus,
          previousPublicationStatus: current.publicationStatus,
          newPublicationStatus: current.publicationStatus,
          note: payload.reason,
          actorUserId: payload.actorUserId,
          actorRole: payload.actorRole,
          createdAt: now,
        });

        return await loadById(tx, payload.assetId);
      }, 'toggle water resource active status');
    },

    async addInspection(payload) {
      return await withTransaction(async (tx) => {
        const now = new Date(payload.recordedAt);
        const [current] = await tx
          .select({
            conditionStatus: infrastructureRegistryAssets.conditionStatus,
            operationalStatus: infrastructureRegistryAssets.operationalStatus,
          })
          .from(infrastructureRegistryAssets)
          .where(eq(infrastructureRegistryAssets.id, payload.assetId))
          .limit(1);
        if (!current) {
          throw new AppError(404, 'ASSET_NOT_FOUND', 'Infrastructure asset not found.');
        }

        await tx.insert(infrastructureInspections).values({
          assetId: payload.assetId,
          inspectionDate: payload.inspectionDate,
          conditionObserved: payload.conditionObserved,
          findings: payload.findings,
          recommendedAction: payload.recommendedAction,
          recordedByUserId: payload.recordedByUserId,
          recordedByRole: payload.recordedByRole,
          dataSource: payload.dataSource,
          recordedAt: now,
        });

        await tx
          .update(infrastructureRegistryAssets)
          .set({
            conditionStatus: payload.conditionObserved,
            lastInspectionAt: now,
            rowVersion: sql`${infrastructureRegistryAssets.rowVersion} + 1`,
            updatedAt: now,
          })
          .where(eq(infrastructureRegistryAssets.id, payload.assetId));

        if (current.conditionStatus !== payload.conditionObserved) {
          await tx.insert(infrastructureStatusHistory).values({
            assetId: payload.assetId,
            previousOperationalStatus: current.operationalStatus,
            newOperationalStatus: current.operationalStatus,
            previousConditionStatus: current.conditionStatus,
            newConditionStatus: payload.conditionObserved,
            reason: `Inspection recorded (${payload.inspectionDate})`,
            actorUserId: payload.recordedByUserId,
            actorRole: payload.recordedByRole,
            changedAt: now,
          });
        }

        return await loadById(tx, payload.assetId);
      }, 'record infrastructure inspection');
    },

    async addMaintenance(payload) {
      return await withTransaction(async (tx) => {
        const now = new Date(payload.recordedAt);
        await tx.insert(infrastructureMaintenanceRecords).values({
          assetId: payload.assetId,
          maintenanceType: payload.maintenanceType,
          description: payload.description,
          maintenanceStatus: payload.maintenanceStatus,
          scheduledDate: payload.scheduledDate,
          completedDate: payload.completedDate,
          remarks: payload.remarks,
          recordedByUserId: payload.recordedByUserId,
          recordedByRole: payload.recordedByRole,
          recordedAt: now,
        });

        await tx
          .update(infrastructureRegistryAssets)
          .set({
            maintenanceStatus: payload.maintenanceStatus,
            rowVersion: sql`${infrastructureRegistryAssets.rowVersion} + 1`,
            updatedAt: now,
          })
          .where(eq(infrastructureRegistryAssets.id, payload.assetId));

        return await loadById(tx, payload.assetId);
      }, 'record infrastructure maintenance');
    },

    async addReservoirObservation(payload) {
      return await withTransaction(async (tx) => {
        const recordedAt = new Date(payload.recordedAt);
        const pct =
          payload.storagePct ??
          computeStoragePct(payload.storedVolumeMcm, payload.storageCapacityMcm);

        await tx.insert(reservoirObservations).values({
          assetId: payload.assetId,
          recordedAt,
          storageCapacityMcm:
            payload.storageCapacityMcm != null ? String(payload.storageCapacityMcm) : null,
          storedVolumeMcm: String(payload.storedVolumeMcm),
          storagePct: pct != null ? String(pct) : null,
          waterLevelM: payload.waterLevelM != null ? String(payload.waterLevelM) : null,
          inflowMld: payload.inflowMld != null ? String(payload.inflowMld) : null,
          outflowMld: payload.outflowMld != null ? String(payload.outflowMld) : null,
          dataQuality: payload.dataQuality,
          dataSource: payload.dataSource,
          recordedByUserId: payload.recordedByUserId,
          sourceId: payload.sourceId ?? null,
          sourceName: payload.sourceName ?? null,
          observationMethod: payload.observationMethod ?? 'UNKNOWN',
          ingestedAt: payload.ingestedAt ? new Date(payload.ingestedAt) : new Date(),
          verificationStatus: payload.verificationStatus ?? 'UNVERIFIED',
        });

        return await loadById(tx, payload.assetId);
      }, 'record reservoir observation');
    },

    async addWaterObservation(payload) {
      return await withTransaction(async (tx) => {
        const now = new Date(payload.recordedAt);
        const [inserted] = await tx
          .insert(waterResourceObservations)
          .values({
            assetId: payload.assetId,
            measurementType: payload.measurementType,
            value: String(payload.value),
            unit: payload.unit,
            observedAt: new Date(payload.observedAt),
            dataOrigin: payload.dataOrigin,
            sourceProvider: payload.sourceProvider,
            sourceReference: payload.sourceReference,
            collectionMethod: payload.collectionMethod,
            recordedByUserId: payload.recordedByUserId,
            recordedByRole: payload.recordedByRole,
            importBatchRef: payload.importBatchRef,
            verificationStatus: payload.verificationStatus,
            publicationStatus: 'DRAFT',
            supersedesObservationId: payload.supersedesObservationId,
            correctionReason: payload.correctionReason,
            recordedAt: now,
            updatedAt: now,
          })
          .returning();

        await tx.insert(waterResourcePublicationHistory).values({
          entityType: 'OBSERVATION',
          entityId: inserted.id,
          assetId: payload.assetId,
          assetRef: payload.assetRef,
          action: payload.supersedesObservationId ? 'CORRECTION_SUBMITTED' : 'SUBMITTED',
          previousVerificationStatus: null,
          newVerificationStatus: payload.verificationStatus,
          previousPublicationStatus: null,
          newPublicationStatus: 'DRAFT',
          note: payload.correctionReason ?? payload.sourceReference ?? null,
          actorUserId: payload.recordedByUserId,
          actorRole: payload.recordedByRole,
          createdAt: now,
        });

        const asset = await loadById(tx, payload.assetId);
        const observation = (asset.waterObservations ?? []).find((o) => o.id === inserted.id)!;
        return { asset, observation };
      }, 'record water resource observation');
    },

    async verifyWaterObservation(observationId, payload) {
      return await withTransaction(async (tx) => {
        const now = new Date(payload.verifiedAt);
        const [current] = await tx
          .select()
          .from(waterResourceObservations)
          .where(eq(waterResourceObservations.id, observationId))
          .limit(1);
        if (!current) {
          throw new AppError(404, 'OBSERVATION_NOT_FOUND', 'Water resource observation not found.');
        }

        await tx
          .update(waterResourceObservations)
          .set({
            verificationStatus: payload.decision,
            verifiedByUserId: payload.actorUserId,
            verifiedByRole: payload.actorRole,
            verifiedAt: now,
            verificationNote: payload.note,
            updatedAt: now,
          })
          .where(eq(waterResourceObservations.id, observationId));

        const asset = await loadById(tx, current.assetId);
        await tx.insert(waterResourcePublicationHistory).values({
          entityType: 'OBSERVATION',
          entityId: observationId,
          assetId: current.assetId,
          assetRef: asset.assetRef,
          action: payload.decision === 'VERIFIED' ? 'VERIFIED' : 'REJECTED',
          previousVerificationStatus: current.verificationStatus,
          newVerificationStatus: payload.decision,
          previousPublicationStatus: current.publicationStatus,
          newPublicationStatus: current.publicationStatus,
          note: payload.note,
          actorUserId: payload.actorUserId,
          actorRole: payload.actorRole,
          createdAt: now,
        });

        const updatedAsset = await loadById(tx, current.assetId);
        const observation = (updatedAsset.waterObservations ?? []).find(
          (o) => o.id === observationId,
        )!;
        return { asset: updatedAsset, observation };
      }, 'verify water observation');
    },

    async publishWaterObservation(observationId, payload) {
      return await withTransaction(async (tx) => {
        const now = new Date(payload.changedAt);
        const [current] = await tx
          .select()
          .from(waterResourceObservations)
          .where(eq(waterResourceObservations.id, observationId))
          .limit(1);
        if (!current) {
          throw new AppError(404, 'OBSERVATION_NOT_FOUND', 'Water resource observation not found.');
        }

        await tx
          .update(waterResourceObservations)
          .set({
            publicationStatus: 'PUBLISHED',
            publishedByUserId: payload.actorUserId,
            publishedByRole: payload.actorRole,
            publishedAt: now,
            publicationNote: payload.note,
            updatedAt: now,
          })
          .where(eq(waterResourceObservations.id, observationId));

        const asset = await loadById(tx, current.assetId);
        await tx.insert(waterResourcePublicationHistory).values({
          entityType: 'OBSERVATION',
          entityId: observationId,
          assetId: current.assetId,
          assetRef: asset.assetRef,
          action: 'PUBLISHED',
          previousVerificationStatus: current.verificationStatus,
          newVerificationStatus: current.verificationStatus,
          previousPublicationStatus: current.publicationStatus,
          newPublicationStatus: 'PUBLISHED',
          note: payload.note,
          actorUserId: payload.actorUserId,
          actorRole: payload.actorRole,
          createdAt: now,
        });

        const updatedAsset = await loadById(tx, current.assetId);
        const observation = (updatedAsset.waterObservations ?? []).find(
          (o) => o.id === observationId,
        )!;
        return { asset: updatedAsset, observation };
      }, 'publish water observation');
    },

    async unpublishWaterObservation(observationId, payload) {
      return await withTransaction(async (tx) => {
        const now = new Date(payload.changedAt);
        const [current] = await tx
          .select()
          .from(waterResourceObservations)
          .where(eq(waterResourceObservations.id, observationId))
          .limit(1);
        if (!current) {
          throw new AppError(404, 'OBSERVATION_NOT_FOUND', 'Water resource observation not found.');
        }

        await tx
          .update(waterResourceObservations)
          .set({
            publicationStatus: 'UNPUBLISHED',
            unpublishedByUserId: payload.actorUserId,
            unpublishedAt: now,
            publicationNote: payload.note,
            updatedAt: now,
          })
          .where(eq(waterResourceObservations.id, observationId));

        const asset = await loadById(tx, current.assetId);
        await tx.insert(waterResourcePublicationHistory).values({
          entityType: 'OBSERVATION',
          entityId: observationId,
          assetId: current.assetId,
          assetRef: asset.assetRef,
          action: 'UNPUBLISHED',
          previousVerificationStatus: current.verificationStatus,
          newVerificationStatus: current.verificationStatus,
          previousPublicationStatus: current.publicationStatus,
          newPublicationStatus: 'UNPUBLISHED',
          note: payload.note,
          actorUserId: payload.actorUserId,
          actorRole: payload.actorRole,
          createdAt: now,
        });

        const updatedAsset = await loadById(tx, current.assetId);
        const observation = (updatedAsset.waterObservations ?? []).find(
          (o) => o.id === observationId,
        )!;
        return { asset: updatedAsset, observation };
      }, 'unpublish water observation');
    },

    async verifyAsset(assetId, payload) {
      return await withTransaction(async (tx) => {
        const now = new Date(payload.verifiedAt);
        const [current] = await tx
          .select()
          .from(infrastructureRegistryAssets)
          .where(eq(infrastructureRegistryAssets.id, assetId))
          .limit(1);
        if (!current) {
          throw new AppError(404, 'ASSET_NOT_FOUND', 'Infrastructure asset not found.');
        }
        await tx
          .update(infrastructureRegistryAssets)
          .set({
            verificationStatus: payload.decision,
            verifiedByUserId: payload.actorUserId,
            verifiedAt: now,
            verificationNote: payload.note,
            rowVersion: sql`${infrastructureRegistryAssets.rowVersion} + 1`,
            updatedAt: now,
          })
          .where(eq(infrastructureRegistryAssets.id, assetId));

        await tx.insert(waterResourcePublicationHistory).values({
          entityType: 'RESOURCE',
          entityId: assetId,
          assetId,
          assetRef: current.assetRef,
          action: payload.decision === 'VERIFIED' ? 'RESOURCE_VERIFIED' : 'RESOURCE_REJECTED',
          previousVerificationStatus: current.verificationStatus,
          newVerificationStatus: payload.decision,
          previousPublicationStatus: current.publicationStatus,
          newPublicationStatus: current.publicationStatus,
          note: payload.note,
          actorUserId: payload.actorUserId,
          actorRole: payload.actorRole,
          createdAt: now,
        });

        return await loadById(tx, assetId);
      }, 'verify water resource');
    },

    async publishAsset(assetId, payload) {
      return await withTransaction(async (tx) => {
        const now = new Date(payload.changedAt);
        const [current] = await tx
          .select()
          .from(infrastructureRegistryAssets)
          .where(eq(infrastructureRegistryAssets.id, assetId))
          .limit(1);
        if (!current) {
          throw new AppError(404, 'ASSET_NOT_FOUND', 'Infrastructure asset not found.');
        }
        await tx
          .update(infrastructureRegistryAssets)
          .set({
            publicationStatus: 'PUBLISHED',
            publishedByUserId: payload.actorUserId,
            publishedAt: now,
            publicationNote: payload.note,
            rowVersion: sql`${infrastructureRegistryAssets.rowVersion} + 1`,
            updatedAt: now,
          })
          .where(eq(infrastructureRegistryAssets.id, assetId));

        await tx.insert(waterResourcePublicationHistory).values({
          entityType: 'RESOURCE',
          entityId: assetId,
          assetId,
          assetRef: current.assetRef,
          action: 'RESOURCE_PUBLISHED',
          previousVerificationStatus: current.verificationStatus,
          newVerificationStatus: current.verificationStatus,
          previousPublicationStatus: current.publicationStatus,
          newPublicationStatus: 'PUBLISHED',
          note: payload.note,
          actorUserId: payload.actorUserId,
          actorRole: payload.actorRole,
          createdAt: now,
        });

        return await loadById(tx, assetId);
      }, 'publish water resource');
    },

    async unpublishAsset(assetId, payload) {
      return await withTransaction(async (tx) => {
        const now = new Date(payload.changedAt);
        const [current] = await tx
          .select()
          .from(infrastructureRegistryAssets)
          .where(eq(infrastructureRegistryAssets.id, assetId))
          .limit(1);
        if (!current) {
          throw new AppError(404, 'ASSET_NOT_FOUND', 'Infrastructure asset not found.');
        }
        await tx
          .update(infrastructureRegistryAssets)
          .set({
            publicationStatus: 'UNPUBLISHED',
            unpublishedByUserId: payload.actorUserId,
            unpublishedAt: now,
            publicationNote: payload.note,
            rowVersion: sql`${infrastructureRegistryAssets.rowVersion} + 1`,
            updatedAt: now,
          })
          .where(eq(infrastructureRegistryAssets.id, assetId));

        await tx.insert(waterResourcePublicationHistory).values({
          entityType: 'RESOURCE',
          entityId: assetId,
          assetId,
          assetRef: current.assetRef,
          action: 'RESOURCE_UNPUBLISHED',
          previousVerificationStatus: current.verificationStatus,
          newVerificationStatus: current.verificationStatus,
          previousPublicationStatus: current.publicationStatus,
          newPublicationStatus: 'UNPUBLISHED',
          note: payload.note,
          actorUserId: payload.actorUserId,
          actorRole: payload.actorRole,
          createdAt: now,
        });

        return await loadById(tx, assetId);
      }, 'unpublish water resource');
    },

    async linkIncident(payload) {
      return await withTransaction(async (tx) => {
        await tx.insert(infrastructureIncidentLinks).values({
          assetId: payload.assetId,
          incidentType: payload.incidentType,
          incidentRef: payload.incidentRef.trim().toUpperCase(),
          note: payload.note,
          linkedByUserId: payload.linkedByUserId,
          linkedByRole: payload.linkedByRole,
          linkedAt: new Date(payload.linkedAt),
        });
        return await loadById(tx, payload.assetId);
      }, 'link incident to infrastructure asset');
    },

    async unlinkIncident(assetId: string, linkId: string) {
      return await withTransaction(async (tx) => {
        const deleted = await tx
          .delete(infrastructureIncidentLinks)
          .where(
            and(
              eq(infrastructureIncidentLinks.id, linkId),
              eq(infrastructureIncidentLinks.assetId, assetId),
            ),
          )
          .returning({ id: infrastructureIncidentLinks.id });
        if (deleted.length === 0) {
          throw new AppError(404, 'LINK_NOT_FOUND', 'Incident link not found.');
        }
        return await loadById(tx, assetId);
      }, 'unlink incident from infrastructure asset');
    },
  };
}
