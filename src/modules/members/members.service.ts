import { MemberStatus, MembershipStatus, Prisma, UserRole } from '@prisma/client';
import { prisma } from '../../config/database';
import { AppError } from '../../utils/AppError';
import { generateMemberCode, generateQrToken } from '../../utils/codes';
import { AuditService } from '../audit/audit.service';
import type { CreateMemberInput, UpdateMemberInput } from './members.schema';

export interface ListMembersParams {
  page: number;
  limit: number;
  search?: string;
  status?: MemberStatus;
}

export class MembersService {
  static async list(params: ListMembersParams) {
    const skip = (params.page - 1) * params.limit;
    const where: Prisma.MemberWhereInput = {
      ...(params.status ? { status: params.status } : {}),
      ...(params.search
        ? {
            OR: [
              { fullName: { contains: params.search, mode: 'insensitive' } },
              { phone: { contains: params.search, mode: 'insensitive' } },
              { memberCode: { contains: params.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      prisma.member.findMany({
        where,
        skip,
        take: params.limit,
        orderBy: { createdAt: 'desc' },
        include: {
          trainer: {
            select: {
              id: true,
              user: { select: { fullName: true } },
            },
          },
          memberships: {
            orderBy: { createdAt: 'desc' },
            take: 1,
            include: {
              plan: { select: { id: true, name: true, durationDays: true } },
            },
          },
        },
      }),
      prisma.member.count({ where }),
    ]);

    return {
      items: items.map((member) => {
        const latest = member.memberships[0] ?? null;
        return {
          id: member.id,
          memberCode: member.memberCode,
          fullName: member.fullName,
          phone: member.phone,
          email: member.email,
          address: member.address,
          status: member.status,
          joiningDate: member.joiningDate,
          lastCheckInAt: member.lastCheckInAt,
          trainer: member.trainer
            ? { id: member.trainer.id, fullName: member.trainer.user.fullName }
            : null,
          currentMembership: latest
            ? {
                id: latest.id,
                planName: latest.plan.name,
                status: latest.status,
                startDate: latest.startDate,
                expiryDate: latest.expiryDate,
                priceSnapshot: Number(latest.priceSnapshot),
                amountPaid: Number(latest.amountPaid),
                outstanding: Math.max(0, Number(latest.priceSnapshot) - Number(latest.amountPaid)),
              }
            : null,
        };
      }),
      pagination: {
        page: params.page,
        limit: params.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / params.limit)),
      },
    };
  }

  static async getById(id: string) {
    const member = await prisma.member.findUnique({
      where: { id },
      include: {
        trainer: {
          select: {
            id: true,
            specialization: true,
            user: { select: { fullName: true } },
          },
        },
        memberships: {
          orderBy: { createdAt: 'desc' },
          include: {
            plan: { select: { id: true, name: true, durationDays: true, price: true } },
          },
        },
        payments: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            paymentMethod: true,
            senderNumber: true,
            receiverNumber: true,
            amount: true,
            trxId: true,
            proofUrl: true,
            submittedBy: true,
            verificationStatus: true,
            allocationType: true,
            receiptNumber: true,
            rejectionReason: true,
            verifiedAt: true,
            createdAt: true,
          },
        },
      },
    });

    if (!member) {
      throw AppError.notFound('Member not found.');
    }

    const totalExpected = member.memberships
      .filter((m) => m.status !== MembershipStatus.CANCELLED)
      .reduce((acc, m) => acc + Number(m.priceSnapshot), 0);

    const totalPaid = member.payments
      .filter((p) => p.verificationStatus === 'CONFIRMED')
      .reduce((acc, p) => {
        const val = Number(p.amount);
        return p.allocationType === 'REFUND' ? acc - val : acc + val;
      }, 0);

    return {
      id: member.id,
      memberCode: member.memberCode,
      qrToken: member.qrToken,
      fullName: member.fullName,
      phone: member.phone,
      email: member.email,
      address: member.address,
      photoUrl: member.photoUrl,
      status: member.status,
      joiningDate: member.joiningDate,
      lastCheckInAt: member.lastCheckInAt,
      archivedAt: member.archivedAt,
      trainer: member.trainer
        ? {
            id: member.trainer.id,
            fullName: member.trainer.user.fullName,
            specialization: member.trainer.specialization,
          }
        : null,
      summary: {
        totalExpected,
        totalPaid,
        outstandingBalance: Math.max(0, totalExpected - totalPaid),
      },
      memberships: member.memberships.map((m) => ({
        id: m.id,
        planId: m.planId,
        planName: m.plan.name,
        durationDays: m.plan.durationDays,
        startDate: m.startDate,
        expiryDate: m.expiryDate,
        priceSnapshot: Number(m.priceSnapshot),
        amountPaid: Number(m.amountPaid),
        outstanding: Math.max(0, Number(m.priceSnapshot) - Number(m.amountPaid)),
        status: m.status,
        createdAt: m.createdAt,
      })),
      payments: member.payments.map((p) => ({
        ...p,
        amount: Number(p.amount),
        hasProof: Boolean(p.proofUrl),
      })),
    };
  }

  static async create(
    input: CreateMemberInput,
    actor: { id: string; role: UserRole },
    meta: { ipAddress?: string | null; userAgent?: string | null }
  ) {
    const startDate = new Date();
    const member = await prisma.$transaction(async (tx) => {
      const created = await tx.member.create({
        data: {
          memberCode: generateMemberCode(),
          qrToken: generateQrToken(),
          fullName: input.fullName,
          phone: input.phone,
          email: input.email ?? null,
          address: input.address ?? null,
          trainerId: input.trainerId ?? null,
          status: MemberStatus.PENDING,
          joiningDate: startDate,
        },
      });

      if (input.planId) {
        const plan = await tx.membershipPlan.findFirst({
          where: { id: input.planId, isActive: true },
        });
        if (!plan) {
          throw AppError.badRequest('Selected membership plan is unavailable.');
        }

        const expiryDate = new Date(startDate.getTime() + plan.durationDays * 24 * 60 * 60 * 1000);
        await tx.membership.create({
          data: {
            memberId: created.id,
            planId: plan.id,
            startDate,
            expiryDate,
            priceSnapshot: plan.price,
            amountPaid: new Prisma.Decimal('0.00'),
            status: MembershipStatus.PENDING,
          },
        });
      }

      return created;
    });

    await AuditService.record({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'MEMBER_CREATED',
      entityType: 'Member',
      entityId: member.id,
      metadata: { memberCode: member.memberCode, phone: member.phone },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return member;
  }

  static async update(
    id: string,
    input: UpdateMemberInput,
    actor: { id: string; role: UserRole },
    meta: { ipAddress?: string | null; userAgent?: string | null }
  ) {
    const member = await prisma.member.update({
      where: { id },
      data: {
        ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.email !== undefined ? { email: input.email } : {}),
        ...(input.address !== undefined ? { address: input.address } : {}),
        ...(input.trainerId !== undefined ? { trainerId: input.trainerId } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
      },
    });

    await AuditService.record({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'MEMBER_UPDATED',
      entityType: 'Member',
      entityId: member.id,
      metadata: { memberCode: member.memberCode, status: member.status },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return member;
  }

  static async archive(
    id: string,
    actor: { id: string; role: UserRole },
    meta: { ipAddress?: string | null; userAgent?: string | null }
  ) {
    const member = await prisma.member.update({
      where: { id },
      data: {
        status: MemberStatus.ARCHIVED,
        archivedAt: new Date(),
      },
    });

    await AuditService.record({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'MEMBER_ARCHIVED',
      entityType: 'Member',
      entityId: member.id,
      metadata: { memberCode: member.memberCode },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return member;
  }
}
