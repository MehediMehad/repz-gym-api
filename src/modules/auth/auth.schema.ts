import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Please provide a valid email address.'),
  password: z.string().min(1, 'Password is required.').max(128),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required.').max(128),
  newPassword: z
    .string()
    .min(10, 'New password must be at least 10 characters long.')
    .max(128)
    .regex(/[A-Z]/, 'New password must include at least one uppercase letter.')
    .regex(/[a-z]/, 'New password must include at least one lowercase letter.')
    .regex(/[0-9]/, 'New password must include at least one number.'),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
