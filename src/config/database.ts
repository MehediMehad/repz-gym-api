import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { Pool } from 'pg';
import { logger } from '../utils/logger';
import { env } from './env';

declare global {
  var __repzGymPgPool: Pool | undefined;
  var __repzGymPrisma: PrismaClient | undefined;
}

function getOrCreatePool(): Pool | undefined {
  if (!env.DATABASE_URL) {
    return undefined;
  }

  if (!globalThis.__repzGymPgPool) {
    globalThis.__repzGymPgPool = new Pool({
      connectionString: env.DATABASE_URL,
      max: env.isProduction ? 10 : 5,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });
  }

  return globalThis.__repzGymPgPool;
}

function createPrismaClient(): PrismaClient {
  const pool = getOrCreatePool();
  if (!pool) {
    // Allow app boot before DATABASE_URL is configured; pingDatabase reports unconfigured state.
    const fallbackPool = new Pool({ connectionString: undefined });
    return new PrismaClient({
      adapter: new PrismaPg(fallbackPool),
      log: env.isDevelopment ? ['warn', 'error'] : ['error'],
    });
  }

  return new PrismaClient({
    adapter: new PrismaPg(pool),
    log: env.isDevelopment ? ['warn', 'error'] : ['error'],
  });
}

export const prisma: PrismaClient = globalThis.__repzGymPrisma ?? createPrismaClient();

if (!env.isProduction) {
  globalThis.__repzGymPrisma = prisma;
}

export interface DatabasePingResult {
  connected: boolean;
  configured: boolean;
  latencyMs?: number;
  error?: string;
}

export async function pingDatabase(): Promise<DatabasePingResult> {
  if (!env.DATABASE_URL) {
    return {
      connected: false,
      configured: false,
      error: 'DATABASE_URL is not configured.',
    };
  }

  const startedAt = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    return {
      connected: true,
      configured: true,
      latencyMs: Date.now() - startedAt,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown database connection error';
    logger.error('Database health check failed', { error: message });
    return {
      connected: false,
      configured: true,
      latencyMs: Date.now() - startedAt,
      error: env.isProduction ? 'Database connection failed.' : message,
    };
  }
}

export async function disconnectDatabase(): Promise<void> {
  try {
    await prisma.$disconnect();
    if (globalThis.__repzGymPgPool) {
      await globalThis.__repzGymPgPool.end();
      globalThis.__repzGymPgPool = undefined;
    }
  } catch (err) {
    logger.error('Failed to disconnect Prisma client', {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
