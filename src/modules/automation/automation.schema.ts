import { AutomationStatus, NotificationChannel, NotificationStatus } from '@prisma/client';
import { z } from 'zod';

export const checkDedupeQuerySchema = z.object({
  dedupeKey: z.string().trim().min(1).max(200),
});

export const expiringMembersQuerySchema = z.object({
  offsets: z.string().trim().max(100).optional(),
});

export const duePaymentsQuerySchema = z.object({
  pendingHours: z.coerce.number().int().min(1).max(168).default(24),
  rejectedDays: z.coerce.number().int().min(1).max(30).default(7),
  dueOverdueDays: z.coerce.number().int().min(1).max(60).default(7),
});

export const inactiveMembersQuerySchema = z.object({
  days: z.coerce.number().int().min(3).max(90).default(7),
  cooldownDays: z.coerce.number().int().min(1).max(30).default(7),
  ownerAlertDays: z.coerce.number().int().min(7).max(90).default(14),
});

export const listAutomationLogsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.nativeEnum(AutomationStatus).optional(),
  workflowName: z.string().trim().max(120).optional(),
});

const notificationItemSchema = z.object({
  memberId: z.string().trim().min(1).nullable().optional(),
  channel: z.nativeEnum(NotificationChannel),
  templateKey: z.string().trim().min(1).max(120),
  recipient: z.string().trim().min(1).max(200),
  status: z.nativeEnum(NotificationStatus),
  dedupeKey: z.string().trim().min(1).max(200).nullable().optional(),
  errorMessage: z.string().max(1000).nullable().optional(),
  sentAt: z.string().datetime({ offset: true }).nullable().optional(),
  payload: z.record(z.string(), z.unknown()).nullable().optional(),
});

export const saveAutomationLogsSchema = z.object({
  automationLog: z.object({
    workflowName: z.string().trim().min(1).max(120),
    eventType: z.string().trim().min(1).max(120),
    status: z.nativeEnum(AutomationStatus),
    referenceId: z.string().trim().max(120).nullable().optional(),
    retryCount: z.coerce.number().int().min(0).max(20).default(0),
    errorMessage: z.string().max(2000).nullable().optional(),
    payload: z.record(z.string(), z.unknown()).nullable().optional(),
  }),
  notifications: z.array(notificationItemSchema).max(50).default([]),
});

export type SaveAutomationLogsInput = z.infer<typeof saveAutomationLogsSchema>;
export type ListAutomationLogsQuery = z.infer<typeof listAutomationLogsQuerySchema>;
export type DuePaymentsQuery = z.infer<typeof duePaymentsQuerySchema>;
export type InactiveMembersQuery = z.infer<typeof inactiveMembersQuerySchema>;
