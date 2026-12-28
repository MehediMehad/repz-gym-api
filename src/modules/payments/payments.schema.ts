import { PaymentMethod } from '@prisma/client';
import { z } from 'zod';
import { normalizeBdPhone, normalizeTrxId } from '../../utils/phone';

export const manualPaymentSchema = z
  .object({
    memberId: z.string().trim().min(1, 'Member is required.'),
    membershipId: z
      .string()
      .trim()
      .optional()
      .nullable()
      .or(z.literal('').transform(() => null)),
    paymentMethod: z.nativeEnum(PaymentMethod),
    senderNumber: z
      .string()
      .trim()
      .optional()
      .nullable()
      .or(z.literal('').transform(() => null)),
    amount: z.coerce.number().positive('Amount must be greater than 0.').max(500000),
    trxId: z
      .string()
      .trim()
      .optional()
      .nullable()
      .or(z.literal('').transform(() => null)),
    note: z
      .string()
      .trim()
      .max(300)
      .optional()
      .nullable()
      .or(z.literal('').transform(() => null)),
  })
  .superRefine((data, ctx) => {
    if (data.paymentMethod === PaymentMethod.BKASH || data.paymentMethod === PaymentMethod.NAGAD) {
      const normalizedSender = data.senderNumber ? normalizeBdPhone(data.senderNumber) : null;
      if (!normalizedSender) {
        ctx.addIssue({
          code: 'custom',
          path: ['senderNumber'],
          message: 'Enter a valid bKash/Nagad sender number (e.g. 017XXXXXXXX).',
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

export const rejectPaymentSchema = z.object({
  reason: z.string().trim().min(3, 'Please provide a clear rejection reason.').max(300),
});

export const paymentIdParamSchema = z.object({
  id: z.string().trim().min(1),
});

export type ManualPaymentInput = z.infer<typeof manualPaymentSchema>;
export type RejectPaymentInput = z.infer<typeof rejectPaymentSchema>;
