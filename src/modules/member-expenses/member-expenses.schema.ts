import { MemberExpenseCategory } from '@prisma/client';
import { z } from 'zod';

export const memberExpenseIdParamSchema = z.object({
  id: z.string().trim().min(1),
});

export const createMemberExpenseSchema = z.object({
  title: z.string().trim().min(2, 'Expense title is required.').max(120),
  category: z.nativeEnum(MemberExpenseCategory).default(MemberExpenseCategory.OTHER),
  amount: z.coerce.number().positive('Amount must be greater than 0.').max(1000000),
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format.'),
  note: z.string().trim().max(300).nullable().optional(),
});

export const updateMemberExpenseSchema = createMemberExpenseSchema.partial();

export type CreateMemberExpenseInput = z.infer<typeof createMemberExpenseSchema>;
export type UpdateMemberExpenseInput = z.infer<typeof updateMemberExpenseSchema>;
