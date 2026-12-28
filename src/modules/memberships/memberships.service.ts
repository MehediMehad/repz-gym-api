import { MembershipStatus, Prisma, UserRole } from '@prisma/client';
import { prisma } from '../../config/database';
import { AppError } from '../../utils/AppError';
import { AuditService } from '../audit/audit.service';
import type { AssignMembershipInput } from './memberships.schema';

export class MembershipsService {
  /**
   * Assigns a new membership or renews from the latest active expiryDate (server-side calculation only).
   */
  static async assign(
    input: AssignMembershipInput,
    actor: { id: string; role: UserRole },
    meta: { ipAddress?: string | null; userAgent?: string | null }
  ) {
    const [member, plan, latestActive] = await Promise.all([
      prisma.member.findUnique({
        where: { id: input.memberId },
        select: { id: true, memberCode: true },
      }),
      prisma.membershipPlan.findFirst({
        where: { id: input.planId, isActive: true },
        select: { id: true, name: true, durationDays: true, price: true },
      }),
      prisma.membership.findFirst({
        where: {
          memberId: input.memberId,
          status: MembershipStatus.ACTIVE,
          expiryDate: { gt: new Date() },
        },
        orderBy: { expiryDate: 'desc' },
        select: { expiryDate: true },
      }),
    ]);

    if (!member) {
      throw AppError.notFound('Member not found.');
    }

    if (!plan) {
      throw AppError.badRequest('Selected membership plan is unavailable.');
    }

    const startDate = latestActive ? latestActive.expiryDate : new Date();
    const expiryDate = new Date(startDate.getTime() + plan.durationDays * 24 * 60 * 60 * 1000);

    const membership = await prisma.membership.create({
      data: {
        memberId: member.id,
        planId: plan.id,
        startDate,
        expiryDate,
        priceSnapshot: plan.price,
        amountPaid: new Prisma.Decimal('0.00'),
        status: MembershipStatus.PENDING,
      },
      include: {
        plan: { select: { name: true, durationDays: true } },
      },
    });

    await AuditService.record({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: latestActive ? 'MEMBERSHIP_RENEWED' : 'MEMBERSHIP_ASSIGNED',
      entityType: 'Membership',
      entityId: membership.id,
      metadata: {
        memberCode: member.memberCode,
        planName: plan.name,
        price: Number(plan.price),
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return {
      ...membership,
      priceSnapshot: Number(membership.priceSnapshot),
      amountPaid: Number(membership.amountPaid),
    };
  }

  static async cancel(
    id: string,
    actor: { id: string; role: UserRole },
    meta: { ipAddress?: string | null; userAgent?: string | null }
  ) {
    const updated = await prisma.membership.update({
      where: { id },
      data: { status: MembershipStatus.CANCELLED },
    });

    await AuditService.record({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'MEMBERSHIP_CANCELLED',
      entityType: 'Membership',
      entityId: updated.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return {
      ...updated,
      priceSnapshot: Number(updated.priceSnapshot),
      amountPaid: Number(updated.amountPaid),
    };
  }
}
