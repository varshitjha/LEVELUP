import type { NextFunction, Response } from 'express';
import type { CreateFocusSessionInput, FocusSessionQuery } from '../schemas/focus.schema.ts';
import type { FocusService } from '../services/focus.service.ts';
import type { AuthenticatedRequest } from '../types/api.ts';
import { sendSuccess } from '../utils/response.ts';

export function createFocusController(service: FocusService) {
  return {
    async listSessions(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
      try {
        const query = (res.locals['validatedQuery'] ?? {}) as FocusSessionQuery;
        const sessions = await service.listSessions(req.auth!.userId, query);
        sendSuccess(res, { sessions }, 200, req.requestId);
      } catch (err) {
        next(err);
      }
    },

    async recordSession(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
      try {
        const body = req.body as CreateFocusSessionInput;
        const result = await service.recordSession(req.auth!.userId, body);
        sendSuccess(
          res,
          { session: result.session, duplicate: result.duplicate },
          result.duplicate ? 200 : 201,
          req.requestId
        );
      } catch (err) {
        next(err);
      }
    },
  };
}
