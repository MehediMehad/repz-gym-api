import {
  MemberStatus,
  MembershipStatus,
  PaymentAllocationType,
  PaymentMethod,
  PaymentSubmittedBy,
  Prisma,
  UserRole,
  VerificationStatus,
} from '@prisma/client';
import { prisma } from '../../config/database';
import { AppError } from '../../utils/AppError';
import { generateReceiptNumber } from '../../utils/codes';
import { generateTemporaryPassword, hashPassword } from '../../utils/password';
import { normalizeBdPhone, normalizeTrxId } from '../../utils/phone';
import { AuditService } from '../audit/audit.service';
import {
  emitPaymentSubmitted,
  emitPaymentVerified,
  resolveOwnerEmail,
} from '../automation/n8n.webhook';
import type { ManualPaymentInput } from './payments.schema';

export interface ListPaymentsParams {
  page: number;
  limit: number;
  status?: VerificationStatus;
  method?: PaymentMethod;
  search?: string;
}

function serializePayment(p: {
  id: string;
  memberId: string;
  membershipId: string | null;
  paymentMethod: PaymentMethod;
  senderNumber: string | null;
  receiverNumber: string | null;
  amount: Prisma.Decimal;
  trxId: string | null;
  submittedBy: PaymentSubmittedBy;
  verificationStatus: VerificationStatus;
  allocationType: PaymentAllocationType;
  verifiedAt: Date | null;
  rejectionReason: string | null;
  receiptNumber: string | null;
  note: string | null;
  createdAt: Date;
  member: {
    id: string;
    memberCode: string;
    fullName: string;
    phone: string;
    email: string;
    status: MemberStatus;
  };
  membership: {
    id: string;
    priceSnapshot: Prisma.Decimal;
    amountPaid: Prisma.Decimal;
    expiryDate: Date;
    status: MembershipStatus;
    plan: { name: string; durationDays: number };
  } | null;
  verifiedBy: { id: string; fullName: string; role: UserRole } | null;
}) {
  return {
    id: p.id,
    memberId: p.memberId,
    membershipId: p.membershipId,
    paymentMethod: p.paymentMethod,
    senderNumber: p.senderNumber,
    receiverNumber: p.receiverNumber,
    amount: Number(p.amount),
    trxId: p.trxId,
    submittedBy: p.submittedBy,
    verificationStatus: p.verificationStatus,
    allocationType: p.allocationType,
    verifiedAt: p.verifiedAt,
    rejectionReason: p.rejectionReason,
    receiptNumber: p.receiptNumber,
    note: p.note,
    createdAt: p.createdAt,
    member: p.member,
    membership: p.membership
      ? {
          id: p.membership.id,
          planName: p.membership.plan.name,
          durationDays: p.membership.plan.durationDays,
          priceSnapshot: Number(p.membership.priceSnapshot),
          amountPaid: Number(p.membership.amountPaid),
          status: p.membership.status,
        }
      : null,
    verifiedBy: p.verifiedBy,
  };
}

const paymentInclude = {
  member: {
    select: {
      id: true,
      memberCode: true,
      fullName: true,
      phone: true,
      email: true,
      status: true,
    },
  },
  membership: {
    select: {
      id: true,
      priceSnapshot: true,
      amountPaid: true,
      expiryDate: true,
      status: true,
      plan: { select: { name: true, durationDays: true } },
    },
  },
  verifiedBy: {
    select: { id: true, fullName: true, role: true },
  },
} as const;

export class PaymentsService {
  static async list(params: ListPaymentsParams) {
    const skip = (params.page - 1) * params.limit;
    const where: Prisma.PaymentWhereInput = {
      ...(params.status ? { verificationStatus: params.status } : {}),
      ...(params.method ? { paymentMethod: params.method } : {}),
      ...(params.search
        ? {
            OR: [
              { trxId: { contains: params.search, mode: 'insensitive' } },
              { senderNumber: { contains: params.search, mode: 'insensitive' } },
              { receiptNumber: { contains: params.search, mode: 'insensitive' } },
              { member: { fullName: { contains: params.search, mode: 'insensitive' } } },
              { member: { phone: { contains: params.search, mode: 'insensitive' } } },
              { member: { memberCode: { contains: params.search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      prisma.payment.findMany({
        where,
        skip,
        take: params.limit,
        orderBy: { createdAt: 'desc' },
        include: paymentInclude,
      }),
      prisma.payment.count({ where }),
    ]);

    return {
      items: items.map(serializePayment),
      pagination: {
        page: params.page,
        limit: params.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / params.limit)),
      },
    };
  }

  static async verificationQueue() {
    const items = await prisma.payment.findMany({
      where: { verificationStatus: VerificationStatus.PENDING_VERIFICATION },
      orderBy: { createdAt: 'asc' },
      take: 100,
      include: paymentInclude,
    });

    return items.map(serializePayment);
  }

  static async recordManual(
    input: ManualPaymentInput,
    actor: { id: string; role: UserRole },
    meta: { ipAddress?: string | null; userAgent?: string | null }
  ) {
    const member = await prisma.member.findUnique({
      where: { id: input.memberId },
      select: { id: true, memberCode: true },
    });
    if (!member) {
      throw AppError.notFound('Member not found.');
    }

    const isDigital =
      input.paymentMethod === PaymentMethod.BKASH || input.paymentMethod === PaymentMethod.NAGAD;
    const normalizedSender =
      isDigital && input.senderNumber ? normalizeBdPhone(input.senderNumber) : null;
    const normalizedTrx = isDigital && input.trxId ? normalizeTrxId(input.trxId) : null;

    if (normalizedTrx) {
      const existing = await prisma.payment.findUnique({
        where: { trxId: normalizedTrx },
        select: { id: true },
      });
      if (existing) {
        throw AppError.conflict('This Transaction ID (TrxID) has already been recorded.');
      }
    }

    let receiverNumber: string | null = null;
    if (isDigital) {
      const settings = await prisma.paymentSettings.findUnique({
        where: { singletonKey: 'DEFAULT' },
        select: { bkashNumber: true, nagadNumber: true },
      });
      receiverNumber =
        input.paymentMethod === PaymentMethod.BKASH
          ? (settings?.bkashNumber ?? null)
          : (settings?.nagadNumber ?? null);
    }

    let membershipId = input.membershipId ?? null;
    if (!membershipId) {
      const latestMembership = await prisma.membership.findFirst({
        where: { memberId: member.id, status: { not: MembershipStatus.CANCELLED } },
        orderBy: { createdAt: 'desc' },
        select: { id: true },
      });
      membershipId = latestMembership?.id ?? null;
    }

    const payment = await prisma.payment.create({
      data: {
        memberId: member.id,
        membershipId,
        paymentMethod: input.paymentMethod,
        senderNumber: normalizedSender,
        receiverNumber,
        amount: new Prisma.Decimal(input.amount.toFixed(2)),
        trxId: normalizedTrx,
        submittedBy: PaymentSubmittedBy.ADMIN,
        verificationStatus: VerificationStatus.PENDING_VERIFICATION,
        note: input.note ?? null,
      },
      include: paymentInclude,
    });

    await AuditService.record({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'PAYMENT_MANUAL_SUBMITTED',
      entityType: 'Payment',
      entityId: payment.id,
      metadata: {
        memberCode: member.memberCode,
        method: payment.paymentMethod,
        amount: Number(payment.amount),
        trxId: payment.trxId,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    const ownerEmail = await resolveOwnerEmail();
    emitPaymentSubmitted({
      source: 'ADMIN_MANUAL',
      payment: {
        id: payment.id,
        method: payment.paymentMethod,
        senderNumber: payment.senderNumber,
        receiverNumber: payment.receiverNumber,
        amount: Number(payment.amount),
        trxId: payment.trxId,
        note: payment.note,
      },
      member: {
        id: payment.member.id,
        memberCode: payment.member.memberCode,
        fullName: payment.member.fullName,
        phone: payment.member.phone,
      },
      planName: payment.membership?.plan.name ?? '—',
      ownerEmail,
    });

    return serializePayment(payment);
  }

  /**
   * Atomically confirms a PENDING_VERIFICATION payment (prevents double-confirm race conditions).
   */
  static async confirm(
    id: string,
    actor: { id: string; role: UserRole },
    meta: { ipAddress?: string | null; userAgent?: string | null }
  ) {
    const receiptNumber = generateReceiptNumber();
    const verifiedAt = new Date();

    // Only hash a temporary password when the member genuinely needs a new portal User account.
    const preCheck = await prisma.payment.findUnique({
      where: { id },
      select: { member: { select: { userId: true, email: true } } },
    });
    if (!preCheck) {
      throw AppError.notFound('Payment not found.');
    }

    let tempPassword: string | null = null;
    let tempPasswordHash: string | null = null;
    if (!preCheck.member.userId) {
      const existingUser = await prisma.user.findUnique({
        where: { email: preCheck.member.email },
        select: { id: true },
      });
      if (!existingUser) {
        tempPassword = generateTemporaryPassword();
        tempPasswordHash = await hashPassword(tempPassword);
      }
    }

    const { updated, portalCredentials } = await prisma.$transaction(async (tx) => {
      const existing = await tx.payment.findUnique({
        where: { id },
        include: {
          member: {
            select: {
              id: true,
              userId: true,
              fullName: true,
              email: true,
              phone: true,
            },
          },
          membership: {
            select: {
              id: true,
              priceSnapshot: true,
              status: true,
            },
          },
        },
      });

      if (!existing) {
        throw AppError.notFound('Payment not found.');
      }

      const conditional = await tx.payment.updateMany({
        where: {
          id,
          verificationStatus: VerificationStatus.PENDING_VERIFICATION,
        },
        data: {
          verificationStatus: VerificationStatus.CONFIRMED,
          verifiedById: actor.id,
          verifiedAt,
          receiptNumber: existing.receiptNumber ?? receiptNumber,
          rejectionReason: null,
        },
      });

      if (conditional.count !== 1) {
        throw AppError.conflict('This payment has already been verified or rejected.');
      }

      if (existing.membershipId && existing.membership) {
        const confirmedAgg = await tx.payment.aggregate({
          where: {
            membershipId: existing.membershipId,
            verificationStatus: VerificationStatus.CONFIRMED,
            allocationType: { not: PaymentAllocationType.REFUND },
          },
          _sum: { amount: true },
        });

        const totalPaid = confirmedAgg._sum.amount ?? new Prisma.Decimal('0.00');
        const isPartial = totalPaid.lt(existing.membership.priceSnapshot);

        await tx.payment.update({
          where: { id },
          data: {
            allocationType: isPartial ? PaymentAllocationType.PARTIAL : PaymentAllocationType.FULL,
          },
        });

        await tx.membership.update({
          where: { id: existing.membershipId },
          data: {
            amountPaid: totalPaid,
            status: MembershipStatus.ACTIVE,
          },
        });
      }

      // Option 1: Auto-provision Member Portal login on first confirmation.
      let provisionedCredentials: { email: string; temporaryPassword: string } | null = null;
      let linkedUserId = existing.member.userId;

      if (!linkedUserId) {
        const existingUser = await tx.user.findUnique({
          where: { email: existing.member.email },
          select: { id: true },
        });

        if (existingUser) {
          linkedUserId = existingUser.id;
        } else {
          const passwordToUse = tempPassword ?? generateTemporaryPassword();
          const hashToUse = tempPasswordHash ?? (await hashPassword(passwordToUse));
          const createdUser = await tx.user.create({
            data: {
              fullName: existing.member.fullName,
              email: existing.member.email,
              phone: existing.member.phone,
              passwordHash: hashToUse,
              role: UserRole.MEMBER,
              isActive: true,
            },
            select: { id: true, email: true },
          });
          linkedUserId = createdUser.id;
          provisionedCredentials = {
            email: createdUser.email,
            temporaryPassword: passwordToUse,
          };
        }
      }

      await tx.member.update({
        where: { id: existing.memberId },
        data: {
          status: MemberStatus.ACTIVE,
          userId: linkedUserId,
        },
      });

      const refreshed = await tx.payment.findUniqueOrThrow({
        where: { id },
        include: paymentInclude,
      });

      return { updated: refreshed, portalCredentials: provisionedCredentials };
    });

    await AuditService.record({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'PAYMENT_CONFIRMED',
      entityType: 'Payment',
      entityId: updated.id,
      metadata: {
        memberCode: updated.member.memberCode,
        amount: Number(updated.amount),
        method: updated.paymentMethod,
        trxId: updated.trxId,
        receiptNumber: updated.receiptNumber,
        portalAccountCreated: Boolean(portalCredentials),
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    const ownerEmail = await resolveOwnerEmail();
    emitPaymentVerified({
      eventType: 'payment.confirmed',
      payment: {
        id: updated.id,
        receiptNumber: updated.receiptNumber,
        method: updated.paymentMethod,
        amount: Number(updated.amount),
        trxId: updated.trxId,
        rejectionReason: null,
      },
      member: {
        id: updated.member.id,
        memberCode: updated.member.memberCode,
        fullName: updated.member.fullName,
        email: updated.member.email,
      },
      membership: {
        planName: updated.membership?.plan.name ?? '—',
        expiryDate: updated.membership
          ? updated.membership.expiryDate.toISOString().slice(0, 10)
          : null,
      },
      portalAccountCreated: Boolean(portalCredentials),
      ownerEmail,
    });

    return {
      payment: serializePayment(updated),
      portalCredentials,
    };
  }

  /**
   * Atomically rejects a PENDING_VERIFICATION payment with a required reason.
   */
  static async reject(
    id: string,
    reason: string,
    actor: { id: string; role: UserRole },
    meta: { ipAddress?: string | null; userAgent?: string | null }
  ) {
    const verifiedAt = new Date();

    const updated = await prisma.$transaction(async (tx) => {
      const conditional = await tx.payment.updateMany({
        where: {
          id,
          verificationStatus: VerificationStatus.PENDING_VERIFICATION,
        },
        data: {
          verificationStatus: VerificationStatus.REJECTED,
          verifiedById: actor.id,
          verifiedAt,
          rejectionReason: reason,
        },
      });

      if (conditional.count !== 1) {
        const exists = await tx.payment.findUnique({ where: { id }, select: { id: true } });
        if (!exists) {
          throw AppError.notFound('Payment not found.');
        }
        throw AppError.conflict('This payment has already been verified or rejected.');
      }

      return tx.payment.findUniqueOrThrow({
        where: { id },
        include: paymentInclude,
      });
    });

    await AuditService.record({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'PAYMENT_REJECTED',
      entityType: 'Payment',
      entityId: updated.id,
      metadata: {
        memberCode: updated.member.memberCode,
        amount: Number(updated.amount),
        trxId: updated.trxId,
        reason,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    const ownerEmail = await resolveOwnerEmail();
    emitPaymentVerified({
      eventType: 'payment.rejected',
      payment: {
        id: updated.id,
        receiptNumber: null,
        method: updated.paymentMethod,
        amount: Number(updated.amount),
        trxId: updated.trxId,
        rejectionReason: reason,
      },
      member: {
        id: updated.member.id,
        memberCode: updated.member.memberCode,
        fullName: updated.member.fullName,
        email: updated.member.email,
      },
      membership: {
        planName: updated.membership?.plan.name ?? '—',
        expiryDate: updated.membership
          ? updated.membership.expiryDate.toISOString().slice(0, 10)
          : null,
      },
      portalAccountCreated: false,
      ownerEmail,
    });

    return serializePayment(updated);
  }

  static async getReceipt(id: string) {
    const [payment, gym] = await Promise.all([
      prisma.payment.findUnique({
        where: { id },
        include: paymentInclude,
      }),
      prisma.gymSettings.findUnique({
        where: { singletonKey: 'DEFAULT' },
        select: {
          name: true,
          phone: true,
          email: true,
          address: true,
        },
      }),
    ]);

    if (!payment) {
      throw AppError.notFound('Payment not found.');
    }

    return {
      gym: gym ?? { name: 'Repz Gym', phone: null, email: null, address: null },
      payment: serializePayment(payment),
    };
  }
}
