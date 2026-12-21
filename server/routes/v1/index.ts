import { Router } from 'express';
import type { ApiSuccessResponse, ArchitectureStatusDto } from '../../../shared/api.ts';
import { DATA_ORIGINS, DEVELOPMENT_STAGES } from '../../../shared/enums.ts';
import {
  isDatabaseConfigured,
  isFirebaseAuthConfigured,
  isGeminiConfigured,
  type AppEnv,
} from '../../config/env.ts';
import {
  createFirebaseTokenVerifier,
  type TokenVerifier,
} from '../../auth/token-verification.ts';
import { createDatabaseUserProvisioner } from '../../auth/user-provisioning.ts';
import { getDb, withTransaction } from '../../db/index.ts';
import { createDatabaseCommandCentreStore } from '../../db/repositories/command-centre.repository.ts';
import {
  createDatabaseGeographicStore,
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
import { createAdminUsersRouter } from './admin/users.routes.ts';
import { createAuthRouter } from './auth.routes.ts';
import { createCommandCentreRouter } from './command-centre.routes.ts';
import { createGeographicIntelligenceRouter } from './geographic.routes.ts';
import { createJurisdictionGuardRouter } from './jurisdiction.routes.ts';
import { createLeakageIntelligenceRouter } from './leakage-intelligence.routes.ts';
import { createWaterIntelligenceRouter } from './water-intelligence.routes.ts';

export interface V1RouterDependencies {
  tokenVerifier?: TokenVerifier;
  authService?: AuthenticationService;
  approvalService?: UserApprovalService;
  commandCentreService?: CommandCentreService;
  waterIntelligenceService?: WaterIntelligenceService;
  leakageService?: LeakageIntelligenceService;
  geographicService?: GeographicIntelligenceService;
  auditRecorder?: SecurityAuditRecorder;
  resolveZoneParentDistrict?: (zoneId: string) => Promise<string | undefined>;
}

export function createV1Router(env: AppEnv, deps: V1RouterDependencies = {}): Router {
  const router = Router();
  const dbConfigured = isDatabaseConfigured(env);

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
  const auditRecorder =
    deps.auditRecorder ??
    (dbConfigured ? createDatabaseAuditRecorder() : consoleFallbackAuditRecorder);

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
      },
      provenancePolicy: {
        origins: DATA_ORIGINS,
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
      resolveZoneParentDistrict: deps.resolveZoneParentDistrict,
    }),
  );
  router.use(
    '/admin',
    createAdminUsersRouter({
      tokenVerifier,
      authService,
      approvalService,
      auditRecorder,
    }),
  );
  router.use(
    '/',
    createJurisdictionGuardRouter({
      tokenVerifier,
      authService,
      auditRecorder,
      resolveZoneParentDistrict: deps.resolveZoneParentDistrict,
    }),
  );

  return router;
}
