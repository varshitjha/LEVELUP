import type { NextFunction, Response } from 'express';
import type { AuthService } from '../services/auth.service.ts';
import type { AuthenticatedRequest } from '../types/api.ts';
import { parseCookieHeader } from '../utils/cookies.ts';
import { AppError } from './error-handler.ts';

export type FirebaseVerifier = (token: string) => Promise<{
  uid: string;
  email?: string;
  name?: string;
}>;

export function createRequireAuth(deps: {
  authService: AuthService;
  sessionCookieName: string;
  verifyFirebaseToken: FirebaseVerifier;
}) {
  const { authService, sessionCookieName, verifyFirebaseToken } = deps;

  return async (
    req: AuthenticatedRequest,
    _res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      // 1. Prefer explicit Firebase Authorization: Bearer <idToken>
      const authHeader = req.headers.authorization;
      if (authHeader && authHeader.startsWith('Bearer ')) {
        const idToken = authHeader.slice('Bearer '.length).trim();
        if (!idToken) {
          throw new AppError(401, 'UNAUTHORIZED', 'Empty authorization token.');
        }

        const decoded = await verifyFirebaseToken(idToken).catch(() => {
          throw new AppError(401, 'INVALID_TOKEN', 'Invalid or expired authorization token.');
        });

        const synced = await authService.syncFirebaseUser(
          decoded.uid,
          decoded.email ?? `${decoded.uid}@users.local`,
          decoded.name
        );

        req.auth = {
          userId: synced.id,
          authMethod: 'firebase_bearer',
          firebaseUid: decoded.uid,
        };
        next();
        return;
      }

      // 2. Fall back to server-managed HttpOnly session cookie
      const cookies = parseCookieHeader(req.headers.cookie);
      const rawSessionToken = cookies[sessionCookieName];
      if (!rawSessionToken) {
        throw new AppError(401, 'UNAUTHORIZED', 'Authentication required.');
      }

      const verified = await authService.verifySessionToken(rawSessionToken);
      if (!verified) {
        throw new AppError(401, 'SESSION_EXPIRED', 'Session is invalid or has expired.');
      }

      req.auth = {
        userId: verified.userId,
        authMethod: 'session_cookie',
        sessionId: verified.sessionId,
      };
      next();
    } catch (error) {
      next(error);
    }
  };
}
