import { UserRole } from '@prisma/client';
import { prisma } from '../../config/database';
import { env } from '../../config/env';
import { logger } from '../../utils/logger';

const WEBHOOK_TIMEOUT_MS = 8000;
const UNIFIED_EVENTS_PATH = 'repz/member-events';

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
    logger.warn('n8n webhook skipped: missing webhook env vars', {
      path,
      eventType: payload.eventType,
      hasBaseUrl: Boolean(env.n8nWebhookBaseUrl),
      hasSecret: Boolean(env.n8nApiSecret),
    });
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
      } else {
        logger.info('n8n webhook dispatched', {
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

export interface MemberRegisteredEventInput {
  source: 'PUBLIC_JOIN' | 'ADMIN_PANEL';
  member: {
    id: string;
    memberCode: string;
    fullName: string;
    phone: string;
    email: string;
    status: string;
  };
  plan: {
    name: string;
    durationDays: number;
    price: number;
  };
  hasPendingPayment: boolean;
  ownerEmail: string | null;
}

export function emitMemberRegistered(input: MemberRegisteredEventInput): void {
  triggerN8nWebhook(UNIFIED_EVENTS_PATH, {
    eventId: `evt_mem_reg_${input.member.id}`,
    eventType: 'member.registered',
    occurredAt: new Date().toISOString(),
    source: input.source,
    data: {
      member: input.member,
      plan: input.plan,
      hasPendingPayment: input.hasPendingPayment,
      gym: {
        name: 'Repz Gym',
        ownerEmail: input.ownerEmail,
        portalUrl: `${env.frontendUrl}/login`,
        adminUrl: `${env.frontendUrl}/admin/members`,
      },
    },
  });
}

export interface PaymentSubmittedEventInput {
  source: 'PUBLIC_JOIN' | 'MEMBER_RENEWAL' | 'ADMIN_MANUAL';
  payment: {
    id: string;
    method: string;
    senderNumber: string | null;
    receiverNumber: string | null;
    amount: number;
    trxId: string | null;
    note: string | null;
  };
  member: {
    id: string;
    memberCode: string;
    fullName: string;
    phone: string;
  };
  planName: string;
  ownerEmail: string | null;
}

export function emitPaymentSubmitted(input: PaymentSubmittedEventInput): void {
  triggerN8nWebhook(UNIFIED_EVENTS_PATH, {
    eventId: `evt_pay_sub_${input.payment.id}`,
    eventType: 'payment.submitted',
    occurredAt: new Date().toISOString(),
    source: input.source,
    data: {
      payment: input.payment,
      member: input.member,
      plan: {
        name: input.planName,
      },
      gym: {
        name: 'Repz Gym',
        ownerEmail: input.ownerEmail,
        paymentsUrl: `${env.frontendUrl}/admin/payments`,
      },
    },
  });
}

export interface PaymentVerifiedEventInput {
  eventType: 'payment.confirmed' | 'payment.rejected';
  payment: {
    id: string;
    receiptNumber: string | null;
    method: string;
    amount: number;
    trxId: string | null;
    rejectionReason: string | null;
  };
  member: {
    id: string;
    memberCode: string;
    fullName: string;
    email: string;
  };
  membership: {
    planName: string;
    expiryDate: string | null;
  };
  portalAccountCreated: boolean;
  ownerEmail: string | null;
}

export function emitPaymentVerified(input: PaymentVerifiedEventInput): void {
  const prefix = input.eventType === 'payment.confirmed' ? 'evt_pay_conf' : 'evt_pay_rej';
  triggerN8nWebhook('repz/payment-verified', {
    eventId: `${prefix}_${input.payment.id}`,
    eventType: input.eventType,
    occurredAt: new Date().toISOString(),
    data: {
      payment: input.payment,
      member: input.member,
      membership: input.membership,
      portalAccountCreated: input.portalAccountCreated,
      portalUrl: `${env.frontendUrl}/login`,
      receiptUrl: `${env.frontendUrl}/member/payments/${input.payment.id}/receipt`,
      renewUrl: `${env.frontendUrl}/member/payments`,
      gym: {
        name: 'Repz Gym',
        ownerEmail: input.ownerEmail,
      },
    },
  });
}
