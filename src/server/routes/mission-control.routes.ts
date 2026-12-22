import { Router, type RequestHandler } from 'express';
import type { createMissionControlController } from '../controllers/mission-control.controller.ts';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.ts';
import {
  createGoalSchema,
  createMissionSchema,
  createObjectiveSchema,
  createSkillSchema,
  goalQuerySchema,
  missionQuerySchema,
  objectiveQuerySchema,
  reopenObjectiveSchema,
  skillQuerySchema,
  updateGoalSchema,
  updateMissionSchema,
  updateObjectiveSchema,
  updateSkillSchema,
  uuidParamSchema,
} from '../schemas/mission-control.schema.ts';

export function createMissionControlRouter(deps: {
  controller: ReturnType<typeof createMissionControlController>;
  requireAuth: RequestHandler;
}): Router {
  const router = Router();
  const { controller, requireAuth } = deps;

  // Analytics summary (requireAuth attached per route so unknown /api/* paths fall through to 404)
  router.get('/mission-control/summary', requireAuth, controller.getSummary);

  // Goals
  router.get('/goals', requireAuth, validateQuery(goalQuerySchema), controller.listGoals);
  router.get('/goals/:id', requireAuth, validateParams(uuidParamSchema), controller.getGoal);
  router.post('/goals', requireAuth, validateBody(createGoalSchema), controller.createGoal);
  router.patch(
    '/goals/:id',
    requireAuth,
    validateParams(uuidParamSchema),
    validateBody(updateGoalSchema),
    controller.updateGoal
  );
  router.delete('/goals/:id', requireAuth, validateParams(uuidParamSchema), controller.deleteGoal);

  // Missions
  router.get('/missions', requireAuth, validateQuery(missionQuerySchema), controller.listMissions);
  router.get('/missions/:id', requireAuth, validateParams(uuidParamSchema), controller.getMission);
  router.post('/missions', requireAuth, validateBody(createMissionSchema), controller.createMission);
  router.patch(
    '/missions/:id',
    requireAuth,
    validateParams(uuidParamSchema),
    validateBody(updateMissionSchema),
    controller.updateMission
  );
  router.delete('/missions/:id', requireAuth, validateParams(uuidParamSchema), controller.deleteMission);

  // Skills
  router.get('/skills', requireAuth, validateQuery(skillQuerySchema), controller.listSkills);
  router.get('/skills/:id', requireAuth, validateParams(uuidParamSchema), controller.getSkill);
  router.post('/skills', requireAuth, validateBody(createSkillSchema), controller.createSkill);
  router.patch(
    '/skills/:id',
    requireAuth,
    validateParams(uuidParamSchema),
    validateBody(updateSkillSchema),
    controller.updateSkill
  );
  router.delete('/skills/:id', requireAuth, validateParams(uuidParamSchema), controller.deleteSkill);

  // Objectives
  router.get('/objectives', requireAuth, validateQuery(objectiveQuerySchema), controller.listObjectives);
  router.get('/objectives/:id', requireAuth, validateParams(uuidParamSchema), controller.getObjective);
  router.post('/objectives', requireAuth, validateBody(createObjectiveSchema), controller.createObjective);
  router.patch(
    '/objectives/:id',
    requireAuth,
    validateParams(uuidParamSchema),
    validateBody(updateObjectiveSchema),
    controller.updateObjective
  );
  router.post(
    '/objectives/:id/complete',
    requireAuth,
    validateParams(uuidParamSchema),
    controller.completeObjective
  );
  router.post(
    '/objectives/:id/reopen',
    requireAuth,
    validateParams(uuidParamSchema),
    validateBody(reopenObjectiveSchema),
    controller.reopenObjective
  );
  router.delete('/objectives/:id', requireAuth, validateParams(uuidParamSchema), controller.deleteObjective);

  return router;
}
