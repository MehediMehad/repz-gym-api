import { UserRole } from '@prisma/client';
import { prisma } from '../../config/database';
import { env } from '../../config/env';
import { logger } from '../../utils/logger';

const WEBHOOK_TIMEOUT_MS = 8000;

/**
 * Resolves the gym owner's alert email (GymSettings.email first, fallback to active OWNER user).
 */
export async function resolveOwnerEmail(): Promise<string | null> {
  const [settings, owner] = await Promise.all([
    prisma.gymSettings.findUnique({
      where: { singletonKey: 'DEFAULT' },
      select: { email: true },
    }),
    prisma.user.findFirst({
      where: { role: UserRole.OWNER, isActive: true },
      select: { email: true },
    }),
  ]);

  return settings?.email ?? owner?.email ?? null;
}

/**
 * Fires a non-blocking, fail-safe webhook to n8n. Never throws or blocks user requests.
 */
export function triggerN8nWebhook(path: string, payload: Record<string, unknown>): void {
  if (!env.n8nWebhookBaseUrl || !env.n8nApiSecret) {
    return;
  }

  const cleanPath = path.replace(/^\/+/, '');
  const url = `${env.n8nWebhookBaseUrl}/${cleanPath}`;
  const secret = env.n8nApiSecret;

  void (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), WEBHOOK_TIMEOUT_MS);

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-n8n-secret': secret,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (!response.ok) {
        logger.warn('n8n webhook returned non-2xx status', {
          url,
          status: response.status,
          eventType: payload.eventType,
        });
      }
    } catch (err) {
      logger.warn('n8n webhook dispatch failed', { err, url, eventType: payload.eventType });
    } finally {
      clearTimeout(timer);
    }
  })();
}
