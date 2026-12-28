import { z } from 'zod';

export const scanQrSchema = z.object({
  qrToken: z.string().trim().min(10, 'Invalid QR token.').max(128),
});

export const manualAttendanceSchema = z.object({
  identifier: z.string().trim().min(2, 'Enter a Member Code, phone number, or member ID.').max(64),
  note: z
    .string()
    .trim()
    .max(200)
    .optional()
    .or(z.literal('').transform(() => undefined)),
});

export type ScanQrInput = z.infer<typeof scanQrSchema>;
export type ManualAttendanceInput = z.infer<typeof manualAttendanceSchema>;
