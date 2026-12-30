import { FreezeStatus } from '@prisma/client';
import { z } from 'zod';

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const freezeIdParamSchema = z.object({
  id: z.string().trim().min(1),
});

export const createFreezeSchema = z.object({
  startDate: z.string().regex(dateRegex, 'Use YYYY-MM-DD date format.'),
  endDate: z.string().regex(dateRegex, 'Use YYYY-MM-DD date format.'),
  reason: z.string().trim().min(5, 'Please provide a brief reason (min 5 chars).').max(400),
});

export const reviewFreezeSchema = z.object({
  status: z.enum([FreezeStatus.APPROVED, FreezeStatus.REJECTED]),
  adminNote: z.string().trim().max(400).nullable().optional(),
});

export type CreateFreezeInput = z.infer<typeof createFreezeSchema>;
export type ReviewFreezeInput = z.infer<typeof reviewFreezeSchema>;
