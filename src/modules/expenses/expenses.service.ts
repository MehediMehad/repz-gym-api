import { ExpenseCategory, Prisma, UserRole } from '@prisma/client';
import { prisma } from '../../config/database';
import { formatDateOnly } from '../../utils/date';
import { AuditService } from '../audit/audit.service';
import type { CreateExpenseInput, UpdateExpenseInput } from './expenses.schema';

export class ExpensesService {
  static async list(params: { category?: ExpenseCategory; month?: string }) {
    const where: Prisma.ExpenseWhereInput = {};
    if (params.category) {
      where.category = params.category;
    }

    if (params.month && /^\d{4}-\d{2}$/.test(params.month)) {
      const [year, month] = params.month.split('-').map(Number);
      const start = new Date(Date.UTC(year, month - 1, 1));
      const end = new Date(Date.UTC(year, month, 1));
      where.expenseDate = { gte: start, lt: end };
    }

    const items = await prisma.expense.findMany({
      where,
      orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }],
      take: 200,
      include: {
        recordedBy: { select: { id: true, fullName: true, role: true } },
      },
    });

    const totalAmount = items.reduce((sum, item) => sum + Number(item.amount), 0);
    const byCategory = items.reduce<Record<string, number>>((acc, item) => {
      acc[item.category] = (acc[item.category] ?? 0) + Number(item.amount);
      return acc;
    }, {});

    return {
      summary: {
        count: items.length,
        totalAmount,
        byCategory,
      },
      items: items.map((item) => ({
        id: item.id,
        title: item.title,
        category: item.category,
        amount: Number(item.amount),
        paymentMethod: item.paymentMethod,
        expenseDate: formatDateOnly(item.expenseDate),
        note: item.note,
        recordedBy: item.recordedBy,
        createdAt: item.createdAt,
      })),
    };
  }

  static async create(input: CreateExpenseInput, actor: { id: string; role: UserRole }) {
    const expense = await prisma.expense.create({
      data: {
        title: input.title,
        category: input.category,
        amount: new Prisma.Decimal(input.amount.toFixed(2)),
        paymentMethod: input.paymentMethod,
        expenseDate: new Date(`${input.expenseDate}T00:00:00.000Z`),
        note: input.note ?? null,
        recordedById: actor.id,
      },
    });

    await AuditService.record({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'EXPENSE_CREATED',
      entityType: 'Expense',
      entityId: expense.id,
      metadata: {
        title: expense.title,
        category: expense.category,
        amount: Number(expense.amount),
      },
    });

    return { ...expense, amount: Number(expense.amount), expenseDate: input.expenseDate };
  }

  static async update(
    id: string,
    input: UpdateExpenseInput,
    actor: { id: string; role: UserRole }
  ) {
    const expense = await prisma.expense.update({
      where: { id },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.category !== undefined ? { category: input.category } : {}),
        ...(input.amount !== undefined
          ? { amount: new Prisma.Decimal(input.amount.toFixed(2)) }
          : {}),
        ...(input.paymentMethod !== undefined ? { paymentMethod: input.paymentMethod } : {}),
        ...(input.expenseDate !== undefined
          ? { expenseDate: new Date(`${input.expenseDate}T00:00:00.000Z`) }
          : {}),
        ...(input.note !== undefined ? { note: input.note } : {}),
      },
    });

    await AuditService.record({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'EXPENSE_UPDATED',
      entityType: 'Expense',
      entityId: expense.id,
      metadata: { title: expense.title, amount: Number(expense.amount) },
    });

    return { ...expense, amount: Number(expense.amount) };
  }

  static async remove(id: string, actor: { id: string; role: UserRole }) {
    const deleted = await prisma.expense.delete({ where: { id } });

    await AuditService.record({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'EXPENSE_DELETED',
      entityType: 'Expense',
      entityId: deleted.id,
      metadata: { title: deleted.title, amount: Number(deleted.amount) },
    });

    return { id: deleted.id };
  }
}
