import { Router, type RequestHandler } from 'express';
import type { createFocusController } from '../controllers/focus.controller.ts';
import { validateBody, validateQuery } from '../middleware/validate.ts';
import { createFocusSessionSchema, focusSessionQuerySchema } from '../schemas/focus.schema.ts';

export function createFocusRouter(deps: {
  controller: ReturnType<typeof createFocusController>;
  requireAuth: RequestHandler;
}): Router {
  const router = Router();
  router.get(
    '/focus-sessions',
    deps.requireAuth,
    validateQuery(focusSessionQuerySchema),
    deps.controller.listSessions
  );
  router.post(
    '/focus-sessions',
    deps.requireAuth,
    validateBody(createFocusSessionSchema),
    deps.controller.recordSession
  );
  return router;
}
