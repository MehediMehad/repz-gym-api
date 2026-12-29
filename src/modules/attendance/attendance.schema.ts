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

export const attendanceIdParamSchema = z.object({
  id: z.string().trim().min(1),
});

export const updateAttendanceSchema = z
  .object({
    checkInAt: z.string().datetime({ message: 'Provide a valid Check-In timestamp.' }).optional(),
    checkOutAt: z
      .string()
      .datetime({ message: 'Provide a valid Check-Out timestamp.' })
      .nullable()
      .optional(),
    note: z
      .string()
      .trim()
      .max(200)
      .nullable()
      .optional(),
  })
  .refine(
    (data) => {
      if (data.checkInAt && data.checkOutAt) {
        return new Date(data.checkOutAt).getTime() >= new Date(data.checkInAt).getTime();
      }
      return true;
    },
    { message: 'Check-Out time cannot be earlier than Check-In time.', path: ['checkOutAt'] }
  );

export type ScanQrInput = z.infer<typeof scanQrSchema>;
export type ManualAttendanceInput = z.infer<typeof manualAttendanceSchema>;
export type UpdateAttendanceInput = z.infer<typeof updateAttendanceSchema>;
