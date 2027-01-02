import {
  MembershipStatus,
  PaymentMethod,
  PaymentSubmittedBy,
  Prisma,
  VerificationStatus,
} from '@prisma/client';
import { prisma } from '../../config/database';
import { AppError } from '../../utils/AppError';
import { formatDateOnly } from '../../utils/date';
import { AuditService } from '../audit/audit.service';
import { resolveOwnerEmail, triggerN8nWebhook } from '../automation/n8n.webhook';
import type { MemberProfileUpdateInput, MemberRenewInput } from './member-portal.schema';

export class MemberPortalService {
  /**
   * Resolves the authenticated member ONLY from req.user.id (strict ownership / IDOR protection).
   */
  private static async getOwnMember(userId: string) {
    const member = await prisma.member.findUnique({
      where: { userId },
      select: {
        id: true,
        memberCode: true,
        qrToken: true,
        fullName: true,
        phone: true,
        email: true,
        address: true,
        status: true,
        joiningDate: true,
        lastCheckInAt: true,
        trainer: {
          select: {
            id: true,
            specialization: true,
            user: { select: { fullName: true } },
          },
        },
      },
    });

    if (!member) {
      throw AppError.notFound(
        'No member profile is linked to this login account. Please contact Repz Gym desk.'
      );
    }

    return member;
  }

  static async getDashboard(userId: string) {
    const member = await this.getOwnMember(userId);
    const startOfMonth = new Date();
    startOfMonth.setUTCDate(1);
    startOfMonth.setUTCHours(0, 0, 0, 0);

    const [memberships, payments, monthlyCheckIns, plans] = await Promise.all([
      prisma.membership.findMany({
        where: { memberId: member.id, status: { not: MembershipStatus.CANCELLED } },
        orderBy: { expiryDate: 'desc' },
        include: {
          plan: { select: { id: true, name: true, durationDays: true } },
        },
      }),
      prisma.payment.findMany({
        where: { memberId: member.id },
        orderBy: { createdAt: 'desc' },
        select: {
          amount: true,
          verificationStatus: true,
          allocationType: true,
        },
      }),
      prisma.attendanceLog.count({
        where: {
          memberId: member.id,
          checkInDate: { gte: startOfMonth },
        },
      }),
      prisma.membershipPlan.findMany({
        where: { isActive: true, isPublic: true },
        orderBy: [{ sortOrder: 'asc' }, { price: 'asc' }],
        select: {
          id: true,
          name: true,
          slug: true,
          durationDays: true,
          price: true,
          description: true,
        },
      }),
    ]);

    const currentMembership = memberships[0] ?? null;
    const daysRemaining = currentMembership
      ? Math.max(
          0,
          Math.ceil((currentMembership.expiryDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
        )
      : 0;

    const totalExpected = memberships.reduce((sum, m) => sum + Number(m.priceSnapshot), 0);
    const totalPaid = payments
      .filter((p) => p.verificationStatus === VerificationStatus.CONFIRMED)
      .reduce((sum, p) => {
        const val = Number(p.amount);
        return p.allocationType === 'REFUND' ? sum - val : sum + val;
      }, 0);

    return {
      member: {
        ...member,
        trainer: member.trainer
          ? {
              id: member.trainer.id,
              fullName: member.trainer.user.fullName,
              specialization: member.trainer.specialization,
            }
          : null,
      },
      currentMembership: currentMembership
        ? {
            id: currentMembership.id,
            planName: currentMembership.plan.name,
            durationDays: currentMembership.plan.durationDays,
            startDate: currentMembership.startDate,
            expiryDate: currentMembership.expiryDate,
            daysRemaining,
            priceSnapshot: Number(currentMembership.priceSnapshot),
            amountPaid: Number(currentMembership.amountPaid),
            status: currentMembership.status,
          }
        : null,
      summary: {
        totalExpected,
        totalPaid,
        outstandingBalance: Math.max(0, totalExpected - totalPaid),
        pendingPaymentsCount: payments.filter(
          (p) => p.verificationStatus === VerificationStatus.PENDING_VERIFICATION
        ).length,
        monthlyCheckIns,
      },
      availablePlans: plans.map((p) => ({ ...p, price: Number(p.price) })),
    };
  }

  static async getPayments(userId: string) {
    const member = await this.getOwnMember(userId);

    const payments = await prisma.payment.findMany({
      where: { memberId: member.id },
      orderBy: { createdAt: 'desc' },
      include: {
        membership: {
          select: {
            plan: { select: { name: true, durationDays: true } },
          },
        },
      },
    });

    return payments.map((p) => ({
      id: p.id,
      paymentMethod: p.paymentMethod,
      senderNumber: p.senderNumber,
      amount: Number(p.amount),
      trxId: p.trxId,
      verificationStatus: p.verificationStatus,
      rejectionReason: p.rejectionReason,
      receiptNumber: p.receiptNumber,
      verifiedAt: p.verifiedAt,
      createdAt: p.createdAt,
      planName: p.membership?.plan.name ?? null,
    }));
  }

  static async getOwnReceipt(userId: string, paymentId: string) {
    const member = await this.getOwnMember(userId);

    const [payment, gym] = await Promise.all([
      prisma.payment.findFirst({
        where: { id: paymentId, memberId: member.id },
        include: {
          member: {
            select: {
              id: true,
              memberCode: true,
              fullName: true,
              phone: true,
              status: true,
            },
          },
          membership: {
            select: {
              id: true,
              priceSnapshot: true,
              amountPaid: true,
              status: true,
              plan: { select: { name: true, durationDays: true } },
            },
          },
          verifiedBy: { select: { id: true, fullName: true, role: true } },
        },
      }),
      prisma.gymSettings.findUnique({
        where: { singletonKey: 'DEFAULT' },
        select: { name: true, phone: true, email: true, address: true },
      }),
    ]);

    if (!payment) {
      throw AppError.notFound('Receipt not found.');
    }

    return {
      gym: gym ?? { name: 'Repz Gym', phone: null, email: null, address: null },
      payment: {
        ...payment,
        amount: Number(payment.amount),
        membership: payment.membership
          ? {
              ...payment.membership,
              planName: payment.membership.plan.name,
              durationDays: payment.membership.plan.durationDays,
              priceSnapshot: Number(payment.membership.priceSnapshot),
              amountPaid: Number(payment.membership.amountPaid),
            }
          : null,
      },
    };
  }

  static async submitRenewal(userId: string, input: MemberRenewInput) {
    const member = await this.getOwnMember(userId);

    const [plan, existingTrx, paymentSettings, latestActive] = await Promise.all([
      prisma.membershipPlan.findFirst({
        where: { id: input.planId, isActive: true, isPublic: true },
        select: { id: true, name: true, durationDays: true, price: true },
      }),
      prisma.payment.findUnique({
        where: { trxId: input.trxId },
        select: { id: true },
      }),
      prisma.paymentSettings.findUnique({
        where: { singletonKey: 'DEFAULT' },
        select: { bkashNumber: true, nagadNumber: true },
      }),
      prisma.membership.findFirst({
        where: {
          memberId: member.id,
          status: MembershipStatus.ACTIVE,
          expiryDate: { gt: new Date() },
        },
        orderBy: { expiryDate: 'desc' },
        select: { expiryDate: true },
      }),
    ]);

    if (!plan) {
      throw AppError.badRequest('Selected membership plan is unavailable.');
    }

    if (existingTrx) {
      throw AppError.conflict('This Transaction ID (TrxID) has already been submitted.');
    }

    const receiverNumber =
      input.paymentMethod === 'BKASH'
        ? (paymentSettings?.bkashNumber ?? null)
        : (paymentSettings?.nagadNumber ?? null);

    if (!receiverNumber) {
      throw AppError.badRequest(
        `${input.paymentMethod} payment is currently unavailable. Please contact Repz Gym.`
      );
    }

    const startDate = latestActive ? latestActive.expiryDate : new Date();
    const expiryDate = new Date(startDate.getTime() + plan.durationDays * 24 * 60 * 60 * 1000);

    const payment = await prisma.$transaction(async (tx) => {
      const membership = await tx.membership.create({
        data: {
          memberId: member.id,
          planId: plan.id,
          startDate,
          expiryDate,
          priceSnapshot: plan.price,
          amountPaid: new Prisma.Decimal('0.00'),
          status: MembershipStatus.PENDING,
        },
      });

      return tx.payment.create({
        data: {
          memberId: member.id,
          membershipId: membership.id,
          paymentMethod:
            input.paymentMethod === 'BKASH' ? PaymentMethod.BKASH : PaymentMethod.NAGAD,
          senderNumber: input.senderNumber,
          receiverNumber,
          amount: new Prisma.Decimal(input.amount.toFixed(2)),
          trxId: input.trxId,
          submittedBy: PaymentSubmittedBy.MEMBER,
          verificationStatus: VerificationStatus.PENDING_VERIFICATION,
          note: input.note ?? null,
        },
      });
    });

    await AuditService.record({
      actorUserId: userId,
      action: 'MEMBER_RENEWAL_SUBMITTED',
      entityType: 'Payment',
      entityId: payment.id,
      metadata: {
        memberCode: member.memberCode,
        planName: plan.name,
        method: input.paymentMethod,
        amount: input.amount,
        trxId: input.trxId,
      },
    });

    const ownerEmail = await resolveOwnerEmail();
    triggerN8nWebhook('repz/member-events', {
      eventId: `evt_pay_sub_${payment.id}`,
      eventType: 'payment.submitted',
      occurredAt: new Date().toISOString(),
      source: 'MEMBER_RENEWAL',
      data: {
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
          id: member.id,
          memberCode: member.memberCode,
          fullName: member.fullName,
          phone: member.phone,
        },
        plan: {
          name: plan.name,
        },
        gym: {
          name: 'Repz Gym',
          ownerEmail,
          paymentsUrl: 'https://repz-gym-web.vercel.app/admin/payments',
        },
      },
    });

    return {
      id: payment.id,
      planName: plan.name,
      paymentMethod: payment.paymentMethod,
      amount: Number(payment.amount),
      trxId: payment.trxId,
      verificationStatus: payment.verificationStatus,
    };
  }

  static async getAttendance(userId: string) {
    const member = await this.getOwnMember(userId);
    const items = await prisma.attendanceLog.findMany({
      where: { memberId: member.id },
      orderBy: { checkInAt: 'desc' },
      take: 60,
    });

    return items.map((item) => ({
      id: item.id,
      date: formatDateOnly(item.checkInDate),
      checkInAt: item.checkInAt,
      checkOutAt: item.checkOutAt,
      method: item.method,
    }));
  }

  static async getWorkout(userId: string) {
    const member = await this.getOwnMember(userId);
    const assignment = await prisma.memberWorkoutPlan.findFirst({
      where: { memberId: member.id, isActive: true },
      orderBy: { createdAt: 'desc' },
      include: {
        workoutPlan: true,
        assignedByTrainer: {
          select: {
            user: { select: { fullName: true } },
          },
        },
      },
    });

    if (!assignment) {
      return null;
    }

    return {
      id: assignment.id,
      notes: assignment.notes,
      startDate: assignment.startDate,
      assignedBy: assignment.assignedByTrainer?.user.fullName ?? 'Repz Gym Admin',
      plan: {
        id: assignment.workoutPlan.id,
        title: assignment.workoutPlan.title,
        goal: assignment.workoutPlan.goal,
        difficulty: assignment.workoutPlan.difficulty,
        description: assignment.workoutPlan.description,
        days: assignment.workoutPlan.days,
      },
    };
  }

  static async updateProfile(userId: string, input: MemberProfileUpdateInput) {
    const member = await this.getOwnMember(userId);

    const updated = await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { fullName: input.fullName },
      });

      return tx.member.update({
        where: { id: member.id },
        data: {
          fullName: input.fullName,
          address: input.address ?? null,
        },
        select: {
          id: true,
          fullName: true,
          email: true,
          phone: true,
          address: true,
        },
      });
    });

    return updated;
  }
}
