import type { DataOrigin } from './enums.ts';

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
  };
  provenancePolicy: {
    origins: readonly DataOrigin[];
    syntheticDisclaimerRequired: true;
  };
  stages: readonly {
    number: number;
    key: string;
    status: 'COMPLETED' | 'IN_PROGRESS' | 'PLANNED';
  }[];
}
