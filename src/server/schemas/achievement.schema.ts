import { z } from 'zod';

export const achievementQuerySchema = z.object({
  category: z.enum(['objectives', 'missions', 'skills', 'focus']).optional(),
  status: z.enum(['unlocked', 'locked']).optional(),
  tzOffsetMinutes: z.coerce.number().int().min(-840).max(840).optional(),
});

export type AchievementQuery = z.infer<typeof achievementQuerySchema>;
