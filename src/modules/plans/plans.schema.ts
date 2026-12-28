import { PlanDurationType } from '@prisma/client';
import { z } from 'zod';

const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const createPlanSchema = z.object({
  name: z.string().trim().min(2, 'Plan name is required.').max(80),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(slugRegex, 'Slug must contain only lowercase letters, numbers, and hyphens.')
    .max(100),
  description: z
    .string()
    .trim()
    .max(300)
    .optional()
    .nullable()
    .or(z.literal('').transform(() => null)),
  durationType: z.nativeEnum(PlanDurationType).default(PlanDurationType.MONTHLY),
  durationDays: z.coerce.number().int().min(1).max(3650),
  price: z.coerce.number().positive('Price must be greater than 0.').max(1000000),
  benefits: z.array(z.string().trim().min(1).max(120)).max(15).default([]),
  isPublic: z.boolean().default(true),
  isActive: z.boolean().default(true),
  sortOrder: z.coerce.number().int().min(0).max(999).default(0),
});

export const updatePlanSchema = createPlanSchema.partial();

export const planIdParamSchema = z.object({
  id: z.string().trim().min(1),
});

export type CreatePlanInput = z.infer<typeof createPlanSchema>;
export type UpdatePlanInput = z.infer<typeof updatePlanSchema>;
