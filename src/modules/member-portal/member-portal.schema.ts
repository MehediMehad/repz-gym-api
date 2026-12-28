import { z } from 'zod';
import { normalizeBdPhone, normalizeTrxId } from '../../utils/phone';

export const memberRenewSchema = z.object({
  planId: z.string().trim().min(1, 'Please select a membership plan.'),
  paymentMethod: z.enum(['BKASH', 'NAGAD']),
  senderNumber: z
    .string()
    .trim()
    .transform((val) => normalizeBdPhone(val))
    .refine((val): val is string => val !== null, {
      message: 'Enter a valid bKash/Nagad sender number (e.g. 017XXXXXXXX).',
    }),
  amount: z.coerce.number().positive('Amount must be greater than 0.').max(500000),
  trxId: z
    .string()
    .trim()
    .transform((val) => normalizeTrxId(val))
    .refine((val) => /^[A-Z0-9]{6,32}$/.test(val), {
      message: 'Enter a valid Transaction ID (6-32 letters/digits).',
    }),
  note: z
    .string()
    .trim()
    .max(300)
    .optional()
    .or(z.literal('').transform(() => undefined)),
});

export const memberProfileUpdateSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required.').max(120),
  address: z
    .string()
    .trim()
    .max(250)
    .optional()
    .nullable()
    .or(z.literal('').transform(() => null)),
});

export const memberReceiptParamSchema = z.object({
  id: z.string().trim().min(1),
});

export type MemberRenewInput = z.infer<typeof memberRenewSchema>;
export type MemberProfileUpdateInput = z.infer<typeof memberProfileUpdateSchema>;
