import { z } from 'zod';

export const updateMemberNoteSchema = z.object({
  notes: z.string().trim().max(600),
});

export const trainerMemberParamSchema = z.object({
  memberId: z.string().trim().min(1),
});

export const updateTrainerSelfProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  specialization: z.string().trim().max(120).nullable().optional(),
  bio: z.string().trim().max(600).nullable().optional(),
  experienceYrs: z.coerce.number().int().min(0).max(60).nullable().optional(),
});

export type UpdateTrainerSelfProfileInput = z.infer<typeof updateTrainerSelfProfileSchema>;
