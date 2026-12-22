import type { NextFunction, Response } from 'express';
import type { LoginInput, RegisterInput } from '../schemas/auth.schema.ts';
import type { AuthService } from '../services/auth.service.ts';
import type { AuthenticatedRequest } from '../types/api.ts';
import {
  clearSessionCookie,
  parseCookieHeader,
  setSessionCookie,
} from '../utils/cookies.ts';
import { sendSuccess } from '../utils/response.ts';

export function createAuthController(deps: {
  authService: AuthService;
  sessionCookieName: string;
  sessionTtlMs: number;
}) {
  const { authService, sessionCookieName, sessionTtlMs } = deps;
  const maxAgeSeconds = Math.floor(sessionTtlMs / 1000);

  return {
    async register(
      req: AuthenticatedRequest,
      res: Response,
      next: NextFunction
    ): Promise<void> {
      try {
        const input = req.body as RegisterInput;
        const result = await authService.register(input);
        setSessionCookie(res, {
          name: sessionCookieName,
          token: result.sessionToken,
          maxAgeSeconds,
        });
        sendSuccess(
          res,
          { user: result.user, expiresAt: result.expiresAt.toISOString() },
          201,
          req.requestId
        );
      } catch (error) {
        next(error);
      }
    },

    async login(
      req: AuthenticatedRequest,
      res: Response,
      next: NextFunction
    ): Promise<void> {
      try {
        const input = req.body as LoginInput;
        const cookies = parseCookieHeader(req.headers.cookie);
        const existingToken = cookies[sessionCookieName];
        const result = await authService.login(input, existingToken);
        setSessionCookie(res, {
          name: sessionCookieName,
          token: result.sessionToken,
          maxAgeSeconds,
        });
        sendSuccess(
          res,
          { user: result.user, expiresAt: result.expiresAt.toISOString() },
          200,
          req.requestId
        );
      } catch (error) {
        next(error);
      }
    },

    async logout(
      req: AuthenticatedRequest,
      res: Response,
      next: NextFunction
    ): Promise<void> {
      try {
        const cookies = parseCookieHeader(req.headers.cookie);
        const rawToken = cookies[sessionCookieName];
        await authService.logout(rawToken);
        clearSessionCookie(res, sessionCookieName);
        sendSuccess(res, { loggedOut: true }, 200, req.requestId);
      } catch (error) {
        next(error);
      }
    },

    async me(
      req: AuthenticatedRequest,
      res: Response,
      next: NextFunction
    ): Promise<void> {
      try {
        const userId = req.auth!.userId;
        const user = await authService.getMe(userId);
        sendSuccess(
          res,
          { user, authMethod: req.auth!.authMethod },
          200,
          req.requestId
        );
      } catch (error) {
        next(error);
      }
    },
  };
}
