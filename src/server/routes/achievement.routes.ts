import { Router, type RequestHandler } from 'express';
import type { createAchievementController } from '../controllers/achievement.controller.ts';
import { validateQuery } from '../middleware/validate.ts';
import { achievementQuerySchema } from '../schemas/achievement.schema.ts';

export function createAchievementRouter(deps: {
  controller: ReturnType<typeof createAchievementController>;
  requireAuth: RequestHandler;
}): Router {
  const router = Router();
  router.get(
    '/achievements',
    deps.requireAuth,
    validateQuery(achievementQuerySchema),
    deps.controller.list
  );
  return router;
}
