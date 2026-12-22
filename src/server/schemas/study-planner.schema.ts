import { z } from 'zod';

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;
const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const planDateQuerySchema = z.object({
  date: z
    .string()
    .regex(isoDateRegex, 'date must use YYYY-MM-DD format.')
    .optional(),
});

export const planIdParamSchema = z.object({
  id: z.string().uuid('Invalid study plan ID.'),
});

export const generateStudyPlanSchema = z.object({
  planDate: z.string().regex(isoDateRegex, 'planDate must use YYYY-MM-DD format.'),
  startTime: z.string().regex(timeRegex, 'startTime must use 24-hour HH:MM format.'),
  availableMinutes: z
    .number()
    .int('availableMinutes must be a whole number.')
    .min(15, 'availableMinutes must be at least 15 minutes.')
    .max(720, 'availableMinutes cannot exceed 720 minutes (12 hours).'),
  includeBreaks: z.boolean().default(false),
});

export const updateStudyPlanItemSchema = z.object({
  id: z.string().uuid('Invalid plan item ID.'),
  allocatedMinutes: z
    .number()
    .int('allocatedMinutes must be a whole number.')
    .positive('allocatedMinutes must be greater than 0.')
    .max(240, 'A single block cannot exceed 240 minutes.'),
  completed: z.boolean(),
});

export const updateStudyPlanSchema = z
  .object({
    items: z.array(updateStudyPlanItemSchema).min(1).max(40).optional(),
    status: z.enum(['ACCEPTED']).optional(),
  })
  .refine((data) => data.items !== undefined || data.status !== undefined, {
    message: 'Provide items or status to update the study plan.',
  });

export type PlanDateQuery = z.infer<typeof planDateQuerySchema>;
export type PlanIdParam = z.infer<typeof planIdParamSchema>;
export type GenerateStudyPlanInput = z.infer<typeof generateStudyPlanSchema>;
export type UpdateStudyPlanInput = z.infer<typeof updateStudyPlanSchema>;
