import type { NextFunction, Response } from 'express';
import type { AchievementQuery } from '../schemas/achievement.schema.ts';
import type { AchievementService } from '../services/achievement.service.ts';
import type { AuthenticatedRequest } from '../types/api.ts';
import { sendSuccess } from '../utils/response.ts';

export function createAchievementController(service: AchievementService) {
  return {
    async list(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
      try {
        const query = (res.locals['validatedQuery'] ?? {}) as AchievementQuery;
        const data = await service.listAchievements(req.auth!.userId, query);
        sendSuccess(res, data, 200, req.requestId);
      } catch (err) {
        next(err);
      }
    },
  };
}
