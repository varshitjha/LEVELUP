import type { NextFunction, Request, Response } from 'express';
import { parseCookieHeader } from '../utils/cookies.ts';
import { AppError } from './error-handler.ts';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function normalizeHost(headerValue: string | undefined): string | null {
  if (!headerValue) return null;
  return headerValue.split(',')[0]?.trim().toLowerCase() || null;
}

/**
 * Protects cookie-authenticated state-changing requests against cross-site request forgery.
 * - Requests authenticated with an explicit Authorization: Bearer token bypass this check.
 * - Requests carrying an Origin header must match either the trusted origin allowlist
 *   or the request host (X-Forwarded-Host / Host).
 * - Requests carrying a session cookie without an Origin header must supply X-Requested-With.
 */
export function createCsrfProtection(options: {
  sessionCookieName: string;
  allowedOrigins: string[];
}) {
  const allowedOriginSet = new Set(options.allowedOrigins.map((origin) => origin.toLowerCase()));

  return (req: Request, _res: Response, next: NextFunction): void => {
    if (SAFE_METHODS.has(req.method.toUpperCase())) {
      next();
      return;
    }

    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      next();
      return;
    }

    const originHeader = req.headers.origin;
    const requestHost =
      normalizeHost(
        typeof req.headers['x-forwarded-host'] === 'string'
          ? req.headers['x-forwarded-host']
          : undefined
      ) ?? normalizeHost(req.headers.host);

    if (typeof originHeader === 'string' && originHeader.length > 0) {
      const normalizedOrigin = originHeader.trim().replace(/\/+$/, '').toLowerCase();
      if (allowedOriginSet.has(normalizedOrigin)) {
        next();
        return;
      }

      try {
        const originUrl = new URL(originHeader);
        if (requestHost && originUrl.host.toLowerCase() === requestHost) {
          next();
          return;
        }
      } catch {
        next(new AppError(403, 'CSRF_REJECTED', 'Invalid request origin.'));
        return;
      }

      next(new AppError(403, 'CSRF_REJECTED', 'Cross-origin request rejected.'));
      return;
    }

    const cookies = parseCookieHeader(req.headers.cookie);
    const hasSessionCookie = Boolean(cookies[options.sessionCookieName]);
    const hasCustomHeader = Boolean(req.headers['x-requested-with']);

    if (hasSessionCookie && !hasCustomHeader) {
      next(
        new AppError(
          403,
          'CSRF_REJECTED',
          'Missing origin or X-Requested-With header on cookie-authenticated mutation.'
        )
      );
      return;
    }

    next();
  };
}
