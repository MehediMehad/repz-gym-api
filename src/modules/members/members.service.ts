import { FreezeStatus, MemberStatus, MembershipStatus, Prisma, UserRole } from '@prisma/client';
import { prisma } from '../../config/database';
import { AppError } from '../../utils/AppError';
import { generateMemberCode, generateQrToken } from '../../utils/codes';
import { generateTemporaryPassword, hashPassword } from '../../utils/password';
import { AuditService } from '../audit/audit.service';
import { emitMemberRegistered, resolveOwnerEmail } from '../automation/n8n.webhook';
import type {
  CreateMemberInput,
  InactiveMembersListQuery,
  UpdateMemberInput,
} from './members.schema';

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
              { email: { contains: params.search, mode: 'insensitive' } },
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
      userId: member.userId,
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
      })),
    };
  }

  static async create(
    input: CreateMemberInput,
    actor: { id: string; role: UserRole },
    meta: { ipAddress?: string | null; userAgent?: string | null }
  ) {
    const startDate = new Date();
    const result = await prisma.$transaction(async (tx) => {
      const created = await tx.member.create({
        data: {
          memberCode: generateMemberCode(),
          qrToken: generateQrToken(),
          fullName: input.fullName,
          phone: input.phone,
          email: input.email,
          address: input.address ?? null,
          trainerId: input.trainerId ?? null,
          status: MemberStatus.PENDING,
          joiningDate: startDate,
        },
      });

      let selectedPlan: { name: string; durationDays: number; price: number } | null = null;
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
        selectedPlan = {
          name: plan.name,
          durationDays: plan.durationDays,
          price: Number(plan.price),
        };
      }

      return { member: created, selectedPlan };
    });

    const member = result.member;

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

    const ownerEmail = await resolveOwnerEmail();
    emitMemberRegistered({
      source: 'ADMIN_PANEL',
      member: {
        id: member.id,
        memberCode: member.memberCode,
        fullName: member.fullName,
        phone: member.phone,
        email: member.email,
        status: member.status,
      },
      plan: result.selectedPlan ?? {
        name: 'Pending Selection',
        durationDays: 0,
        price: 0,
      },
      hasPendingPayment: false,
      ownerEmail,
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

  static async provisionPortalAccess(
    id: string,
    actor: { id: string; role: UserRole },
    meta: { ipAddress?: string | null; userAgent?: string | null }
  ) {
    const member = await prisma.member.findUnique({
      where: { id },
      select: {
        id: true,
        userId: true,
        fullName: true,
        email: true,
        phone: true,
        memberCode: true,
      },
    });

    if (!member) {
      throw AppError.notFound('Member not found.');
    }

    const tempPassword = generateTemporaryPassword();
    const passwordHash = await hashPassword(tempPassword);

    await prisma.$transaction(async (tx) => {
      if (member.userId) {
        await tx.user.update({
          where: { id: member.userId },
          data: { passwordHash, isActive: true, failedLoginAttempts: 0, lockedUntil: null },
        });
        await tx.refreshSession.updateMany({
          where: { userId: member.userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      } else {
        const user = await tx.user.create({
          data: {
            fullName: member.fullName,
            email: member.email,
            phone: member.phone,
            passwordHash,
            role: UserRole.MEMBER,
            isActive: true,
          },
          select: { id: true },
        });

        await tx.member.update({
          where: { id: member.id },
          data: { userId: user.id },
        });
      }
    });

    await AuditService.record({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: member.userId ? 'MEMBER_PORTAL_PASSWORD_RESET' : 'MEMBER_PORTAL_CREATED',
      entityType: 'Member',
      entityId: member.id,
      metadata: { memberCode: member.memberCode },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return {
      email: member.email,
      temporaryPassword: tempPassword,
      isReset: Boolean(member.userId),
    };
  }

  static async regenerateQrToken(
    id: string,
    actor: { id: string; role: UserRole },
    meta: { ipAddress?: string | null; userAgent?: string | null }
  ) {
    const newToken = generateQrToken();
    const updated = await prisma.member.update({
      where: { id },
      data: { qrToken: newToken },
      select: { id: true, memberCode: true, qrToken: true },
    });

    await AuditService.record({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'MEMBER_QR_REGENERATED',
      entityType: 'Member',
      entityId: updated.id,
      metadata: { memberCode: updated.memberCode },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return updated;
  }

  static async listInactive(query: InactiveMembersListQuery) {
    const DAY_MS = 24 * 60 * 60 * 1000;
    const toDhakaDateKey = (date: Date): Date => {
      const formatter = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Dhaka',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      });
      return new Date(`${formatter.format(date)}T00:00:00.000Z`);
    };

    const todayDhaka = toDhakaDateKey(new Date());
    const inactiveCutoff = new Date(todayDhaka.getTime() - query.days * DAY_MS);

    const members = await prisma.member.findMany({
      where: {
        archivedAt: null,
        status: { in: [MemberStatus.ACTIVE, MemberStatus.EXPIRED] },
        OR: [
          { lastCheckInAt: { lte: inactiveCutoff } },
          { lastCheckInAt: null, joiningDate: { lte: inactiveCutoff } },
        ],
      },
      select: {
        id: true,
        memberCode: true,
        fullName: true,
        email: true,
        phone: true,
        status: true,
        joiningDate: true,
        lastCheckInAt: true,
        trainer: {
          select: {
            user: { select: { fullName: true } },
          },
        },
        memberships: {
          orderBy: { expiryDate: 'desc' },
          take: 1,
          select: {
            status: true,
            plan: { select: { name: true } },
          },
        },
        freezeRequests: {
          where: {
            status: FreezeStatus.APPROVED,
            startDate: { lte: todayDhaka },
            endDate: { gte: todayDhaka },
          },
          select: { id: true },
          take: 1,
        },
      },
    });

    const baseList = members
      .map((m) => {
        const latestMembership = m.memberships[0];
        if (latestMembership && latestMembership.status === MembershipStatus.CANCELLED) {
          return null;
        }
        if (m.freezeRequests.length > 0) {
          return null;
        }

        const refDate = m.lastCheckInAt ?? m.joiningDate;
        const refDay = toDhakaDateKey(refDate);
        const daysInactive = Math.round((todayDhaka.getTime() - refDay.getTime()) / DAY_MS);

        if (daysInactive < query.days) return null;
        if (m.status === MemberStatus.EXPIRED && (daysInactive < 30 || daysInactive > 90)) {
          return null;
        }

        const inactivityBucket: 'GENTLE_3D' | 'GENTLE_7D' | 'CHECKIN_14D' | 'WINBACK_30D' =
          daysInactive >= 30
            ? 'WINBACK_30D'
            : daysInactive >= 14
              ? 'CHECKIN_14D'
              : daysInactive >= 7
                ? 'GENTLE_7D'
                : 'GENTLE_3D';

        return {
          id: m.id,
          memberCode: m.memberCode,
          fullName: m.fullName,
          phone: m.phone,
          email: m.email,
          status: m.status,
          planName: latestMembership?.plan.name ?? null,
          trainerName: m.trainer?.user.fullName ?? null,
          lastCheckInDate: m.lastCheckInAt ? refDay.toISOString().slice(0, 10) : null,
          daysInactive,
          inactivityBucket,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .sort((a, b) => b.daysInactive - a.daysInactive);

    const memberIds = baseList.map((m) => m.id);
    const notifications =
      memberIds.length > 0
        ? await prisma.notification.findMany({
            where: {
              memberId: { in: memberIds },
              templateKey: { in: ['MEMBER_INACTIVE_RECOVERY_V1', 'MEMBER_WINBACK_V1'] },
            },
            orderBy: { createdAt: 'desc' },
            select: {
              memberId: true,
              status: true,
              templateKey: true,
              recipient: true,
              sentAt: true,
              createdAt: true,
              errorMessage: true,
              payload: true,
            },
          })
        : [];

    const latestByMember = new Map<string, (typeof notifications)[number]>();
    for (const n of notifications) {
      if (n.memberId && !latestByMember.has(n.memberId)) {
        latestByMember.set(n.memberId, n);
      }
    }

    const enriched = baseList.map((item) => {
      const notif = latestByMember.get(item.id);
      if (!notif) {
        return { ...item, lastRecoveryEmail: null };
      }
      const p =
        notif.payload && typeof notif.payload === 'object' && !Array.isArray(notif.payload)
          ? (notif.payload as Record<string, unknown>)
          : {};
      return {
        ...item,
        lastRecoveryEmail: {
          status: notif.status,
          templateKey: notif.templateKey,
          recipient: notif.recipient,
          sentAt: notif.sentAt ? notif.sentAt.toISOString() : notif.createdAt.toISOString(),
          errorMessage: notif.errorMessage,
          subject: typeof p.subject === 'string' ? p.subject : null,
          bucket: typeof p.bucket === 'string' ? p.bucket : item.inactivityBucket,
          bodyPreview: typeof p.bodyPreview === 'string' ? p.bodyPreview : null,
        },
      };
    });

    const summary = {
      totalInactive: enriched.length,
      gentle3d: enriched.filter((i) => i.inactivityBucket === 'GENTLE_3D').length,
      gentle7d: enriched.filter((i) => i.inactivityBucket === 'GENTLE_7D').length,
      checkin14d: enriched.filter((i) => i.inactivityBucket === 'CHECKIN_14D').length,
      winback30d: enriched.filter((i) => i.inactivityBucket === 'WINBACK_30D').length,
      emailsSent: enriched.filter((i) => i.lastRecoveryEmail?.status === 'SENT').length,
      emailsFailed: enriched.filter((i) => i.lastRecoveryEmail?.status === 'FAILED').length,
    };

    const q = query.search?.trim().toLowerCase() ?? '';
    const filtered = enriched.filter((item) => {
      if (query.bucket !== 'ALL' && item.inactivityBucket !== query.bucket) return false;
      if (query.mailStatus === 'SENT' && item.lastRecoveryEmail?.status !== 'SENT') return false;
      if (query.mailStatus === 'FAILED' && item.lastRecoveryEmail?.status !== 'FAILED')
        return false;
      if (query.mailStatus === 'NOT_SENT' && item.lastRecoveryEmail !== null) return false;
      if (q) {
        const hay = `${item.fullName} ${item.memberCode} ${item.phone} ${item.email}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / query.limit));
    const safePage = Math.min(Math.max(1, query.page), totalPages);
    const start = (safePage - 1) * query.limit;

    return {
      summary,
      items: filtered.slice(start, start + query.limit),
      pagination: {
        page: safePage,
        limit: query.limit,
        total,
        totalPages,
      },
    };
  }
}
