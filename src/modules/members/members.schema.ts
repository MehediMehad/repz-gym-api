import { MemberStatus } from '@prisma/client';
import { z } from 'zod';
import { normalizeBdPhone } from '../../utils/phone';

const bdPhoneField = z
  .string()
  .trim()
  .min(1, 'Phone / WhatsApp number is required.')
  .transform((val) => normalizeBdPhone(val))
  .refine((val): val is string => val !== null, {
    message: 'Enter a valid Bangladeshi mobile/WhatsApp number (e.g. 017XXXXXXXX).',
  });

export const createMemberSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required.').max(120),
  phone: bdPhoneField,
  email: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, 'Email address is required.')
    .email('Invalid email address.'),
  address: z
    .string()
    .trim()
    .max(250)
    .optional()
    .nullable()
    .or(z.literal('').transform(() => null)),
  trainerId: z
    .string()
    .trim()
    .optional()
    .nullable()
    .or(z.literal('').transform(() => null)),
  planId: z
    .string()
    .trim()
    .optional()
    .nullable()
    .or(z.literal('').transform(() => null)),
});

export const updateMemberSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: bdPhoneField.optional(),
  email: z.string().trim().toLowerCase().email('Invalid email address.').optional(),
  address: z
    .string()
    .trim()
    .max(250)
    .optional()
    .nullable()
    .or(z.literal('').transform(() => null)),
  trainerId: z
    .string()
    .trim()
    .optional()
    .nullable()
    .or(z.literal('').transform(() => null)),
  status: z
    .enum([MemberStatus.PENDING, MemberStatus.ACTIVE, MemberStatus.EXPIRED, MemberStatus.INACTIVE])
    .optional(),
});

export const memberIdParamSchema = z.object({
  id: z.string().trim().min(1),
});

export const inactiveMembersListQuerySchema = z.object({
  days: z.coerce.number().int().min(3).max(90).default(3),
  bucket: z.enum(['ALL', 'GENTLE_3D', 'GENTLE_7D', 'CHECKIN_14D', 'WINBACK_30D']).default('ALL'),
  mailStatus: z.enum(['ALL', 'SENT', 'FAILED', 'NOT_SENT']).default('ALL'),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type CreateMemberInput = z.infer<typeof createMemberSchema>;
export type UpdateMemberInput = z.infer<typeof updateMemberSchema>;
export type InactiveMembersListQuery = z.infer<typeof inactiveMembersListQuerySchema>;
