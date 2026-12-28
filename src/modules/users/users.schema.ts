import { UserRole } from '@prisma/client';
import { z } from 'zod';
import { normalizeBdPhone } from '../../utils/phone';

export const createUserSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required.').max(120),
  email: z.string().trim().toLowerCase().email('Please provide a valid email address.'),
  phone: z
    .string()
    .trim()
    .min(1, 'Phone / WhatsApp number is required.')
    .transform((val) => normalizeBdPhone(val))
    .refine((val): val is string => val !== null, {
      message: 'Enter a valid Bangladeshi WhatsApp/mobile number (e.g. 017XXXXXXXX).',
    }),
  password: z
    .string()
    .min(10, 'Password must be at least 10 characters long.')
    .max(128)
    .regex(/[A-Z]/, 'Password must include at least one uppercase letter.')
    .regex(/[a-z]/, 'Password must include at least one lowercase letter.')
    .regex(/[0-9]/, 'Password must include at least one number.'),
  role: z.enum([UserRole.MANAGER, UserRole.TRAINER, UserRole.MEMBER]),
});

export const updateUserStatusSchema = z.object({
  isActive: z.boolean(),
});

export const userIdParamSchema = z.object({
  id: z.string().trim().min(1),
});

export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserStatusInput = z.infer<typeof updateUserStatusSchema>;
