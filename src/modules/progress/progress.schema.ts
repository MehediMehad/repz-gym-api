import { z } from 'zod';

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const progressIdParamSchema = z.object({
  id: z.string().trim().min(1),
});

export const listProgressQuerySchema = z.object({
  memberId: z.string().trim().min(1).optional(),
});

export const createProgressSchema = z.object({
  recordedAt: z.string().regex(dateRegex, 'Use YYYY-MM-DD date format.'),
  weightKg: z.coerce.number().min(20, 'Weight must be at least 20 kg.').max(300),
  heightCm: z.coerce
    .number()
    .min(100, 'Height must be at least 100 cm.')
    .max(250)
    .nullable()
    .optional(),
  bodyFatPct: z.coerce.number().min(3).max(70).nullable().optional(),
  chestCm: z.coerce.number().min(30).max(200).nullable().optional(),
  waistCm: z.coerce.number().min(30).max(200).nullable().optional(),
  armCm: z.coerce.number().min(10).max(80).nullable().optional(),
  note: z.string().trim().max(300).nullable().optional(),
});

export type CreateProgressInput = z.infer<typeof createProgressSchema>;
