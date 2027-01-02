import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().max(65535).default(5000),
  CORS_ORIGIN: z.string().default('https://repz-gym-web.vercel.app'),
  FRONTEND_URL: z.string().url().default('https://repz-gym-web.vercel.app'),
  DATABASE_URL: z.string().min(1).optional(),
  DIRECT_URL: z.string().min(1).optional(),
  JWT_ACCESS_SECRET: z.string().min(16).optional(),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  REFRESH_TOKEN_EXPIRES_DAYS: z.coerce.number().int().min(1).max(30).default(7),
  COOKIE_DOMAIN: z.string().optional(),
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).optional(),
  N8N_API_SECRET: z.string().min(1).optional(),
  N8N_WEBHOOK_SECRET: z.string().min(1).optional(),
  N8N_WEBHOOK_BASE_URL: z.string().url().optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:', z.flattenError(parsed.error).fieldErrors);
  process.exit(1);
}

const isProduction = parsed.data.NODE_ENV === 'production';

if (isProduction && (!parsed.data.JWT_ACCESS_SECRET || parsed.data.JWT_ACCESS_SECRET.length < 32)) {
  console.error(
    'Invalid environment configuration: JWT_ACCESS_SECRET must be at least 32 characters in production.'
  );
  process.exit(1);
}

const allowedOrigins = parsed.data.CORS_ORIGIN.split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

if (isProduction && allowedOrigins.includes('*')) {
  console.error(
    'Invalid environment configuration: CORS_ORIGIN must not contain "*" when credentials are enabled in production.'
  );
  process.exit(1);
}

const cookieSecure = parsed.data.COOKIE_SECURE ?? isProduction;
const cookieSameSite = parsed.data.COOKIE_SAME_SITE ?? (cookieSecure ? 'none' : 'lax');

export const env = {
  ...parsed.data,
  isProduction,
  isDevelopment: parsed.data.NODE_ENV === 'development',
  allowedOrigins,
  frontendUrl: parsed.data.FRONTEND_URL.replace(/\/+$/, ''),
  jwtAccessSecret: parsed.data.JWT_ACCESS_SECRET ?? 'dev-only-change-jwt-access-secret-in-env',
  cookieSecure,
  cookieSameSite,
  n8nApiSecret: parsed.data.N8N_WEBHOOK_SECRET ?? parsed.data.N8N_API_SECRET ?? null,
  n8nWebhookBaseUrl: parsed.data.N8N_WEBHOOK_BASE_URL
    ? parsed.data.N8N_WEBHOOK_BASE_URL.replace(/\/+$/, '')
    : null,
} as const;
