import type { NextFunction, Response } from 'express';
import type { MissionControlService } from '../services/mission-control.service.ts';
import type {
  CreateGoalInput,
  CreateMissionInput,
  CreateObjectiveInput,
  CreateSkillInput,
  GoalQuery,
  MissionQuery,
  ObjectiveQuery,
  SkillQuery,
  UpdateGoalInput,
  UpdateMissionInput,
  UpdateObjectiveInput,
  UpdateSkillInput,
} from '../schemas/mission-control.schema.ts';
import type { AuthenticatedRequest } from '../types/api.ts';
import { sendSuccess } from '../utils/response.ts';

export function createMissionControlController(service: MissionControlService) {
  return {
    // Summary
    async getSummary(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
      try {
        const data = await service.getSummary(req.auth!.userId);
        sendSuccess(res, data, 200, req.requestId);
      } catch (err) {
        next(err);
      }
    },

    // Goals
    async listGoals(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
      try {
        const query = (res.locals['validatedQuery'] ?? {}) as GoalQuery;
        const data = await service.listGoals(req.auth!.userId, query);
        sendSuccess(res, { goals: data }, 200, req.requestId);
      } catch (err) {
        next(err);
      }
    },
    async getGoal(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
      try {
        const data = await service.getGoalDetail(req.auth!.userId, req.params['id'] as string);
        sendSuccess(res, { goal: data }, 200, req.requestId);
      } catch (err) {
        next(err);
      }
    },
    async createGoal(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
      try {
        const data = await service.createGoal(req.auth!.userId, req.body as CreateGoalInput);
        sendSuccess(res, { goal: data }, 201, req.requestId);
      } catch (err) {
        next(err);
      }
    },
    async updateGoal(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
      try {
        const data = await service.updateGoal(
          req.auth!.userId,
          req.params['id'] as string,
          req.body as UpdateGoalInput
        );
        sendSuccess(res, { goal: data }, 200, req.requestId);
      } catch (err) {
        next(err);
      }
    },
    async deleteGoal(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
      try {
        const data = await service.deleteGoal(req.auth!.userId, req.params['id'] as string);
        sendSuccess(res, data, 200, req.requestId);
      } catch (err) {
        next(err);
      }
    },

    // Missions
    async listMissions(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
      try {
        const query = (res.locals['validatedQuery'] ?? {}) as MissionQuery;
        const data = await service.listMissions(req.auth!.userId, query);
        sendSuccess(res, { missions: data }, 200, req.requestId);
      } catch (err) {
        next(err);
      }
    },
    async getMission(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
      try {
        const data = await service.getMissionDetail(req.auth!.userId, req.params['id'] as string);
        sendSuccess(res, { mission: data }, 200, req.requestId);
      } catch (err) {
        next(err);
      }
    },
    async createMission(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
      try {
        const data = await service.createMission(req.auth!.userId, req.body as CreateMissionInput);
        sendSuccess(res, { mission: data }, 201, req.requestId);
      } catch (err) {
        next(err);
      }
    },
    async updateMission(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
      try {
        const data = await service.updateMission(
          req.auth!.userId,
          req.params['id'] as string,
          req.body as UpdateMissionInput
        );
        sendSuccess(res, { mission: data }, 200, req.requestId);
      } catch (err) {
        next(err);
      }
    },
    async deleteMission(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
      try {
        const data = await service.deleteMission(req.auth!.userId, req.params['id'] as string);
        sendSuccess(res, data, 200, req.requestId);
      } catch (err) {
        next(err);
      }
    },

    // Skills
    async listSkills(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
      try {
        const query = (res.locals['validatedQuery'] ?? {}) as SkillQuery;
        const data = await service.listSkills(req.auth!.userId, query);
        sendSuccess(res, { skills: data }, 200, req.requestId);
      } catch (err) {
        next(err);
      }
    },
    async getSkill(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
      try {
        const data = await service.getSkillDetail(req.auth!.userId, req.params['id'] as string);
        sendSuccess(res, { skill: data }, 200, req.requestId);
      } catch (err) {
        next(err);
      }
    },
    async createSkill(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
      try {
        const data = await service.createSkill(req.auth!.userId, req.body as CreateSkillInput);
        sendSuccess(res, { skill: data }, 201, req.requestId);
      } catch (err) {
        next(err);
      }
    },
    async updateSkill(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
      try {
        const data = await service.updateSkill(
          req.auth!.userId,
          req.params['id'] as string,
          req.body as UpdateSkillInput
        );
        sendSuccess(res, { skill: data }, 200, req.requestId);
      } catch (err) {
        next(err);
      }
    },
    async deleteSkill(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
      try {
        const data = await service.deleteSkill(req.auth!.userId, req.params['id'] as string);
        sendSuccess(res, data, 200, req.requestId);
      } catch (err) {
        next(err);
      }
    },

    // Objectives
    async listObjectives(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
      try {
        const query = (res.locals['validatedQuery'] ?? {}) as ObjectiveQuery;
        const data = await service.listObjectives(req.auth!.userId, query);
        sendSuccess(res, { objectives: data }, 200, req.requestId);
      } catch (err) {
        next(err);
      }
    },
    async getObjective(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
      try {
        const data = await service.getObjectiveDetail(req.auth!.userId, req.params['id'] as string);
        sendSuccess(res, { objective: data }, 200, req.requestId);
      } catch (err) {
        next(err);
      }
    },
    async createObjective(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
      try {
        const data = await service.createObjective(req.auth!.userId, req.body as CreateObjectiveInput);
        sendSuccess(res, { objective: data }, 201, req.requestId);
      } catch (err) {
        next(err);
      }
    },
    async updateObjective(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
      try {
        const data = await service.updateObjective(
          req.auth!.userId,
          req.params['id'] as string,
          req.body as UpdateObjectiveInput
        );
        sendSuccess(res, { objective: data }, 200, req.requestId);
      } catch (err) {
        next(err);
      }
    },
    async completeObjective(
      req: AuthenticatedRequest,
      res: Response,
      next: NextFunction
    ): Promise<void> {
      try {
        const data = await service.completeObjective(req.auth!.userId, req.params['id'] as string);
        sendSuccess(res, data, 200, req.requestId);
      } catch (err) {
        next(err);
      }
    },
    async reopenObjective(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
      try {
        const body = (req.body ?? {}) as { status?: 'NOT_STARTED' | 'IN_PROGRESS' };
        const data = await service.reopenObjective(
          req.auth!.userId,
          req.params['id'] as string,
          body.status ?? 'IN_PROGRESS'
        );
        sendSuccess(res, { objective: data }, 200, req.requestId);
      } catch (err) {
        next(err);
      }
    },
    async deleteObjective(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
      try {
        const data = await service.deleteObjective(req.auth!.userId, req.params['id'] as string);
        sendSuccess(res, data, 200, req.requestId);
      } catch (err) {
        next(err);
      }
    },
  };
}
