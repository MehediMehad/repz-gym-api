import { z } from 'zod';

export const assignMembershipSchema = z.object({
  memberId: z.string().trim().min(1, 'Member is required.'),
  planId: z.string().trim().min(1, 'Plan is required.'),
});

export const membershipIdParamSchema = z.object({
  id: z.string().trim().min(1),
});

export type AssignMembershipInput = z.infer<typeof assignMembershipSchema>;
