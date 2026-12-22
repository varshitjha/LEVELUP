import type { NextFunction, Response } from 'express';
import type {
  GenerateStudyPlanInput,
  PlanDateQuery,
  PlanIdParam,
  UpdateStudyPlanInput,
} from '../schemas/study-planner.schema.ts';
import type { StudyPlannerService } from '../services/study-planner.service.ts';
import type { AuthenticatedRequest } from '../types/api.ts';
import { sendSuccess } from '../utils/response.ts';

function defaultTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function createStudyPlannerController(service: StudyPlannerService) {
  return {
    async listPlans(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
      try {
        const plans = await service.listPlans(req.auth!.userId);
        sendSuccess(res, { plans }, 200, req.requestId);
      } catch (err) {
        next(err);
      }
    },

    async getCurrent(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
      try {
        const query = (res.locals['validatedQuery'] ?? {}) as PlanDateQuery;
        const planDate = query.date ?? defaultTodayIso();
        const data = await service.getCurrent(req.auth!.userId, planDate);
        sendSuccess(res, data, 200, req.requestId);
      } catch (err) {
        next(err);
      }
    },

    async generateDraft(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
      try {
        const body = req.body as GenerateStudyPlanInput;
        const plan = await service.generateDraft(req.auth!.userId, body);
        sendSuccess(res, { plan }, 201, req.requestId);
      } catch (err) {
        next(err);
      }
    },

    async updatePlan(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
      try {
        const { id } = req.params as PlanIdParam;
        const body = req.body as UpdateStudyPlanInput;
        const plan = await service.updatePlan(req.auth!.userId, id, body);
        sendSuccess(res, { plan }, 200, req.requestId);
      } catch (err) {
        next(err);
      }
    },

    async deletePlan(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
      try {
        const { id } = req.params as PlanIdParam;
        const result = await service.deletePlan(req.auth!.userId, id);
        sendSuccess(res, result, 200, req.requestId);
      } catch (err) {
        next(err);
      }
    },
  };
}
