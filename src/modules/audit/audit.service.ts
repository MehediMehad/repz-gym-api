import { Prisma, UserRole } from '@prisma/client';
import { prisma } from '../../config/database';
import { logger } from '../../utils/logger';

export interface AuditLogInput {
  actorUserId?: string | null;
  actorRole?: UserRole | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Prisma.InputJsonValue;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface AuditLogListParams {
  page: number;
  limit: number;
  action?: string;
}

export class AuditService {
  static async record(input: AuditLogInput): Promise<void> {
    try {
      await prisma.auditLog.create({
        data: {
          actorUserId: input.actorUserId ?? null,
          actorRole: input.actorRole ?? null,
          action: input.action,
          entityType: input.entityType,
          entityId: input.entityId ?? null,
          metadata: input.metadata ?? undefined,
          ipAddress: input.ipAddress ?? null,
          userAgent: input.userAgent ?? null,
        },
      });
    } catch (err) {
      // Never block primary business flows on audit log failure, but always log loudly.
      logger.error('Failed to write audit log', {
        action: input.action,
        entityType: input.entityType,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  static async list(params: AuditLogListParams) {
    const skip = (params.page - 1) * params.limit;
    const where: Prisma.AuditLogWhereInput = params.action
      ? { action: { contains: params.action, mode: 'insensitive' } }
      : {};

    const [items, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: params.limit,
        include: {
          actor: {
            select: {
              id: true,
              fullName: true,
              email: true,
              role: true,
            },
          },
        },
      }),
      prisma.auditLog.count({ where }),
    ]);

    return {
      items,
      pagination: {
        page: params.page,
        limit: params.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / params.limit)),
      },
    };
  }
}
