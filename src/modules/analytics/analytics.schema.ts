import { z } from 'zod';

export const analyticsOverviewQuerySchema = z.object({
  months: z.coerce.number().int().min(3).max(12).default(6),
});

export type AnalyticsOverviewQuery = z.infer<typeof analyticsOverviewQuerySchema>;
