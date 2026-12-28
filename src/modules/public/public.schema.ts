import { z } from 'zod';
import { normalizeBdPhone, normalizeTrxId } from '../../utils/phone';

const bdPhoneField = z
  .string()
  .trim()
  .transform((val) => normalizeBdPhone(val))
  .refine((val): val is string => val !== null, {
    message: 'Enter a valid Bangladeshi mobile number (e.g. 017XXXXXXXX).',
  });

export const publicJoinSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Full name is required.').max(120),
    phone: bdPhoneField,
    email: z
      .string()
      .trim()
      .toLowerCase()
      .email('Please provide a valid email address.')
      .optional()
      .or(z.literal('').transform(() => undefined)),
    address: z
      .string()
      .trim()
      .max(250)
      .optional()
      .or(z.literal('').transform(() => undefined)),
    planSlug: z.string().trim().min(1, 'Please select a membership plan.').max(100),
    paymentOption: z.enum(['BKASH', 'NAGAD', 'PAY_AT_GYM']),
    senderNumber: z
      .string()
      .trim()
      .optional()
      .or(z.literal('').transform(() => undefined)),
    amount: z.coerce
      .number()
      .positive('Payment amount must be greater than 0.')
      .max(500000, 'Amount exceeds allowed limit.')
      .optional(),
    trxId: z
      .string()
      .trim()
      .optional()
      .or(z.literal('').transform(() => undefined)),
    note: z
      .string()
      .trim()
      .max(300)
      .optional()
      .or(z.literal('').transform(() => undefined)),
  })
  .superRefine((data, ctx) => {
    if (data.paymentOption === 'BKASH' || data.paymentOption === 'NAGAD') {
      const normalizedSender = data.senderNumber ? normalizeBdPhone(data.senderNumber) : null;
      if (!normalizedSender) {
        ctx.addIssue({
          code: 'custom',
          path: ['senderNumber'],
          message: 'Enter the valid bKash/Nagad number you sent money from.',
        });
      }

      if (data.amount === undefined || !Number.isFinite(data.amount) || data.amount <= 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['amount'],
          message: 'Enter the exact amount you sent.',
        });
      }

      const cleanedTrx = data.trxId ? normalizeTrxId(data.trxId) : '';
      if (!cleanedTrx || !/^[A-Z0-9]{6,32}$/.test(cleanedTrx)) {
        ctx.addIssue({
          code: 'custom',
          path: ['trxId'],
          message: 'Enter a valid Transaction ID (6-32 letters/digits).',
        });
      }
    }
  });

export type PublicJoinInput = z.infer<typeof publicJoinSchema>;
