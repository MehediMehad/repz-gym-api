import {
  FreezeStatus,
  MemberStatus,
  MembershipStatus,
  Prisma,
  VerificationStatus,
} from '@prisma/client';
import { prisma } from '../../config/database';
import { env } from '../../config/env';
import type {
  DuePaymentsQuery,
  InactiveMembersQuery,
  ListAutomationLogsQuery,
  SaveAutomationLogsInput,
} from './automation.schema';
import { resolveOwnerEmail } from './n8n.webhook';

const DAY_MS = 24 * 60 * 60 * 1000;

function getDhakaTodayStartUtc(): Date {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const dateStr = formatter.format(new Date()); // YYYY-MM-DD
  return new Date(`${dateStr}T00:00:00.000Z`);
}

function toDhakaDateKey(date: Date): Date {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return new Date(`${formatter.format(date)}T00:00:00.000Z`);
}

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

  static async getExpiringMembers(offsetsRaw?: string) {
    const allowedOffsets = (offsetsRaw ?? '7,3,1,0,-3')
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n >= -30 && n <= 60);

    const offsets = allowedOffsets.length > 0 ? allowedOffsets : [7, 3, 1, 0, -3];
    const offsetSet = new Set(offsets);
    const minOffset = Math.min(...offsets);
    const maxOffset = Math.max(...offsets);

    const todayDhaka = getDhakaTodayStartUtc();
    const rangeStart = new Date(todayDhaka.getTime() + (minOffset - 1) * DAY_MS);
    const rangeEnd = new Date(todayDhaka.getTime() + (maxOffset + 2) * DAY_MS);

    const [memberships, ownerEmail] = await Promise.all([
      prisma.membership.findMany({
        where: {
          status: { in: [MembershipStatus.ACTIVE, MembershipStatus.EXPIRED] },
          expiryDate: { gte: rangeStart, lt: rangeEnd },
        },
        select: {
          id: true,
          status: true,
          expiryDate: true,
          plan: { select: { name: true, price: true } },
          member: {
            select: {
              id: true,
              memberCode: true,
              fullName: true,
              email: true,
              payments: {
                where: { verificationStatus: VerificationStatus.PENDING_VERIFICATION },
                select: { id: true },
                take: 1,
              },
            },
          },
        },
      }),
      resolveOwnerEmail(),
    ]);

    const candidates = memberships
      .map((m) => {
        const expDay = toDhakaDateKey(m.expiryDate);
        const daysLeft = Math.round((expDay.getTime() - todayDhaka.getTime()) / DAY_MS);
        return { m, daysLeft, expiryStr: expDay.toISOString().slice(0, 10) };
      })
      .filter(({ m, daysLeft }) => {
        if (!offsetSet.has(daysLeft)) return false;
        if (daysLeft >= 0 && m.status !== MembershipStatus.ACTIVE) return false;
        if (m.member.payments.length > 0) return false;
        return true;
      });

    if (candidates.length === 0) {
      return {
        date: todayDhaka.toISOString().slice(0, 10),
        ownerEmail,
        items: [],
      };
    }

    const dedupeKeys = candidates.map((c) => `WF03:EXPIRY:${c.daysLeft}:${c.m.id}`);
    const alreadySent = await prisma.notification.findMany({
      where: {
        dedupeKey: { in: dedupeKeys },
        status: 'SENT',
      },
      select: { dedupeKey: true },
    });
    const sentSet = new Set(alreadySent.map((n) => n.dedupeKey));

    const items = candidates
      .filter((c) => !sentSet.has(`WF03:EXPIRY:${c.daysLeft}:${c.m.id}`))
      .map((c) => ({
        membershipId: c.m.id,
        daysLeft: c.daysLeft,
        expiryDate: c.expiryStr,
        planName: c.m.plan.name,
        planPrice: Number(c.m.plan.price),
        member: {
          id: c.m.member.id,
          memberCode: c.m.member.memberCode,
          fullName: c.m.member.fullName,
          email: c.m.member.email,
        },
        dedupeKey: `WF03:EXPIRY:${c.daysLeft}:${c.m.id}`,
        templateKey: c.daysLeft < 0 ? 'MEMBER_EXPIRY_EXPIRED_V1' : 'MEMBER_EXPIRY_REMINDER_V1',
        renewUrl: `${env.frontendUrl}/member/payments`,
      }));

    return {
      date: todayDhaka.toISOString().slice(0, 10),
      ownerEmail,
      items,
    };
  }

  static async getDuePayments(query: DuePaymentsQuery) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const now = new Date();
    const todayDhaka = getDhakaTodayStartUtc();
    const todayStr = todayDhaka.toISOString().slice(0, 10);
    const pendingCutoff = new Date(now.getTime() - query.pendingHours * 60 * 60 * 1000);
    const rejectedCutoff = new Date(now.getTime() - query.rejectedDays * DAY_MS);

    const [activeMemberships, rejectedPayments, stalePendingPayments, ownerEmail] =
      await Promise.all([
        prisma.membership.findMany({
          where: {
            status: { in: [MembershipStatus.ACTIVE, MembershipStatus.PENDING] },
          },
          select: {
            id: true,
            startDate: true,
            priceSnapshot: true,
            amountPaid: true,
            plan: { select: { name: true } },
            member: {
              select: {
                id: true,
                memberCode: true,
                fullName: true,
                email: true,
                payments: {
                  where: { verificationStatus: VerificationStatus.PENDING_VERIFICATION },
                  select: { id: true },
                  take: 1,
                },
              },
            },
          },
        }),
        prisma.payment.findMany({
          where: {
            verificationStatus: VerificationStatus.REJECTED,
            verifiedAt: { gte: rejectedCutoff },
          },
          select: {
            id: true,
            amount: true,
            paymentMethod: true,
            trxId: true,
            rejectionReason: true,
            createdAt: true,
            verifiedAt: true,
            membership: {
              select: {
                plan: { select: { name: true } },
                priceSnapshot: true,
                amountPaid: true,
              },
            },
            member: {
              select: {
                id: true,
                memberCode: true,
                fullName: true,
                email: true,
                payments: {
                  where: {
                    verificationStatus: {
                      in: [VerificationStatus.PENDING_VERIFICATION, VerificationStatus.CONFIRMED],
                    },
                  },
                  select: { createdAt: true },
                  orderBy: { createdAt: 'desc' },
                  take: 1,
                },
              },
            },
          },
        }),
        prisma.payment.findMany({
          where: {
            verificationStatus: VerificationStatus.PENDING_VERIFICATION,
            createdAt: { lte: pendingCutoff },
          },
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            amount: true,
            paymentMethod: true,
            trxId: true,
            createdAt: true,
            member: {
              select: {
                memberCode: true,
                fullName: true,
              },
            },
          },
        }),
        resolveOwnerEmail(),
      ]);

    const memberCandidates: Array<{
      type: 'PARTIAL_DUE' | 'REJECTED_UNRESOLVED';
      referenceId: string;
      member: { id: string; memberCode: string; fullName: string; email: string };
      planName: string;
      priceSnapshot: number;
      amountPaid: number;
      dueAmount: number;
      daysPending: number;
      rejectionReason: string | null;
      trxId: string | null;
      paymentMethod: string | null;
      actionUrl: string;
      dedupeKey: string;
      templateKey: string;
    }> = [];

    const overdueDue: Array<{
      membershipId: string;
      memberName: string;
      memberCode: string;
      planName: string;
      dueAmount: number;
      daysPending: number;
    }> = [];

    const actionUrl = `${env.frontendUrl}/member/payments`;
    const adminPaymentsUrl = `${env.frontendUrl}/admin/payments`;

    for (const m of activeMemberships) {
      const priceSnapshot = Number(m.priceSnapshot);
      const amountPaid = Number(m.amountPaid);
      const dueAmount = Number((priceSnapshot - amountPaid).toFixed(2));
      if (dueAmount <= 0) continue;
      if (m.member.payments.length > 0) continue;

      const startDay = toDhakaDateKey(m.startDate);
      const daysPending = Math.max(
        0,
        Math.round((todayDhaka.getTime() - startDay.getTime()) / DAY_MS)
      );

      if (daysPending >= query.dueOverdueDays) {
        overdueDue.push({
          membershipId: m.id,
          memberName: m.member.fullName,
          memberCode: m.member.memberCode,
          planName: m.plan.name,
          dueAmount,
          daysPending,
        });
      }

      if (!emailRegex.test(m.member.email.trim())) continue;

      memberCandidates.push({
        type: 'PARTIAL_DUE',
        referenceId: m.id,
        member: {
          id: m.member.id,
          memberCode: m.member.memberCode,
          fullName: m.member.fullName,
          email: m.member.email.trim().toLowerCase(),
        },
        planName: m.plan.name,
        priceSnapshot,
        amountPaid,
        dueAmount,
        daysPending,
        rejectionReason: null,
        trxId: null,
        paymentMethod: null,
        actionUrl,
        dedupeKey: `WF04:PARTIAL_DUE:${m.id}:${todayStr}`,
        templateKey: 'MEMBER_PARTIAL_DUE_REMINDER_V1',
      });
    }

    for (const p of rejectedPayments) {
      const latestOther = p.member.payments[0];
      if (latestOther && latestOther.createdAt.getTime() > p.createdAt.getTime()) continue;
      if (!emailRegex.test(p.member.email.trim())) continue;

      const refDate = p.verifiedAt ?? p.createdAt;
      const daysPending = Math.max(
        1,
        Math.round((todayDhaka.getTime() - toDhakaDateKey(refDate).getTime()) / DAY_MS)
      );
      const amount = Number(p.amount);

      memberCandidates.push({
        type: 'REJECTED_UNRESOLVED',
        referenceId: p.id,
        member: {
          id: p.member.id,
          memberCode: p.member.memberCode,
          fullName: p.member.fullName,
          email: p.member.email.trim().toLowerCase(),
        },
        planName: p.membership?.plan.name ?? 'Membership',
        priceSnapshot: Number(p.membership?.priceSnapshot ?? amount),
        amountPaid: Number(p.membership?.amountPaid ?? 0),
        dueAmount: amount,
        daysPending,
        rejectionReason: p.rejectionReason ?? 'Transaction could not be verified.',
        trxId: p.trxId ?? null,
        paymentMethod: p.paymentMethod,
        actionUrl,
        dedupeKey: `WF04:REJECTED_PAY:${p.id}:${todayStr}`,
        templateKey: 'MEMBER_REJECTED_PAYMENT_REMINDER_V1',
      });
    }

    const stalePending = stalePendingPayments.map((p) => ({
      paymentId: p.id,
      memberName: p.member.fullName,
      memberCode: p.member.memberCode,
      amount: Number(p.amount),
      method: p.paymentMethod,
      trxId: p.trxId ?? '—',
      hoursPending: Math.floor((now.getTime() - p.createdAt.getTime()) / (60 * 60 * 1000)),
    }));

    const ownerDigestDedupeKey = `WF04:OWNER_DIGEST:${todayStr}`;
    const allDedupeKeys = [...memberCandidates.map((c) => c.dedupeKey), ownerDigestDedupeKey];

    const alreadySent =
      allDedupeKeys.length > 0
        ? await prisma.notification.findMany({
            where: {
              dedupeKey: { in: allDedupeKeys },
              status: 'SENT',
            },
            select: { dedupeKey: true },
          })
        : [];
    const sentSet = new Set(alreadySent.map((n) => n.dedupeKey));

    const memberReminders = memberCandidates.filter((c) => !sentSet.has(c.dedupeKey));
    const totalDueAmount = Number(
      overdueDue.reduce((sum, item) => sum + item.dueAmount, 0).toFixed(2)
    );
    const shouldSendOwnerDigest =
      !sentSet.has(ownerDigestDedupeKey) &&
      Boolean(ownerEmail && emailRegex.test(ownerEmail)) &&
      (stalePending.length > 0 || overdueDue.length > 0);

    return {
      date: todayStr,
      ownerEmail,
      memberReminders,
      ownerDigest: {
        shouldSend: shouldSendOwnerDigest,
        dedupeKey: ownerDigestDedupeKey,
        templateKey: 'OWNER_DUE_PAYMENT_DIGEST_V1',
        stalePendingCount: stalePending.length,
        overdueDueCount: overdueDue.length,
        totalDueAmount,
        adminPaymentsUrl,
        stalePending,
        overdueDue,
      },
    };
  }

  static async getInactiveMembers(query: InactiveMembersQuery) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const now = new Date();
    const todayDhaka = getDhakaTodayStartUtc();
    const todayStr = todayDhaka.toISOString().slice(0, 10);
    const inactiveCutoff = new Date(todayDhaka.getTime() - query.days * DAY_MS);
    const cooldownCutoff = new Date(now.getTime() - query.cooldownDays * DAY_MS);

    const [members, ownerEmail] = await Promise.all([
      prisma.member.findMany({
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
      }),
      resolveOwnerEmail(),
    ]);

    const candidates = members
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

        const bucket: 'GENTLE_3D' | 'GENTLE_7D' | 'CHECKIN_14D' | 'WINBACK_30D' =
          daysInactive >= 30
            ? 'WINBACK_30D'
            : daysInactive >= 14
              ? 'CHECKIN_14D'
              : daysInactive >= 7
                ? 'GENTLE_7D'
                : 'GENTLE_3D';

        const actionUrl =
          bucket === 'WINBACK_30D'
            ? `${env.frontendUrl}/member/payments`
            : bucket === 'CHECKIN_14D'
              ? `${env.frontendUrl}/member/sessions`
              : `${env.frontendUrl}/member/workout`;

        const templateKey =
          bucket === 'WINBACK_30D' ? 'MEMBER_WINBACK_V1' : 'MEMBER_INACTIVE_RECOVERY_V1';

        return {
          member: {
            id: m.id,
            memberCode: m.memberCode,
            fullName: m.fullName,
            email: m.email.trim().toLowerCase(),
            phone: m.phone,
            status: m.status,
          },
          trainerName: m.trainer?.user.fullName ?? null,
          planName: latestMembership?.plan.name ?? null,
          lastCheckInDate: m.lastCheckInAt ? refDay.toISOString().slice(0, 10) : null,
          daysInactive,
          inactivityBucket: bucket,
          actionUrl,
          dedupeKey: `WF05:INACTIVE:${bucket}:${m.id}:${todayStr}`,
          templateKey,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    const memberIds = candidates.map((c) => c.member.id);
    const ownerDigestDedupeKey = `WF05:OWNER_DIGEST:${todayStr}`;
    const allDedupeKeys = [...candidates.map((c) => c.dedupeKey), ownerDigestDedupeKey];

    const [recentCooldown, alreadySent] = await Promise.all([
      memberIds.length > 0
        ? prisma.notification.findMany({
            where: {
              memberId: { in: memberIds },
              templateKey: { in: ['MEMBER_INACTIVE_RECOVERY_V1', 'MEMBER_WINBACK_V1'] },
              status: 'SENT',
              sentAt: { gte: cooldownCutoff },
            },
            select: { memberId: true },
          })
        : [],
      prisma.notification.findMany({
        where: {
          dedupeKey: { in: allDedupeKeys },
          status: 'SENT',
        },
        select: { dedupeKey: true },
      }),
    ]);

    const cooldownSet = new Set(recentCooldown.map((n) => n.memberId).filter(Boolean));
    const sentSet = new Set(alreadySent.map((n) => n.dedupeKey));

    const items = candidates.filter(
      (c) =>
        emailRegex.test(c.member.email) &&
        !cooldownSet.has(c.member.id) &&
        !sentSet.has(c.dedupeKey)
    );

    const highRiskMembers = candidates
      .filter(
        (c) => c.member.status === MemberStatus.ACTIVE && c.daysInactive >= query.ownerAlertDays
      )
      .sort((a, b) => b.daysInactive - a.daysInactive)
      .slice(0, 25)
      .map((c) => ({
        memberCode: c.member.memberCode,
        fullName: c.member.fullName,
        phone: c.member.phone,
        trainerName: c.trainerName,
        daysInactive: c.daysInactive,
        lastCheckInDate: c.lastCheckInDate,
      }));

    const shouldSendOwnerDigest =
      !sentSet.has(ownerDigestDedupeKey) &&
      Boolean(ownerEmail && emailRegex.test(ownerEmail)) &&
      highRiskMembers.length > 0;

    return {
      date: todayStr,
      ownerEmail,
      items,
      ownerDigest: {
        shouldSend: shouldSendOwnerDigest,
        dedupeKey: ownerDigestDedupeKey,
        templateKey: 'OWNER_INACTIVE_DIGEST_V1',
        highRiskCount: highRiskMembers.length,
        adminMembersUrl: `${env.frontendUrl}/admin/members`,
        highRiskMembers,
      },
    };
  }
}
