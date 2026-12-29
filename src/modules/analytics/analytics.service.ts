import { MemberStatus, MembershipStatus, VerificationStatus } from '@prisma/client';
import { prisma } from '../../config/database';
import { formatDateOnly, getDhakaDateOnly } from '../../utils/date';

const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

function buildMonthBuckets(monthsCount: number, now: Date) {
  const buckets: { key: string; label: string; start: Date; end: Date }[] = [];
  const currentYear = now.getUTCFullYear();
  const currentMonth = now.getUTCMonth();

  for (let i = monthsCount - 1; i >= 0; i--) {
    const start = new Date(Date.UTC(currentYear, currentMonth - i, 1));
    const end = new Date(Date.UTC(currentYear, currentMonth - i + 1, 1));
    const y = start.getUTCFullYear();
    const m = start.getUTCMonth();
    buckets.push({
      key: `${y}-${String(m + 1).padStart(2, '0')}`,
      label: MONTH_NAMES[m],
      start,
      end,
    });
  }

  return buckets;
}

export class AnalyticsService {
  static async getOverview(monthsCount: number) {
    const now = new Date();
    const todayDhaka = getDhakaDateOnly(now);
    const sevenDaysFromNow = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    const buckets = buildMonthBuckets(monthsCount, todayDhaka);
    const rangeStart = buckets[0].start;
    const rangeEnd = buckets[buckets.length - 1].end;
    const currentMonthKey = buckets[buckets.length - 1].key;

    const [
      memberCounts,
      pendingPaymentsAgg,
      todayAttendance,
      confirmedPayments,
      expenses,
      expiringMemberships,
      inactiveMembers,
      recentPendingPayments,
    ] = await Promise.all([
      prisma.member.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
      prisma.payment.aggregate({
        where: { verificationStatus: VerificationStatus.PENDING_VERIFICATION },
        _count: { _all: true },
        _sum: { amount: true },
      }),
      prisma.attendanceLog.findMany({
        where: { checkInDate: todayDhaka },
        select: { checkOutAt: true },
      }),
      prisma.payment.findMany({
        where: {
          verificationStatus: VerificationStatus.CONFIRMED,
          OR: [
            { verifiedAt: { gte: rangeStart, lt: rangeEnd } },
            { verifiedAt: null, createdAt: { gte: rangeStart, lt: rangeEnd } },
          ],
        },
        select: {
          amount: true,
          paymentMethod: true,
          verifiedAt: true,
          createdAt: true,
        },
      }),
      prisma.expense.findMany({
        where: {
          expenseDate: { gte: rangeStart, lt: rangeEnd },
        },
        select: {
          amount: true,
          category: true,
          expenseDate: true,
        },
      }),
      prisma.membership.findMany({
        where: {
          status: MembershipStatus.ACTIVE,
          expiryDate: { gte: now, lte: sevenDaysFromNow },
        },
        orderBy: { expiryDate: 'asc' },
        take: 10,
        select: {
          id: true,
          expiryDate: true,
          plan: { select: { name: true } },
          member: {
            select: {
              id: true,
              memberCode: true,
              fullName: true,
              phone: true,
            },
          },
        },
      }),
      prisma.member.findMany({
        where: {
          status: MemberStatus.ACTIVE,
          OR: [{ lastCheckInAt: null }, { lastCheckInAt: { lt: sevenDaysAgo } }],
        },
        orderBy: { lastCheckInAt: 'asc' },
        take: 10,
        select: {
          id: true,
          memberCode: true,
          fullName: true,
          phone: true,
          lastCheckInAt: true,
        },
      }),
      prisma.payment.findMany({
        where: { verificationStatus: VerificationStatus.PENDING_VERIFICATION },
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: {
          id: true,
          amount: true,
          paymentMethod: true,
          trxId: true,
          senderNumber: true,
          createdAt: true,
          member: {
            select: {
              id: true,
              memberCode: true,
              fullName: true,
            },
          },
        },
      }),
    ]);

    const statusMap = new Map<MemberStatus, number>();
    let totalMembers = 0;
    for (const row of memberCounts) {
      statusMap.set(row.status, row._count._all);
      if (row.status !== MemberStatus.ARCHIVED) {
        totalMembers += row._count._all;
      }
    }

    const monthlyMap = new Map<string, { revenue: number; expenses: number }>();
    for (const bucket of buckets) {
      monthlyMap.set(bucket.key, { revenue: 0, expenses: 0 });
    }

    const methodMap = new Map<string, { amount: number; count: number }>();
    let totalRevenue = 0;

    for (const payment of confirmedPayments) {
      const amount = Number(payment.amount);
      totalRevenue += amount;

      const effectiveDate = payment.verifiedAt ?? payment.createdAt;
      const key = effectiveDate.toISOString().slice(0, 7);
      const entry = monthlyMap.get(key);
      if (entry) {
        entry.revenue += amount;
      }

      const methodEntry = methodMap.get(payment.paymentMethod) ?? { amount: 0, count: 0 };
      methodEntry.amount += amount;
      methodEntry.count += 1;
      methodMap.set(payment.paymentMethod, methodEntry);
    }

    const expenseCategoryMap = new Map<string, number>();
    let totalExpenses = 0;

    for (const expense of expenses) {
      const amount = Number(expense.amount);
      totalExpenses += amount;

      const key = formatDateOnly(expense.expenseDate).slice(0, 7);
      const entry = monthlyMap.get(key);
      if (entry) {
        entry.expenses += amount;
      }

      expenseCategoryMap.set(
        expense.category,
        (expenseCategoryMap.get(expense.category) ?? 0) + amount
      );
    }

    const monthlySeries = buckets.map((bucket) => {
      const row = monthlyMap.get(bucket.key) ?? { revenue: 0, expenses: 0 };
      return {
        month: bucket.key,
        label: bucket.label,
        revenue: row.revenue,
        expenses: row.expenses,
        netProfit: row.revenue - row.expenses,
      };
    });

    const currentMonth = monthlyMap.get(currentMonthKey) ?? { revenue: 0, expenses: 0 };
    const todayCheckIns = todayAttendance.length;
    const currentlyInside = todayAttendance.filter((a) => a.checkOutAt === null).length;

    return {
      kpis: {
        totalMembers,
        activeMembers: statusMap.get(MemberStatus.ACTIVE) ?? 0,
        pendingMembers: statusMap.get(MemberStatus.PENDING) ?? 0,
        expiredMembers: statusMap.get(MemberStatus.EXPIRED) ?? 0,
        pendingPaymentsCount: pendingPaymentsAgg._count._all,
        pendingPaymentsAmount: Number(pendingPaymentsAgg._sum.amount ?? 0),
        todayCheckIns,
        currentlyInside,
        currentMonthRevenue: currentMonth.revenue,
        currentMonthExpenses: currentMonth.expenses,
        currentMonthNetProfit: currentMonth.revenue - currentMonth.expenses,
        totalRevenue,
        totalExpenses,
        netProfit: totalRevenue - totalExpenses,
      },
      monthlySeries,
      paymentMethods: Array.from(methodMap.entries())
        .map(([method, data]) => ({
          method,
          amount: data.amount,
          count: data.count,
        }))
        .sort((a, b) => b.amount - a.amount),
      expenseCategories: Array.from(expenseCategoryMap.entries())
        .map(([category, amount]) => ({
          category,
          amount,
        }))
        .sort((a, b) => b.amount - a.amount),
      alerts: {
        expiringSoonMembers: expiringMemberships.map((item) => ({
          membershipId: item.id,
          memberId: item.member.id,
          memberCode: item.member.memberCode,
          fullName: item.member.fullName,
          phone: item.member.phone,
          planName: item.plan.name,
          expiryDate: item.expiryDate,
        })),
        inactiveMembers: inactiveMembers.map((m) => ({
          id: m.id,
          memberCode: m.memberCode,
          fullName: m.fullName,
          phone: m.phone,
          lastCheckInAt: m.lastCheckInAt,
        })),
        recentPendingPayments: recentPendingPayments.map((p) => ({
          id: p.id,
          amount: Number(p.amount),
          paymentMethod: p.paymentMethod,
          trxId: p.trxId,
          senderNumber: p.senderNumber,
          createdAt: p.createdAt,
          member: p.member,
        })),
      },
    };
  }
}
