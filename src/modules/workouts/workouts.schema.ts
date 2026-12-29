import { z } from 'zod';

const workoutDaySchema = z.object({
  day: z.string().trim().min(1).max(40),
  focus: z.string().trim().max(120).optional(),
  exercises: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(120),
        sets: z.string().trim().max(30).optional(),
        reps: z.string().trim().max(30).optional(),
      })
    )
    .min(1),
});

export const createWorkoutPlanSchema = z.object({
  title: z.string().trim().min(2, 'Workout plan title is required.').max(120),
  goal: z.string().trim().max(80).nullable().optional(),
  difficulty: z.string().trim().max(40).nullable().optional(),
  description: z.string().trim().max(500).nullable().optional(),
  days: z.array(workoutDaySchema).min(1, 'Add at least one workout day.'),
});

export const updateWorkoutPlanSchema = createWorkoutPlanSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const assignWorkoutSchema = z.object({
  memberId: z.string().trim().min(1, 'Member is required.'),
  workoutPlanId: z.string().trim().min(1, 'Workout plan is required.'),
  notes: z.string().trim().max(500).nullable().optional(),
});

export const workoutIdParamSchema = z.object({
  id: z.string().trim().min(1),
});

export type CreateWorkoutPlanInput = z.infer<typeof createWorkoutPlanSchema>;
export type UpdateWorkoutPlanInput = z.infer<typeof updateWorkoutPlanSchema>;
export type AssignWorkoutInput = z.infer<typeof assignWorkoutSchema>;
