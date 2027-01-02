import { MembershipStatus, Prisma, VerificationStatus } from '@prisma/client';
import { prisma } from '../../config/database';
import { env } from '../../config/env';
import type { ListAutomationLogsQuery, SaveAutomationLogsInput } from './automation.schema';
import { resolveOwnerEmail } from './n8n.webhook';

const DAY_MS = 24 * 60 * 60 * 1000;

function getDhakaTodayStartUtc(): Date {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const dateStr = formatter.format(new Date()); // YYYY-MM-DD
  return new Date(`${dateStr}T00:00:00.000Z`);
}

function toDhakaDateKey(date: Date): Date {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return new Date(`${formatter.format(date)}T00:00:00.000Z`);
}

export class AutomationService {
  static async checkDedupe(dedupeKey: string) {
    const existing = await prisma.notification.findUnique({
      where: { dedupeKey },
      select: { id: true, status: true, sentAt: true },
    });

    return {
      exists: Boolean(existing && existing.status === 'SENT'),
      notification: existing,
    };
  }

  static async saveLogs(input: SaveAutomationLogsInput) {
    const log = await prisma.$transaction(async (tx) => {
      const createdLog = await tx.automationLog.create({
        data: {
          workflowName: input.automationLog.workflowName,
          eventType: input.automationLog.eventType,
          status: input.automationLog.status,
          referenceId: input.automationLog.referenceId ?? null,
          retryCount: input.automationLog.retryCount,
          errorMessage: input.automationLog.errorMessage ?? null,
          payload: input.automationLog.payload
            ? (input.automationLog.payload as Prisma.InputJsonValue)
            : Prisma.JsonNull,
        },
        select: {
          id: true,
          workflowName: true,
          eventType: true,
          status: true,
          createdAt: true,
        },
      });

      for (const n of input.notifications) {
        const sentAtDate = n.sentAt ? new Date(n.sentAt) : null;
        const jsonPayload = n.payload ? (n.payload as Prisma.InputJsonValue) : Prisma.JsonNull;

        if (n.dedupeKey) {
          await tx.notification.upsert({
            where: { dedupeKey: n.dedupeKey },
            update: {
              status: n.status,
              errorMessage: n.errorMessage ?? null,
              sentAt: sentAtDate,
              payload: jsonPayload,
            },
            create: {
              memberId: n.memberId ?? null,
              channel: n.channel,
              templateKey: n.templateKey,
              recipient: n.recipient,
              status: n.status,
              dedupeKey: n.dedupeKey,
              errorMessage: n.errorMessage ?? null,
              sentAt: sentAtDate,
              payload: jsonPayload,
            },
          });
        } else {
          await tx.notification.create({
            data: {
              memberId: n.memberId ?? null,
              channel: n.channel,
              templateKey: n.templateKey,
              recipient: n.recipient,
              status: n.status,
              errorMessage: n.errorMessage ?? null,
              sentAt: sentAtDate,
              payload: jsonPayload,
            },
          });
        }
      }

      return createdLog;
    });

    return {
      log,
      savedNotifications: input.notifications.length,
    };
  }

  static async listLogs(query: ListAutomationLogsQuery) {
    const skip = (query.page - 1) * query.limit;
    const where: Prisma.AutomationLogWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.workflowName
        ? { workflowName: { contains: query.workflowName, mode: 'insensitive' } }
        : {}),
    };

    const [items, total] = await Promise.all([
      prisma.automationLog.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: { createdAt: 'desc' },
      }),
      prisma.automationLog.count({ where }),
    ]);

    return {
      items,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  static async getExpiringMembers(offsetsRaw?: string) {
    const allowedOffsets = (offsetsRaw ?? '7,3,1,0,-3')
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n >= -30 && n <= 60);

    const offsets = allowedOffsets.length > 0 ? allowedOffsets : [7, 3, 1, 0, -3];
    const offsetSet = new Set(offsets);
    const minOffset = Math.min(...offsets);
    const maxOffset = Math.max(...offsets);

    const todayDhaka = getDhakaTodayStartUtc();
    const rangeStart = new Date(todayDhaka.getTime() + (minOffset - 1) * DAY_MS);
    const rangeEnd = new Date(todayDhaka.getTime() + (maxOffset + 2) * DAY_MS);

    const [memberships, ownerEmail] = await Promise.all([
      prisma.membership.findMany({
        where: {
          status: { in: [MembershipStatus.ACTIVE, MembershipStatus.EXPIRED] },
          expiryDate: { gte: rangeStart, lt: rangeEnd },
        },
        select: {
          id: true,
          status: true,
          expiryDate: true,
          plan: { select: { name: true, price: true } },
          member: {
            select: {
              id: true,
              memberCode: true,
              fullName: true,
              email: true,
              payments: {
                where: { verificationStatus: VerificationStatus.PENDING_VERIFICATION },
                select: { id: true },
                take: 1,
              },
            },
          },
        },
      }),
      resolveOwnerEmail(),
    ]);

    const candidates = memberships
      .map((m) => {
        const expDay = toDhakaDateKey(m.expiryDate);
        const daysLeft = Math.round((expDay.getTime() - todayDhaka.getTime()) / DAY_MS);
        return { m, daysLeft, expiryStr: expDay.toISOString().slice(0, 10) };
      })
      .filter(({ m, daysLeft }) => {
        if (!offsetSet.has(daysLeft)) return false;
        if (daysLeft >= 0 && m.status !== MembershipStatus.ACTIVE) return false;
        if (m.member.payments.length > 0) return false;
        return true;
      });

    if (candidates.length === 0) {
      return {
        date: todayDhaka.toISOString().slice(0, 10),
        ownerEmail,
        items: [],
      };
    }

    const dedupeKeys = candidates.map((c) => `WF03:EXPIRY:${c.daysLeft}:${c.m.id}`);
    const alreadySent = await prisma.notification.findMany({
      where: {
        dedupeKey: { in: dedupeKeys },
        status: 'SENT',
      },
      select: { dedupeKey: true },
    });
    const sentSet = new Set(alreadySent.map((n) => n.dedupeKey));

    const items = candidates
      .filter((c) => !sentSet.has(`WF03:EXPIRY:${c.daysLeft}:${c.m.id}`))
      .map((c) => ({
        membershipId: c.m.id,
        daysLeft: c.daysLeft,
        expiryDate: c.expiryStr,
        planName: c.m.plan.name,
        planPrice: Number(c.m.plan.price),
        member: {
          id: c.m.member.id,
          memberCode: c.m.member.memberCode,
          fullName: c.m.member.fullName,
          email: c.m.member.email,
        },
        dedupeKey: `WF03:EXPIRY:${c.daysLeft}:${c.m.id}`,
        templateKey: c.daysLeft < 0 ? 'MEMBER_EXPIRY_EXPIRED_V1' : 'MEMBER_EXPIRY_REMINDER_V1',
        renewUrl: `${env.frontendUrl}/member/payments`,
      }));

    return {
      date: todayDhaka.toISOString().slice(0, 10),
      ownerEmail,
      items,
    };
  }
}
