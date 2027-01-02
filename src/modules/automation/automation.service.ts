import { Prisma } from '@prisma/client';
import { prisma } from '../../config/database';
import type { ListAutomationLogsQuery, SaveAutomationLogsInput } from './automation.schema';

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
}
