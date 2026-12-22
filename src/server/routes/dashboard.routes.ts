import { Router, type RequestHandler } from 'express';
import type { createDashboardController } from '../controllers/dashboard.controller.ts';
import { validateQuery } from '../middleware/validate.ts';
import { dashboardOverviewQuerySchema, performanceQuerySchema } from '../schemas/dashboard.schema.ts';

export function createDashboardRouter(deps: {
  controller: ReturnType<typeof createDashboardController>;
  requireAuth: RequestHandler;
}): Router {
  const router = Router();
  router.get(
    '/dashboard/overview',
    deps.requireAuth,
    validateQuery(dashboardOverviewQuerySchema),
    deps.controller.getOverview
  );
  router.get(
    '/performance/analytics',
    deps.requireAuth,
    validateQuery(performanceQuerySchema),
    deps.controller.getPerformance
  );
  return router;
}
