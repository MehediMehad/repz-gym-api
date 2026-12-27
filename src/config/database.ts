import { PrismaClient } from '@prisma/client';
import { env } from './env';
import { logger } from '../utils/logger';

declare global {
  var __repzGymPrisma: PrismaClient | undefined;
}

const createPrismaClient = (): PrismaClient =>
  new PrismaClient({
    log: env.isDevelopment ? ['warn', 'error'] : ['error'],
  });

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

/**
 * Checks live PostgreSQL connectivity without crashing the server when DATABASE_URL
 * has not been configured yet during initial Phase 0 deployment.
 */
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
  } catch (err) {
    logger.error('Failed to disconnect Prisma client', {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
