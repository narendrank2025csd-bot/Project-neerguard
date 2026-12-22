import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  APP_URL: z.string().optional().default('http://localhost:3000'),
  CORS_ALLOWED_ORIGINS: z.string().optional().default(''),

  // PostgreSQL (Stage 3+ — optional when running without a live database)
  SQL_HOST: z.string().optional().default(''),
  SQL_PORT: z.coerce.number().int().min(1).max(65535).optional().default(5432),
  SQL_DB_NAME: z.string().optional().default(''),
  SQL_USER: z.string().optional().default(''),
  SQL_PASSWORD: z.string().optional().default(''),
  SQL_SSL: z
    .enum(['true', 'false'])
    .optional()
    .default('false')
    .transform((value) => value === 'true'),
  SQL_POOL_MAX: z.coerce.number().int().min(1).max(50).optional().default(10),
  SQL_ADMIN_USER: z.string().optional().default(''),
  SQL_ADMIN_PASSWORD: z.string().optional().default(''),

  // Firebase Auth (Stage 4+ — optional in Stage 2 foundation)
  FIREBASE_PROJECT_ID: z.string().optional().default(''),
  BOOTSTRAP_ADMIN_EMAILS: z.string().optional().default(''),

  // Gemini API (Stage 12+ — server-side only)
  GEMINI_API_KEY: z.string().optional().default(''),
  GEMINI_MODEL: z.string().optional().default('gemini-2.5-flash'),

  // Storage & analytics adapter
  MEDIA_STORAGE_PROVIDER: z.enum(['local', 'gcs']).optional().default('local'),
  ANALYTICS_ENGINE_MODE: z
    .enum(['TYPESCRIPT_LOCAL', 'PYTHON_HTTP'])
    .optional()
    .default('TYPESCRIPT_LOCAL'),

  // Explicit demonstration mode (NEVER active in production; defaults to false)
  ENABLE_IN_MEMORY_DEMO: z
    .enum(['true', 'false'])
    .optional()
    .default('false')
    .transform((value) => value === 'true'),
});

export type AppEnv = z.infer<typeof envSchema>;
export type ApplicationDataMode = 'LIVE_POSTGRES' | 'IN_MEMORY_DEMO' | 'UNCONFIGURED_FAIL_CLOSED';

export interface DatabaseConfigDiagnostics {
  readonly configured: boolean;
  readonly sslEnabled: boolean;
  readonly poolMax: number;
  readonly missingRequiredVars: readonly ('SQL_HOST' | 'SQL_DB_NAME' | 'SQL_USER' | 'SQL_PASSWORD')[];
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): AppEnv {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment configuration: ${issues}`);
  }
  return parsed.data;
}

export function getAllowedOrigins(env: AppEnv): string[] {
  const configured = env.CORS_ALLOWED_ORIGINS.split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  if (configured.length > 0) {
    return configured;
  }
  const fallback = [env.APP_URL.trim(), `http://localhost:${env.PORT}`, `http://127.0.0.1:${env.PORT}`];
  return Array.from(new Set(fallback.filter(Boolean)));
}

export function getDatabaseConfigDiagnostics(env: AppEnv): DatabaseConfigDiagnostics {
  const missing: ('SQL_HOST' | 'SQL_DB_NAME' | 'SQL_USER' | 'SQL_PASSWORD')[] = [];
  if (!env.SQL_HOST) missing.push('SQL_HOST');
  if (!env.SQL_DB_NAME) missing.push('SQL_DB_NAME');
  if (!env.SQL_USER) missing.push('SQL_USER');
  if (!env.SQL_PASSWORD) missing.push('SQL_PASSWORD');
  return {
    configured: isDatabaseConfigured(env),
    sslEnabled: env.SQL_SSL,
    poolMax: env.SQL_POOL_MAX,
    missingRequiredVars: missing,
  };
}

export function isDatabaseConfigured(env: AppEnv): boolean {
  return Boolean(env.SQL_HOST && env.SQL_DB_NAME && env.SQL_USER && env.SQL_PASSWORD);
}

/**
 * Single authoritative check for whether synthetic in-memory demo fallbacks are allowed.
 * Production environments unconditionally return false regardless of env variable values.
 */
export function isInMemoryDemoAllowed(env: AppEnv): boolean {
  if (env.NODE_ENV === 'production') {
    return false;
  }
  return env.ENABLE_IN_MEMORY_DEMO === true;
}

export function resolveApplicationDataMode(env: AppEnv): ApplicationDataMode {
  if (isDatabaseConfigured(env)) {
    return 'LIVE_POSTGRES';
  }
  return isInMemoryDemoAllowed(env) ? 'IN_MEMORY_DEMO' : 'UNCONFIGURED_FAIL_CLOSED';
}

export function isFirebaseAuthConfigured(env: AppEnv): boolean {
  return Boolean(env.FIREBASE_PROJECT_ID);
}

export function isGeminiConfigured(env: AppEnv): boolean {
  return Boolean(env.GEMINI_API_KEY);
}
