import { z } from 'zod';

export const trainerIdParamSchema = z.object({
  id: z.string().trim().min(1),
});

export const updateTrainerSchema = z.object({
  specialization: z.string().trim().max(120).nullable().optional(),
  bio: z.string().trim().max(600).nullable().optional(),
  experienceYrs: z.coerce.number().int().min(0).max(60).nullable().optional(),
  schedule: z.string().trim().max(180).nullable().optional(),
  isPublic: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export const assignMemberTrainerSchema = z.object({
  memberId: z.string().trim().min(1, 'Member is required.'),
  trainerId: z.string().trim().nullable(),
});

export type UpdateTrainerInput = z.infer<typeof updateTrainerSchema>;
export type AssignMemberTrainerInput = z.infer<typeof assignMemberTrainerSchema>;
