import { z } from 'zod';

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const workoutLogIdParamSchema = z.object({
  id: z.string().trim().min(1),
});

export const listWorkoutLogsQuerySchema = z.object({
  date: z.string().regex(dateRegex).optional(),
  memberId: z.string().trim().min(1).optional(),
});

export const upsertWorkoutLogSchema = z.object({
  planId: z.string().trim().min(1).nullable().optional(),
  logDate: z.string().regex(dateRegex, 'Use YYYY-MM-DD date format.'),
  dayLabel: z.string().trim().min(1).max(40),
  exerciseName: z.string().trim().min(1).max(120),
  setsDone: z.coerce.number().int().min(1).max(20).nullable().optional(),
  repsDone: z.string().trim().max(40).nullable().optional(),
  weightKg: z.coerce.number().min(0).max(500).nullable().optional(),
  completed: z.boolean().default(true),
});

export type UpsertWorkoutLogInput = z.infer<typeof upsertWorkoutLogSchema>;
