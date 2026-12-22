import { z } from 'zod';

const isoTimestampSchema = z
  .string()
  .refine((val) => !Number.isNaN(Date.parse(val)), 'Must be a valid ISO-8601 timestamp.');

export const createFocusSessionSchema = z.object({
  id: z.string().uuid('Session ID must be a valid UUID.').optional(),
  objectiveId: z.union([z.string().uuid('Objective ID must be a valid UUID.'), z.null()]).optional(),
  skillId: z.union([z.string().uuid('Skill ID must be a valid UUID.'), z.null()]).optional(),
  startedAt: isoTimestampSchema,
  completedAt: isoTimestampSchema,
  durationMinutes: z
    .number()
    .int('Duration must be a whole number of minutes.')
    .min(1, 'Duration must be at least 1 minute.')
    .max(720, 'Duration cannot exceed 720 minutes (12 hours).'),
});

export const focusSessionQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export type CreateFocusSessionInput = z.infer<typeof createFocusSessionSchema>;
export type FocusSessionQuery = z.infer<typeof focusSessionQuerySchema>;
