import { DayOfWeek, SessionStatus } from '@prisma/client';
import { z } from 'zod';

const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;
const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

function toMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

export const trainerIdParamSchema = z.object({
  trainerId: z.string().trim().min(1),
});

export const sessionIdParamSchema = z.object({
  id: z.string().trim().min(1),
});

export const availabilitySlotSchema = z
  .object({
    dayOfWeek: z.nativeEnum(DayOfWeek),
    startTime: z.string().regex(timeRegex, 'Use HH:mm 24-hour format.'),
    endTime: z.string().regex(timeRegex, 'Use HH:mm 24-hour format.'),
    slotMinutes: z.coerce
      .number()
      .int()
      .refine((v) => [30, 45, 60, 90].includes(v), 'Slot duration must be 30, 45, 60, or 90 min.')
      .default(60),
    maxPerSlot: z.coerce.number().int().min(1).max(10).default(1),
    isActive: z.boolean().default(true),
  })
  .refine((val) => toMinutes(val.endTime) > toMinutes(val.startTime), {
    message: 'End time must be after start time.',
    path: ['endTime'],
  });

export const replaceAvailabilitySchema = z.object({
  shifts: z.array(availabilitySlotSchema).max(28),
});

export const slotsQuerySchema = z.object({
  date: z.string().regex(dateRegex, 'Use YYYY-MM-DD date format.'),
});

export const listSessionsQuerySchema = z.object({
  date: z.string().regex(dateRegex).optional(),
  status: z.nativeEnum(SessionStatus).optional(),
  trainerId: z.string().trim().min(1).optional(),
});

export const bookSessionSchema = z
  .object({
    trainerId: z.string().trim().min(1, 'Trainer is required.'),
    memberId: z.string().trim().min(1).optional(),
    sessionDate: z.string().regex(dateRegex, 'Use YYYY-MM-DD date format.'),
    startTime: z.string().regex(timeRegex, 'Use HH:mm 24-hour format.'),
    endTime: z.string().regex(timeRegex, 'Use HH:mm 24-hour format.'),
    notes: z.string().trim().max(400).nullable().optional(),
  })
  .refine((val) => toMinutes(val.endTime) > toMinutes(val.startTime), {
    message: 'End time must be after start time.',
    path: ['endTime'],
  });

export const updateSessionStatusSchema = z.object({
  status: z.nativeEnum(SessionStatus),
  notes: z.string().trim().max(400).nullable().optional(),
});

export type AvailabilityShiftInput = z.infer<typeof availabilitySlotSchema>;
export type ReplaceAvailabilityInput = z.infer<typeof replaceAvailabilitySchema>;
export type BookSessionInput = z.infer<typeof bookSessionSchema>;
export type UpdateSessionStatusInput = z.infer<typeof updateSessionStatusSchema>;
