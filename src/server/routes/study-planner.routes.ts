import { Router, type RequestHandler } from 'express';
import type { createStudyPlannerController } from '../controllers/study-planner.controller.ts';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.ts';
import {
  generateStudyPlanSchema,
  planDateQuerySchema,
  planIdParamSchema,
  updateStudyPlanSchema,
} from '../schemas/study-planner.schema.ts';

export function createStudyPlannerRouter(deps: {
  controller: ReturnType<typeof createStudyPlannerController>;
  requireAuth: RequestHandler;
}): Router {
  const router = Router();

  router.get('/study-plans', deps.requireAuth, deps.controller.listPlans);
  router.get(
    '/study-plans/current',
    deps.requireAuth,
    validateQuery(planDateQuerySchema),
    deps.controller.getCurrent
  );
  router.post(
    '/study-plans/generate',
    deps.requireAuth,
    validateBody(generateStudyPlanSchema),
    deps.controller.generateDraft
  );
  router.patch(
    '/study-plans/:id',
    deps.requireAuth,
    validateParams(planIdParamSchema),
    validateBody(updateStudyPlanSchema),
    deps.controller.updatePlan
  );
  router.delete(
    '/study-plans/:id',
    deps.requireAuth,
    validateParams(planIdParamSchema),
    deps.controller.deletePlan
  );

  return router;
}
