import type { NextFunction, Response } from 'express';
import type { DashboardOverviewQuery, PerformanceQuery } from '../schemas/dashboard.schema.ts';
import type { DashboardService } from '../services/dashboard.service.ts';
import type { AuthenticatedRequest } from '../types/api.ts';
import { sendSuccess } from '../utils/response.ts';

export function createDashboardController(service: DashboardService) {
  return {
    async getOverview(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
      try {
        const query = (res.locals['validatedQuery'] ?? {}) as DashboardOverviewQuery;
        const data = await service.getOverview(req.auth!.userId, query);
        sendSuccess(res, data, 200, req.requestId);
      } catch (err) {
        next(err);
      }
    },
    async getPerformance(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
      try {
        const query = (res.locals['validatedQuery'] ?? {}) as PerformanceQuery;
        const data = await service.getPerformance(req.auth!.userId, query);
        sendSuccess(res, data, 200, req.requestId);
      } catch (err) {
        next(err);
      }
    },
  };
}
