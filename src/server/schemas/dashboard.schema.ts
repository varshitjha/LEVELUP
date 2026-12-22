import { z } from 'zod';

export const dashboardOverviewQuerySchema = z.object({
  today: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format for today.')
    .refine((value) => {
      const [y, m, d] = value.split('-').map(Number);
      if (!y || !m || !d) return false;
      const dt = new Date(Date.UTC(y, m - 1, d));
      return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
    }, 'Invalid calendar date for today.')
    .optional(),
  tzOffsetMinutes: z
    .coerce.number()
    .int()
    .min(-840, 'Invalid timezone offset.')
    .max(840, 'Invalid timezone offset.')
    .optional(),
});

export const performanceQuerySchema = dashboardOverviewQuerySchema.extend({
  days: z
    .coerce.number()
    .int()
    .refine((n): n is 7 | 14 | 30 => n === 7 || n === 14 || n === 30, 'days must be 7, 14, or 30.')
    .optional(),
});

export type DashboardOverviewQuery = z.infer<typeof dashboardOverviewQuerySchema>;
export type PerformanceQuery = z.infer<typeof performanceQuerySchema>;
