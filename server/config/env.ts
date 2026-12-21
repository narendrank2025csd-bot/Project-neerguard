import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  APP_URL: z.string().optional().default('http://localhost:3000'),
  CORS_ALLOWED_ORIGINS: z.string().optional().default(''),

  // PostgreSQL (Stage 3+ — optional in Stage 2 foundation)
  SQL_HOST: z.string().optional().default(''),
  SQL_PORT: z.coerce.number().int().min(1).max(65535).optional().default(5432),
  SQL_DB_NAME: z.string().optional().default(''),
  SQL_USER: z.string().optional().default(''),
  SQL_PASSWORD: z.string().optional().default(''),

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
});

export type AppEnv = z.infer<typeof envSchema>;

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

export function isDatabaseConfigured(env: AppEnv): boolean {
  return Boolean(env.SQL_HOST && env.SQL_DB_NAME && env.SQL_USER);
}

export function isFirebaseAuthConfigured(env: AppEnv): boolean {
  return Boolean(env.FIREBASE_PROJECT_ID);
}

export function isGeminiConfigured(env: AppEnv): boolean {
  return Boolean(env.GEMINI_API_KEY);
}
