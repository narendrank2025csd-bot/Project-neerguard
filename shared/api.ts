import type {
  ConnectivityStatus,
  DataOrigin,
  UnifiedDataOrigin,
  VerificationStatus,
} from './enums.ts';

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
}

export interface ApiSuccessMeta {
  requestId: string;
  generatedAt: string;
  dataOrigin?: DataOrigin | 'MIXED' | 'SYSTEM';
  pagination?: PaginationMeta;
}

export interface ApiSuccessResponse<T> {
  data: T;
  meta: ApiSuccessMeta;
}

export interface ApiErrorBody {
  code: string;
  message: string;
  requestId: string;
  details?: unknown[];
}

export interface ApiErrorResponse {
  error: ApiErrorBody;
}

export type ApplicationDataMode = 'LIVE_POSTGRES' | 'IN_MEMORY_DEMO' | 'UNCONFIGURED_FAIL_CLOSED';

export interface SystemDataModeStatusDto {
  applicationDataMode: ApplicationDataMode;
  nodeEnv: 'development' | 'test' | 'production';
  databaseConfigured: boolean;
  inMemoryDemoRequested: boolean;
  inMemoryDemoEffective: boolean;
  productionLocked: boolean;
  modules: {
    citizenPortal: 'POSTGRES' | 'IN_MEMORY_DEMO' | 'UNCONFIGURED';
    infrastructure: 'POSTGRES' | 'IN_MEMORY_DEMO' | 'UNCONFIGURED';
    dataImports: 'POSTGRES' | 'IN_MEMORY_DEMO' | 'UNCONFIGURED';
    commandCentre: 'POSTGRES' | 'UNCONFIGURED';
    waterIntelligence: 'POSTGRES' | 'UNCONFIGURED';
    leakage: 'POSTGRES' | 'UNCONFIGURED';
    geographic: 'POSTGRES' | 'UNCONFIGURED';
  };
}

export interface ArchitectureStatusDto {
  name: string;
  version: string;
  currentStage: number;
  environment: 'development' | 'test' | 'production';
  capabilities: {
    databaseConfigured: boolean;
    postgisExpected: boolean;
    firebaseAuthConfigured: boolean;
    geminiConfigured: boolean;
    analyticsEngineMode: 'TYPESCRIPT_LOCAL' | 'PYTHON_HTTP';
    mediaStorageProvider: 'local' | 'gcs';
    dataMode: ApplicationDataMode;
    inMemoryDemoEnabled: boolean;
  };
  provenancePolicy: {
    origins: readonly DataOrigin[];
    canonicalOrigins?: readonly UnifiedDataOrigin[];
    verificationStatuses?: readonly VerificationStatus[];
    connectivityStatuses?: readonly ConnectivityStatus[];
    legacyMappings?: {
      readonly IMPORTED_OPERATIONAL: 'IMPORTED_UNVERIFIED';
      readonly SENSOR_IOT: 'SENSOR_IOT';
    };
    syntheticDisclaimerRequired: true;
  };
  stages: readonly {
    number: number;
    key: string;
    status: 'COMPLETED' | 'IN_PROGRESS' | 'PLANNED';
  }[];
}
