import { UserRole } from '@prisma/client';
import { prisma } from '../../config/database';
import { AppError } from '../../utils/AppError';
import { formatDateOnly, getDhakaDateOnly, parseDateOnly } from '../../utils/date';
import { AuditService } from '../audit/audit.service';
import type { CreateAnnouncementInput, UpdateAnnouncementInput } from './announcements.schema';

export class AnnouncementsService {
  static async list(includeInactive: boolean, actorRole: UserRole) {
    const canSeeInactive =
      includeInactive && (actorRole === UserRole.OWNER || actorRole === UserRole.MANAGER);
    const todayDhaka = getDhakaDateOnly();

    const items = await prisma.announcement.findMany({
      where: canSeeInactive
        ? undefined
        : {
            isActive: true,
            OR: [{ expiresAt: null }, { expiresAt: { gte: todayDhaka } }],
          },
      orderBy: [{ isPinned: 'desc' }, { publishedAt: 'desc' }],
      take: 50,
      include: {
        createdBy: { select: { id: true, fullName: true, role: true } },
      },
    });

    return items.map((a) => ({
      id: a.id,
      title: a.title,
      message: a.message,
      priority: a.priority,
      isPinned: a.isPinned,
      showOnOverview: a.showOnOverview,
      isActive: a.isActive,
      publishedAt: a.publishedAt,
      expiresAt: a.expiresAt ? formatDateOnly(a.expiresAt) : null,
      createdBy: a.createdBy,
    }));
  }

  static async create(input: CreateAnnouncementInput, actor: { id: string; role: UserRole }) {
    const created = await prisma.announcement.create({
      data: {
        title: input.title,
        message: input.message,
        priority: input.priority,
        isPinned: input.isPinned,
        showOnOverview: input.showOnOverview,
        isActive: input.isActive,
        expiresAt: input.expiresAt ? parseDateOnly(input.expiresAt) : null,
        createdById: actor.id,
      },
    });

    await AuditService.record({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'ANNOUNCEMENT_CREATED',
      entityType: 'Announcement',
      entityId: created.id,
      metadata: { title: created.title, priority: created.priority },
    });

    return {
      ...created,
      expiresAt: created.expiresAt ? formatDateOnly(created.expiresAt) : null,
    };
  }

  static async update(
    id: string,
    input: UpdateAnnouncementInput,
    actor: { id: string; role: UserRole }
  ) {
    const existing = await prisma.announcement.findUnique({ where: { id }, select: { id: true } });
    if (!existing) {
      throw AppError.notFound('Announcement not found.');
    }

    const updated = await prisma.announcement.update({
      where: { id },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.message !== undefined ? { message: input.message } : {}),
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
        ...(input.isPinned !== undefined ? { isPinned: input.isPinned } : {}),
        ...(input.showOnOverview !== undefined ? { showOnOverview: input.showOnOverview } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.expiresAt !== undefined
          ? { expiresAt: input.expiresAt ? parseDateOnly(input.expiresAt) : null }
          : {}),
      },
    });

    await AuditService.record({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'ANNOUNCEMENT_UPDATED',
      entityType: 'Announcement',
      entityId: updated.id,
      metadata: { title: updated.title, isActive: updated.isActive, isPinned: updated.isPinned },
    });

    return {
      ...updated,
      expiresAt: updated.expiresAt ? formatDateOnly(updated.expiresAt) : null,
    };
  }

  static async remove(id: string, actor: { id: string; role: UserRole }) {
    const deleted = await prisma.announcement.delete({ where: { id } });

    await AuditService.record({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'ANNOUNCEMENT_DELETED',
      entityType: 'Announcement',
      entityId: deleted.id,
      metadata: { title: deleted.title },
    });

    return { id: deleted.id };
  }
}
