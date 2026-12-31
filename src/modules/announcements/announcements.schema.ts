import { AnnouncementPriority } from '@prisma/client';
import { z } from 'zod';

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const announcementIdParamSchema = z.object({
  id: z.string().trim().min(1),
});

export const createAnnouncementSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters.').max(120),
  message: z.string().trim().min(5, 'Message must be at least 5 characters.').max(1000),
  priority: z.nativeEnum(AnnouncementPriority).default(AnnouncementPriority.INFO),
  isPinned: z.boolean().default(false),
  showOnOverview: z.boolean().default(false),
  isActive: z.boolean().default(true),
  expiresAt: z.string().regex(dateRegex, 'Use YYYY-MM-DD date format.').nullable().optional(),
});

export const updateAnnouncementSchema = createAnnouncementSchema.partial();

export type CreateAnnouncementInput = z.infer<typeof createAnnouncementSchema>;
export type UpdateAnnouncementInput = z.infer<typeof updateAnnouncementSchema>;
