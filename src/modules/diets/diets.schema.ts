import { z } from 'zod';

const mealItemSchema = z.object({
  timeLabel: z.string().trim().min(1).max(60),
  items: z.string().trim().min(1).max(300),
  calories: z.coerce.number().int().min(0).max(5000).nullable().optional(),
  note: z.string().trim().max(200).optional(),
});

export const dietIdParamSchema = z.object({
  id: z.string().trim().min(1),
});

export const createDietPlanSchema = z.object({
  title: z.string().trim().min(2, 'Diet plan title is required.').max(120),
  goal: z.string().trim().max(80).nullable().optional(),
  dailyCalories: z.coerce.number().int().min(500).max(10000).nullable().optional(),
  waterLiters: z.coerce.number().min(0.5).max(15).nullable().optional(),
  description: z.string().trim().max(500).nullable().optional(),
  meals: z.array(mealItemSchema).min(1, 'Add at least one meal.'),
});

export const updateDietPlanSchema = createDietPlanSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const assignDietSchema = z.object({
  memberId: z.string().trim().min(1, 'Member is required.'),
  dietPlanId: z.string().trim().min(1, 'Diet plan is required.'),
  notes: z.string().trim().max(500).nullable().optional(),
});

export type CreateDietPlanInput = z.infer<typeof createDietPlanSchema>;
export type UpdateDietPlanInput = z.infer<typeof updateDietPlanSchema>;
export type AssignDietInput = z.infer<typeof assignDietSchema>;
