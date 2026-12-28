import { z } from 'zod';
import { normalizeBdPhone } from '../../utils/phone';

const optionalHttpsUrl = z
  .string()
  .trim()
  .url('Must be a valid URL.')
  .refine((val) => val.startsWith('https://'), {
    message: 'Only https:// URLs are allowed for security.',
  })
  .optional()
  .nullable()
  .or(z.literal('').transform(() => null));

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .or(z.literal('').transform(() => null));

const optionalBdPhone = z
  .string()
  .trim()
  .optional()
  .nullable()
  .or(z.literal('').transform(() => null))
  .transform((val, ctx) => {
    if (!val) return null;
    const normalized = normalizeBdPhone(val);
    if (!normalized) {
      ctx.addIssue({
        code: 'custom',
        message: 'Enter a valid Bangladeshi mobile number (e.g. 017XXXXXXXX).',
      });
      return z.NEVER;
    }
    return normalized;
  });

export const updateGymSettingsSchema = z.object({
  name: z.string().trim().min(2, 'Gym name is required.').max(120),
  tagline: optionalText(180),
  description: optionalText(1000),
  phone: optionalText(25),
  whatsapp: optionalText(25),
  email: z
    .string()
    .trim()
    .email('Enter a valid email address.')
    .optional()
    .nullable()
    .or(z.literal('').transform(() => null)),
  address: optionalText(300),
  mapUrl: optionalHttpsUrl,
  logoUrl: optionalHttpsUrl,
  openHours: optionalText(120),
});

export const updatePaymentSettingsSchema = z.object({
  bkashNumber: optionalBdPhone,
  bkashLabel: optionalText(80),
  nagadNumber: optionalBdPhone,
  nagadLabel: optionalText(80),
  instructionsBn: optionalText(1000),
  instructionsEn: optionalText(1000),
});

export type UpdateGymSettingsInput = z.infer<typeof updateGymSettingsSchema>;
export type UpdatePaymentSettingsInput = z.infer<typeof updatePaymentSettingsSchema>;
