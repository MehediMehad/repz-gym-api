import { z } from 'zod';

export const updateMemberNoteSchema = z.object({
  notes: z.string().trim().max(600),
});

export const trainerMemberParamSchema = z.object({
  memberId: z.string().trim().min(1),
});
