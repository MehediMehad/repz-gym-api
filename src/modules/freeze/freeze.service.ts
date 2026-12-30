import { FreezeStatus, MembershipStatus, UserRole } from '@prisma/client';
import { prisma } from '../../config/database';
import { AppError } from '../../utils/AppError';
import { formatDateOnly, getDhakaDateOnly, parseDateOnly } from '../../utils/date';
import { AuditService } from '../audit/audit.service';
import type { CreateFreezeInput, ReviewFreezeInput } from './freeze.schema';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export class FreezeService {
  static async list(actor: { id: string; role: UserRole }, status?: FreezeStatus) {
    const where: { memberId?: string; status?: FreezeStatus } = {};
    if (status) where.status = status;

    if (actor.role === UserRole.MEMBER) {
      const member = await prisma.member.findUnique({
        where: { userId: actor.id },
        select: { id: true },
      });
      if (!member) throw AppError.notFound('Member profile not found.');
      where.memberId = member.id;
    }

    const items = await prisma.membershipFreezeRequest.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        member: { select: { id: true, memberCode: true, fullName: true, phone: true } },
        membership: {
          select: {
            id: true,
            expiryDate: true,
            plan: { select: { name: true } },
          },
        },
        reviewedBy: { select: { id: true, fullName: true } },
      },
    });

    return items.map((r) => ({
      id: r.id,
      member: r.member,
      membership: {
        id: r.membership.id,
        planName: r.membership.plan.name,
        expiryDate: r.membership.expiryDate,
      },
      startDate: formatDateOnly(r.startDate),
      endDate: formatDateOnly(r.endDate),
      daysCount: r.daysCount,
      reason: r.reason,
      status: r.status,
      adminNote: r.adminNote,
      reviewedBy: r.reviewedBy,
      reviewedAt: r.reviewedAt,
      createdAt: r.createdAt,
    }));
  }

  static async create(actor: { id: string; role: UserRole }, input: CreateFreezeInput) {
    const member = await prisma.member.findUnique({
      where: { userId: actor.id },
      select: { id: true },
    });
    if (!member) throw AppError.notFound('Member profile not found.');

    const startDate = parseDateOnly(input.startDate);
    const endDate = parseDateOnly(input.endDate);
    const todayDhaka = getDhakaDateOnly();

    if (startDate.getTime() < todayDhaka.getTime()) {
      throw AppError.badRequest('Freeze start date cannot be in the past.');
    }

    const daysCount = Math.round((endDate.getTime() - startDate.getTime()) / MS_PER_DAY) + 1;
    if (daysCount < 7 || daysCount > 30) {
      throw AppError.badRequest('Freeze duration must be between 7 and 30 days.');
    }

    const [activeMembership, existingPending] = await Promise.all([
      prisma.membership.findFirst({
        where: {
          memberId: member.id,
          status: MembershipStatus.ACTIVE,
          expiryDate: { gt: new Date() },
        },
        orderBy: { expiryDate: 'desc' },
        select: { id: true },
      }),
      prisma.membershipFreezeRequest.findFirst({
        where: { memberId: member.id, status: FreezeStatus.PENDING },
        select: { id: true },
      }),
    ]);

    if (!activeMembership) {
      throw AppError.badRequest('You need an active membership to request a freeze.');
    }
    if (existingPending) {
      throw AppError.conflict('You already have a pending freeze request.');
    }

    const created = await prisma.membershipFreezeRequest.create({
      data: {
        memberId: member.id,
        membershipId: activeMembership.id,
        startDate,
        endDate,
        daysCount,
        reason: input.reason,
        status: FreezeStatus.PENDING,
      },
    });

    await AuditService.record({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'MEMBERSHIP_FREEZE_REQUESTED',
      entityType: 'MembershipFreezeRequest',
      entityId: created.id,
      metadata: { daysCount, startDate: input.startDate, endDate: input.endDate },
    });

    return {
      ...created,
      startDate: formatDateOnly(created.startDate),
      endDate: formatDateOnly(created.endDate),
    };
  }

  static async review(id: string, input: ReviewFreezeInput, actor: { id: string; role: UserRole }) {
    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.membershipFreezeRequest.findUnique({
        where: { id },
        include: { membership: { select: { id: true, expiryDate: true } } },
      });
      if (!existing) {
        throw AppError.notFound('Freeze request not found.');
      }

      const guard = await tx.membershipFreezeRequest.updateMany({
        where: { id, status: FreezeStatus.PENDING },
        data: {
          status: input.status,
          adminNote: input.adminNote ?? null,
          reviewedById: actor.id,
          reviewedAt: new Date(),
        },
      });

      if (guard.count === 0) {
        throw AppError.conflict('This freeze request has already been reviewed.');
      }

      if (input.status === FreezeStatus.APPROVED) {
        const newExpiry = new Date(
          existing.membership.expiryDate.getTime() + existing.daysCount * MS_PER_DAY
        );
        await tx.membership.update({
          where: { id: existing.membership.id },
          data: { expiryDate: newExpiry },
        });
      }

      return tx.membershipFreezeRequest.findUniqueOrThrow({ where: { id } });
    });

    await AuditService.record({
      actorUserId: actor.id,
      actorRole: actor.role,
      action:
        input.status === FreezeStatus.APPROVED
          ? 'MEMBERSHIP_FREEZE_APPROVED'
          : 'MEMBERSHIP_FREEZE_REJECTED',
      entityType: 'MembershipFreezeRequest',
      entityId: result.id,
      metadata: { daysCount: result.daysCount, status: result.status },
    });

    return {
      ...result,
      startDate: formatDateOnly(result.startDate),
      endDate: formatDateOnly(result.endDate),
    };
  }
}
