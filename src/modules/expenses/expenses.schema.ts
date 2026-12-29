import { ExpenseCategory, PaymentMethod } from '@prisma/client';
import { z } from 'zod';

export const createExpenseSchema = z.object({
  title: z.string().trim().min(2, 'Expense title is required.').max(140),
  category: z.nativeEnum(ExpenseCategory),
  amount: z.coerce.number().positive('Amount must be greater than 0.').max(10000000),
  paymentMethod: z.nativeEnum(PaymentMethod).default(PaymentMethod.CASH),
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format.'),
  note: z.string().trim().max(400).nullable().optional(),
});

export const updateExpenseSchema = createExpenseSchema.partial();

export const expenseIdParamSchema = z.object({
  id: z.string().trim().min(1),
});

export type CreateExpenseInput = z.infer<typeof createExpenseSchema>;
export type UpdateExpenseInput = z.infer<typeof updateExpenseSchema>;
