import { Router } from 'express';
import type {
  ApiSuccessResponse,
  ArchitectureStatusDto,
  SystemDataModeStatusDto,
} from '../../../shared/api.ts';
import {
  CONNECTIVITY_STATUSES,
  DATA_ORIGINS,
  DEVELOPMENT_STAGES,
  UNIFIED_DATA_ORIGINS,
  VERIFICATION_STATUSES,
} from '../../../shared/enums.ts';
import {
  isDatabaseConfigured,
  isFirebaseAuthConfigured,
  isGeminiConfigured,
  isInMemoryDemoAllowed,
  resolveApplicationDataMode,
  type AppEnv,
} from '../../config/env.ts';
import {
  createFirebaseTokenVerifier,
  type TokenVerifier,
} from '../../auth/token-verification.ts';
import { createDatabaseUserProvisioner } from '../../auth/user-provisioning.ts';
import { checkDatabaseHealth, getDb, withTransaction } from '../../db/index.ts';
import { createDatabaseCommandCentreStore } from '../../db/repositories/command-centre.repository.ts';
import {
  createPostgresComplaintRepository,
  createUnconfiguredComplaintRepository,
} from '../../db/repositories/complaints.repository.ts';
import {
  createPostgresDataImportRepository,
  createUnconfiguredDataImportRepository,
} from '../../db/repositories/data-imports.repository.ts';
import {
  createPostgresInfrastructureRepository,
  createUnconfiguredInfrastructureRepository,
} from '../../db/repositories/infrastructure-intelligence.repository.ts';
import {
  createDatabaseGeographicStore,
  createDatabaseZoneParentResolver,
  createUnconfiguredGeographicStore,
} from '../../db/repositories/geographic.repository.ts';
import { createDatabaseLeakageIntelligenceStore } from '../../db/repositories/leakage-intelligence.repository.ts';
import { createDatabaseWaterIntelligenceStore } from '../../db/repositories/water-intelligence.repository.ts';
import {
  createAuthenticationService,
  type AuthenticationService,
} from '../../services/authentication.service.ts';
import {
  CommandCentreService,
  createUnconfiguredCommandCentreStore,
} from '../../services/command-centre.service.ts';
import {
  consoleFallbackAuditRecorder,
  createDatabaseAuditRecorder,
  type SecurityAuditRecorder,
} from '../../services/permissions.service.ts';
import {
  UserApprovalService,
  createDatabaseApprovalStore,
} from '../../services/user-approval.service.ts';
import { GeographicIntelligenceService } from '../../services/geographic-intelligence.service.ts';
import {
  LeakageIntelligenceService,
  createUnconfiguredLeakageIntelligenceStore,
} from '../../services/leakage-intelligence.service.ts';
import {
  WaterIntelligenceService,
  createUnconfiguredWaterIntelligenceStore,
} from '../../services/water-intelligence.service.ts';
import { CitizenPortalService } from '../../services/citizen-portal.service.ts';
import { DataImportsService } from '../../services/data-imports.service.ts';
import { InfrastructureIntelligenceService } from '../../services/infrastructure-intelligence.service.ts';
import type { NwdpCkanService } from '../../services/nwdp-ckan.service.ts';
import { createAdminUsersRouter } from './admin/users.routes.ts';
import { createAuthRouter } from './auth.routes.ts';
import { createCommandCentreRouter } from './command-centre.routes.ts';
import { createComplaintsOpsRouter } from './complaints.routes.ts';
import { createDataImportsRouter } from './data-imports.routes.ts';
import { createGeographicIntelligenceRouter } from './geographic.routes.ts';
import { createInfrastructureIntelligenceRouter } from './infrastructure.routes.ts';
import { createJurisdictionGuardRouter } from './jurisdiction.routes.ts';
import { createLeakageIntelligenceRouter } from './leakage-intelligence.routes.ts';
import { createPublicPortalRouter } from './public.routes.ts';
import { createWaterIntelligenceRouter } from './water-intelligence.routes.ts';

export interface V1RouterDependencies {
  tokenVerifier?: TokenVerifier;
  authService?: AuthenticationService;
  approvalService?: UserApprovalService;
  commandCentreService?: CommandCentreService;
  waterIntelligenceService?: WaterIntelligenceService;
  leakageService?: LeakageIntelligenceService;
  geographicService?: GeographicIntelligenceService;
  infrastructureService?: InfrastructureIntelligenceService;
  dataImportsService?: DataImportsService;
  nwdpService?: NwdpCkanService;
  citizenPortalService?: CitizenPortalService;
  auditRecorder?: SecurityAuditRecorder;
  resolveZoneParentDistrict?: (zoneId: string) => Promise<string | undefined>;
}

export function createV1Router(env: AppEnv, deps: V1RouterDependencies = {}): Router {
  const router = Router();
  const dbConfigured = isDatabaseConfigured(env);
  const demoAllowed = isInMemoryDemoAllowed(env);
  const applicationDataMode = resolveApplicationDataMode(env);

  const tokenVerifier = deps.tokenVerifier ?? createFirebaseTokenVerifier(env);
  const authService =
    deps.authService ??
    createAuthenticationService(createDatabaseUserProvisioner(env.BOOTSTRAP_ADMIN_EMAILS));
  const approvalService =
    deps.approvalService ?? new UserApprovalService(createDatabaseApprovalStore());
  const commandCentreService =
    deps.commandCentreService ??
    new CommandCentreService(
      dbConfigured
        ? createDatabaseCommandCentreStore(getDb)
        : createUnconfiguredCommandCentreStore(),
    );
  const waterIntelligenceService =
    deps.waterIntelligenceService ??
    new WaterIntelligenceService(
      dbConfigured
        ? createDatabaseWaterIntelligenceStore(getDb, withTransaction)
        : createUnconfiguredWaterIntelligenceStore(),
    );
  const leakageService =
    deps.leakageService ??
    new LeakageIntelligenceService(
      dbConfigured
        ? createDatabaseLeakageIntelligenceStore(getDb, withTransaction)
        : createUnconfiguredLeakageIntelligenceStore(),
      waterIntelligenceService,
    );
  const geographicService =
    deps.geographicService ??
    new GeographicIntelligenceService(
      dbConfigured ? createDatabaseGeographicStore(getDb) : createUnconfiguredGeographicStore(),
      waterIntelligenceService,
      leakageService,
    );
  const citizenPortalService =
    deps.citizenPortalService ??
    new CitizenPortalService(
      dbConfigured
        ? createPostgresComplaintRepository(getDb, withTransaction)
        : demoAllowed
          ? undefined
          : createUnconfiguredComplaintRepository(),
    );
  const infrastructureService =
    deps.infrastructureService ??
    new InfrastructureIntelligenceService(
      dbConfigured
        ? createPostgresInfrastructureRepository(getDb, withTransaction)
        : demoAllowed
          ? undefined
          : createUnconfiguredInfrastructureRepository(),
    );
  const dataImportsService =
    deps.dataImportsService ??
    new DataImportsService(
      infrastructureService,
      dbConfigured
        ? createPostgresDataImportRepository(getDb, withTransaction)
        : demoAllowed
          ? undefined
          : createUnconfiguredDataImportRepository(),
    );

  const getSystemDataMode = (): SystemDataModeStatusDto => ({
    applicationDataMode,
    nodeEnv: env.NODE_ENV,
    databaseConfigured: dbConfigured,
    inMemoryDemoRequested: env.ENABLE_IN_MEMORY_DEMO,
    inMemoryDemoEffective: demoAllowed,
    productionLocked: env.NODE_ENV === 'production',
    modules: {
      citizenPortal: citizenPortalService.getPersistenceMode(),
      infrastructure: infrastructureService.getPersistenceMode(),
      dataImports: dataImportsService.getPersistenceMode(),
      commandCentre: dbConfigured ? 'POSTGRES' : 'UNCONFIGURED',
      waterIntelligence: dbConfigured ? 'POSTGRES' : 'UNCONFIGURED',
      leakage: dbConfigured ? 'POSTGRES' : 'UNCONFIGURED',
      geographic: dbConfigured ? 'POSTGRES' : 'UNCONFIGURED',
    },
  });
  const auditRecorder =
    deps.auditRecorder ??
    (dbConfigured ? createDatabaseAuditRecorder() : consoleFallbackAuditRecorder);
  const resolveZoneParentDistrict =
    deps.resolveZoneParentDistrict ??
    (dbConfigured ? createDatabaseZoneParentResolver(getDb) : undefined);

  router.get('/health', (req, res) => {
    const payload: ApiSuccessResponse<{
      status: 'ok';
      service: 'neerguard-api';
      apiVersion: 'v1';
      uptimeSeconds: number;
    }> = {
      data: {
        status: 'ok',
        service: 'neerguard-api',
        apiVersion: 'v1',
        uptimeSeconds: Math.round(process.uptime()),
      },
      meta: {
        requestId: req.requestId ?? 'unknown',
        generatedAt: new Date().toISOString(),
        dataOrigin: 'SYSTEM',
      },
    };
    res.status(200).json(payload);
  });

  router.get('/health/db', async (req, res) => {
    const persistenceMode = citizenPortalService.getPersistenceMode();
    if (!dbConfigured) {
      res.status(200).json({
        data: {
          configured: false,
          reachable: false,
          coreSchemaReady: false,
          complaintsSchemaReady: false,
          infrastructureSchemaReady: false,
          dataImportsSchemaReady: false,
          directorySchemaReady: false,
          appliedMigrationsCount: null,
          diagnosticCode: 'NOT_CONFIGURED',
          complaintPersistenceMode: persistenceMode,
          dataMode: applicationDataMode,
          inMemoryDemoEnabled: demoAllowed,
          latencyMs: null,
        },
        meta: {
          requestId: req.requestId ?? 'unknown',
          generatedAt: new Date().toISOString(),
          dataOrigin: 'SYSTEM',
        },
      });
      return;
    }

    const probe = await checkDatabaseHealth();
    res.status(probe.reachable ? 200 : 503).json({
      data: {
        configured: true,
        reachable: probe.reachable,
        coreSchemaReady: probe.coreSchemaReady,
        complaintsSchemaReady: probe.complaintsSchemaReady,
        infrastructureSchemaReady: probe.infrastructureSchemaReady,
        dataImportsSchemaReady: probe.dataImportsSchemaReady,
        directorySchemaReady: probe.directorySchemaReady,
        appliedMigrationsCount: probe.appliedMigrationsCount,
        diagnosticCode: probe.diagnosticCode,
        complaintPersistenceMode: persistenceMode,
        dataMode: applicationDataMode,
        inMemoryDemoEnabled: demoAllowed,
        latencyMs: probe.latencyMs,
      },
      meta: {
        requestId: req.requestId ?? 'unknown',
        generatedAt: new Date().toISOString(),
        dataOrigin: 'SYSTEM',
      },
    });
  });

  router.get('/meta/architecture', (req, res) => {
    const dto: ArchitectureStatusDto = {
      name: 'PROJECT NEERGUARD',
      version: '0.9.0',
      currentStage: 9,
      environment: env.NODE_ENV,
      capabilities: {
        databaseConfigured: dbConfigured,
        postgisExpected: true,
        firebaseAuthConfigured: isFirebaseAuthConfigured(env),
        geminiConfigured: isGeminiConfigured(env),
        analyticsEngineMode: env.ANALYTICS_ENGINE_MODE,
        mediaStorageProvider: env.MEDIA_STORAGE_PROVIDER,
        dataMode: applicationDataMode,
        inMemoryDemoEnabled: demoAllowed,
      },
      provenancePolicy: {
        origins: DATA_ORIGINS,
        canonicalOrigins: UNIFIED_DATA_ORIGINS,
        verificationStatuses: VERIFICATION_STATUSES,
        connectivityStatuses: CONNECTIVITY_STATUSES,
        legacyMappings: {
          IMPORTED_OPERATIONAL: 'IMPORTED_UNVERIFIED',
          SENSOR_IOT: 'SENSOR_IOT',
        },
        syntheticDisclaimerRequired: true,
      },
      stages: DEVELOPMENT_STAGES,
    };

    const payload: ApiSuccessResponse<ArchitectureStatusDto> = {
      data: dto,
      meta: {
        requestId: req.requestId ?? 'unknown',
        generatedAt: new Date().toISOString(),
        dataOrigin: 'SYSTEM',
      },
    };
    res.status(200).json(payload);
  });

  router.use('/public', createPublicPortalRouter({ citizenPortalService, infrastructureService }));
  router.use(
    '/complaints',
    createComplaintsOpsRouter({
      tokenVerifier,
      authService,
      citizenPortalService,
      auditRecorder,
    }),
  );
  router.use('/auth', createAuthRouter({ tokenVerifier, authService, auditRecorder }));
  router.use(
    '/command-centre',
    createCommandCentreRouter({
      tokenVerifier,
      authService,
      commandCentreService,
      auditRecorder,
    }),
  );
  router.use(
    '/water-intelligence',
    createWaterIntelligenceRouter({
      tokenVerifier,
      authService,
      waterIntelligenceService,
      auditRecorder,
    }),
  );
  router.use(
    '/leakage',
    createLeakageIntelligenceRouter({
      tokenVerifier,
      authService,
      leakageService,
      auditRecorder,
    }),
  );
  router.use(
    '/geographic',
    createGeographicIntelligenceRouter({
      tokenVerifier,
      authService,
      geographicService,
      auditRecorder,
      resolveZoneParentDistrict,
    }),
  );
  router.use(
    '/infrastructure',
    createInfrastructureIntelligenceRouter({
      tokenVerifier,
      authService,
      infrastructureService,
      auditRecorder,
    }),
  );
  router.use(
    '/data-imports',
    createDataImportsRouter({
      tokenVerifier,
      authService,
      dataImportsService,
      auditRecorder,
      nwdpService: deps.nwdpService,
    }),
  );
  router.use(
    '/admin',
    createAdminUsersRouter({
      tokenVerifier,
      authService,
      approvalService,
      auditRecorder,
      getSystemDataMode,
    }),
  );
  router.use(
    '/',
    createJurisdictionGuardRouter({
      tokenVerifier,
      authService,
      auditRecorder,
      resolveZoneParentDistrict,
    }),
  );

  return router;
}
