import { MemberExpenseCategory, Prisma, VerificationStatus } from '@prisma/client';
import { prisma } from '../../config/database';
import { AppError } from '../../utils/AppError';
import { formatDateOnly, parseDateOnly } from '../../utils/date';
import type { CreateMemberExpenseInput, UpdateMemberExpenseInput } from './member-expenses.schema';

export class MemberExpensesService {
  private static async getOwnMemberId(userId: string): Promise<string> {
    const member = await prisma.member.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!member) {
      throw AppError.notFound('Member profile not found.');
    }
    return member.id;
  }

  static async list(userId: string, params: { category?: MemberExpenseCategory; month?: string }) {
    const memberId = await this.getOwnMemberId(userId);
    const where: Prisma.MemberExpenseWhereInput = { memberId };
    if (params.category) {
      where.category = params.category;
    }

    let rangeStart: Date | undefined;
    let rangeEnd: Date | undefined;
    if (params.month && /^\d{4}-\d{2}$/.test(params.month)) {
      const [year, month] = params.month.split('-').map(Number);
      rangeStart = new Date(Date.UTC(year, month - 1, 1));
      rangeEnd = new Date(Date.UTC(year, month, 1));
      where.expenseDate = { gte: rangeStart, lt: rangeEnd };
    }

    const [items, gymPayments] = await Promise.all([
      prisma.memberExpense.findMany({
        where,
        orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }],
        take: 200,
      }),
      prisma.payment.aggregate({
        where: {
          memberId,
          verificationStatus: VerificationStatus.CONFIRMED,
          ...(rangeStart && rangeEnd
            ? {
                OR: [
                  { verifiedAt: { gte: rangeStart, lt: rangeEnd } },
                  { verifiedAt: null, createdAt: { gte: rangeStart, lt: rangeEnd } },
                ],
              }
            : {}),
        },
        _sum: { amount: true },
      }),
    ]);

    const personalTotal = items.reduce((sum, item) => sum + Number(item.amount), 0);
    const gymFeesPaid = Number(gymPayments._sum.amount ?? 0);
    const byCategory = items.reduce<Record<string, number>>((acc, item) => {
      acc[item.category] = (acc[item.category] ?? 0) + Number(item.amount);
      return acc;
    }, {});

    return {
      summary: {
        count: items.length,
        personalTotal,
        gymFeesPaid,
        totalFitnessSpend: personalTotal + gymFeesPaid,
        byCategory,
      },
      items: items.map((item) => ({
        id: item.id,
        title: item.title,
        category: item.category,
        amount: Number(item.amount),
        expenseDate: formatDateOnly(item.expenseDate),
        note: item.note,
        createdAt: item.createdAt,
      })),
    };
  }

  static async create(userId: string, input: CreateMemberExpenseInput) {
    const memberId = await this.getOwnMemberId(userId);
    const created = await prisma.memberExpense.create({
      data: {
        memberId,
        title: input.title,
        category: input.category,
        amount: new Prisma.Decimal(input.amount.toFixed(2)),
        expenseDate: parseDateOnly(input.expenseDate),
        note: input.note ?? null,
      },
    });

    return {
      ...created,
      amount: Number(created.amount),
      expenseDate: formatDateOnly(created.expenseDate),
    };
  }

  static async update(userId: string, id: string, input: UpdateMemberExpenseInput) {
    const memberId = await this.getOwnMemberId(userId);
    const existing = await prisma.memberExpense.findFirst({
      where: { id, memberId },
      select: { id: true },
    });
    if (!existing) {
      throw AppError.notFound('Expense record not found.');
    }

    const updated = await prisma.memberExpense.update({
      where: { id },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.category !== undefined ? { category: input.category } : {}),
        ...(input.amount !== undefined
          ? { amount: new Prisma.Decimal(input.amount.toFixed(2)) }
          : {}),
        ...(input.expenseDate !== undefined
          ? { expenseDate: parseDateOnly(input.expenseDate) }
          : {}),
        ...(input.note !== undefined ? { note: input.note } : {}),
      },
    });

    return {
      ...updated,
      amount: Number(updated.amount),
      expenseDate: formatDateOnly(updated.expenseDate),
    };
  }

  static async remove(userId: string, id: string) {
    const memberId = await this.getOwnMemberId(userId);
    const existing = await prisma.memberExpense.findFirst({
      where: { id, memberId },
      select: { id: true },
    });
    if (!existing) {
      throw AppError.notFound('Expense record not found.');
    }

    await prisma.memberExpense.delete({ where: { id } });
    return { id };
  }
}
