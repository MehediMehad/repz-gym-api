import {
  MemberStatus,
  MembershipStatus,
  PaymentMethod,
  PaymentSubmittedBy,
  Prisma,
  VerificationStatus,
} from '@prisma/client';
import { prisma } from '../../config/database';
import { AppError } from '../../utils/AppError';
import { generateMemberCode, generateQrToken } from '../../utils/codes';
import { normalizeBdPhone, normalizeTrxId } from '../../utils/phone';
import { AuditService } from '../audit/audit.service';
import { resolveOwnerEmail, triggerN8nWebhook } from '../automation/n8n.webhook';
import type { PublicJoinInput } from './public.schema';

export class PublicService {
  static async getGymInfo() {
    const [gymSettings, plans, trainers] = await Promise.all([
      prisma.gymSettings.findUnique({
        where: { singletonKey: 'DEFAULT' },
        select: {
          name: true,
          tagline: true,
          description: true,
          phone: true,
          whatsapp: true,
          email: true,
          address: true,
          mapUrl: true,
          logoUrl: true,
          openHours: true,
        },
      }),
      prisma.membershipPlan.findMany({
        where: { isActive: true, isPublic: true },
        orderBy: [{ sortOrder: 'asc' }, { price: 'asc' }],
        select: {
          id: true,
          name: true,
          slug: true,
          description: true,
          durationType: true,
          durationDays: true,
          price: true,
          benefits: true,
        },
      }),
      prisma.trainer.findMany({
        where: { isActive: true, isPublic: true },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          specialization: true,
          bio: true,
          experienceYrs: true,
          schedule: true,
          photoUrl: true,
          user: {
            select: {
              fullName: true,
            },
          },
        },
      }),
    ]);

    return {
      gym: gymSettings ?? {
        name: 'Repz Gym',
        tagline: 'Train Smarter. Track Better. Grow Stronger.',
        description:
          'Modern single-gym fitness facility with smart QR attendance, dedicated trainers, and automated member care.',
        phone: null,
        whatsapp: null,
        email: null,
        address: null,
        mapUrl: null,
        logoUrl: null,
        openHours: '6:00 AM - 10:30 PM',
      },
      plans: plans.map((plan) => ({
        ...plan,
        price: Number(plan.price),
      })),
      trainers: trainers.map((trainer) => ({
        id: trainer.id,
        fullName: trainer.user.fullName,
        specialization: trainer.specialization,
        bio: trainer.bio,
        experienceYrs: trainer.experienceYrs,
        schedule: trainer.schedule,
        photoUrl: trainer.photoUrl,
      })),
    };
  }

  static async getPaymentMethods() {
    const settings = await prisma.paymentSettings.findUnique({
      where: { singletonKey: 'DEFAULT' },
      select: {
        bkashNumber: true,
        bkashLabel: true,
        nagadNumber: true,
        nagadLabel: true,
        instructionsBn: true,
        instructionsEn: true,
      },
    });

    return {
      bkash: {
        available: Boolean(settings?.bkashNumber),
        number: settings?.bkashNumber ?? null,
        label: settings?.bkashLabel ?? 'Personal (Send Money)',
      },
      nagad: {
        available: Boolean(settings?.nagadNumber),
        number: settings?.nagadNumber ?? null,
        label: settings?.nagadLabel ?? 'Personal (Send Money)',
      },
      instructionsBn:
        settings?.instructionsBn ??
        'প্রদত্ত bKash বা Nagad পার্সোনাল নম্বরে Send Money করে আপনার Sender Number, Amount এবং TrxID সাবমিট করুন। অ্যাডমিন যাচাই করে কনফার্ম করলে আপনার মেম্বারশিপ Active হবে।',
      instructionsEn:
        settings?.instructionsEn ??
        'Send Money to the listed personal bKash or Nagad number, then submit your sender number, amount paid, and TrxID. Your membership activates after admin verification.',
    };
  }

  static async joinMember(
    input: PublicJoinInput,
    meta: { ipAddress?: string | null; userAgent?: string | null }
  ) {
    // Generic message prevents disclosing whether an existing phone/email belongs to a member.
    const existingMember = await prisma.member.findFirst({
      where: {
        OR: [{ phone: input.phone }, { email: input.email }],
      },
      select: { id: true },
    });

    if (existingMember) {
      throw AppError.conflict(
        'This phone number or email is already registered. Please log in or contact the Repz Gym desk.'
      );
    }

    const plan = await prisma.membershipPlan.findFirst({
      where: {
        slug: input.planSlug,
        isActive: true,
        isPublic: true,
      },
      select: {
        id: true,
        name: true,
        slug: true,
        durationDays: true,
        price: true,
      },
    });

    if (!plan) {
      throw AppError.badRequest('Selected membership plan is unavailable.');
    }

    const isDigitalManual = input.paymentOption === 'BKASH' || input.paymentOption === 'NAGAD';
    const normalizedSender =
      isDigitalManual && input.senderNumber ? normalizeBdPhone(input.senderNumber) : null;
    const normalizedTrx = isDigitalManual && input.trxId ? normalizeTrxId(input.trxId) : null;

    if (isDigitalManual && normalizedTrx) {
      const existingPayment = await prisma.payment.findUnique({
        where: { trxId: normalizedTrx },
        select: { id: true },
      });
      if (existingPayment) {
        throw AppError.conflict(
          'This Transaction ID (TrxID) has already been submitted. Please double-check your SMS or contact the gym.'
        );
      }
    }

    const paymentSettings = isDigitalManual
      ? await prisma.paymentSettings.findUnique({
          where: { singletonKey: 'DEFAULT' },
          select: { bkashNumber: true, nagadNumber: true },
        })
      : null;

    const receiverNumber =
      input.paymentOption === 'BKASH'
        ? (paymentSettings?.bkashNumber ?? null)
        : input.paymentOption === 'NAGAD'
          ? (paymentSettings?.nagadNumber ?? null)
          : null;

    if (isDigitalManual && !receiverNumber) {
      throw AppError.badRequest(
        `${input.paymentOption} payment is temporarily unavailable. Please choose another method or pay at the gym.`
      );
    }

    const memberCode = generateMemberCode();
    const qrToken = generateQrToken();
    const startDate = new Date();
    const expiryDate = new Date(startDate.getTime() + plan.durationDays * 24 * 60 * 60 * 1000);

    const result = await prisma.$transaction(async (tx) => {
      const member = await tx.member.create({
        data: {
          memberCode,
          qrToken,
          fullName: input.fullName,
          phone: input.phone,
          email: input.email,
          address: input.address ?? null,
          status: MemberStatus.PENDING,
          joiningDate: startDate,
        },
        select: {
          id: true,
          memberCode: true,
          fullName: true,
          status: true,
        },
      });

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
        select: {
          id: true,
          status: true,
        },
      });

      let paymentSummary: {
        id: string;
        method: PaymentMethod;
        senderNumber: string | null;
        receiverNumber: string | null;
        amount: number;
        trxId: string | null;
        verificationStatus: VerificationStatus;
      } | null = null;

      if (isDigitalManual && normalizedSender && normalizedTrx && input.amount !== undefined) {
        const payment = await tx.payment.create({
          data: {
            memberId: member.id,
            membershipId: membership.id,
            paymentMethod:
              input.paymentOption === 'BKASH' ? PaymentMethod.BKASH : PaymentMethod.NAGAD,
            senderNumber: normalizedSender,
            receiverNumber,
            amount: new Prisma.Decimal(input.amount.toFixed(2)),
            trxId: normalizedTrx,
            submittedBy: PaymentSubmittedBy.MEMBER,
            verificationStatus: VerificationStatus.PENDING_VERIFICATION,
            note: input.note ?? null,
          },
          select: {
            id: true,
            paymentMethod: true,
            senderNumber: true,
            receiverNumber: true,
            amount: true,
            trxId: true,
            verificationStatus: true,
          },
        });

        paymentSummary = {
          id: payment.id,
          method: payment.paymentMethod,
          senderNumber: payment.senderNumber,
          receiverNumber: payment.receiverNumber,
          amount: Number(payment.amount),
          trxId: payment.trxId,
          verificationStatus: payment.verificationStatus,
        };
      }

      return { member, membership, paymentSummary };
    });

    await AuditService.record({
      action: 'PUBLIC_JOIN_SUBMITTED',
      entityType: 'Member',
      entityId: result.member.id,
      metadata: {
        memberCode: result.member.memberCode,
        planSlug: plan.slug,
        paymentOption: input.paymentOption,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    const ownerEmail = await resolveOwnerEmail();
    triggerN8nWebhook('repz/member-events', {
      eventId: `evt_mem_reg_${result.member.id}`,
      eventType: 'member.registered',
      occurredAt: new Date().toISOString(),
      source: 'PUBLIC_JOIN',
      data: {
        member: {
          id: result.member.id,
          memberCode: result.member.memberCode,
          fullName: result.member.fullName,
          phone: input.phone,
          email: input.email,
          status: result.member.status,
        },
        plan: {
          name: plan.name,
          durationDays: plan.durationDays,
          price: Number(plan.price),
        },
        hasPendingPayment: Boolean(result.paymentSummary),
        gym: {
          name: 'Repz Gym',
          ownerEmail,
          portalUrl: 'https://repz-gym-web.vercel.app/login',
          adminUrl: 'https://repz-gym-web.vercel.app/admin/members',
        },
      },
    });

    if (result.paymentSummary) {
      triggerN8nWebhook('repz/member-events', {
        eventId: `evt_pay_sub_${result.paymentSummary.id}`,
        eventType: 'payment.submitted',
        occurredAt: new Date().toISOString(),
        source: 'PUBLIC_JOIN',
        data: {
          payment: {
            id: result.paymentSummary.id,
            method: result.paymentSummary.method,
            senderNumber: result.paymentSummary.senderNumber,
            receiverNumber: result.paymentSummary.receiverNumber,
            amount: result.paymentSummary.amount,
            trxId: result.paymentSummary.trxId,
            note: input.note ?? null,
          },
          member: {
            id: result.member.id,
            memberCode: result.member.memberCode,
            fullName: result.member.fullName,
            phone: input.phone,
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
    }

    return {
      memberCode: result.member.memberCode,
      fullName: result.member.fullName,
      planName: plan.name,
      planPrice: Number(plan.price),
      durationDays: plan.durationDays,
      memberStatus: result.member.status,
      payment: result.paymentSummary,
      nextStep: isDigitalManual
        ? 'Your payment submission is awaiting manual verification by the Repz Gym admin.'
        : 'Please visit the Repz Gym desk to complete payment and activate your membership.',
    };
  }
}
