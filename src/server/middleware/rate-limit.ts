import type { NextFunction, Request, Response } from 'express';
import type { AuthenticatedRequest } from '../types/api.ts';
import { sendError } from '../utils/response.ts';

interface RateLimitBucket {
  timestamps: number[];
}

export interface RateLimitOptions {
  windowMs: number;
  maxRequests: number;
  keyPrefix: string;
}

export function createRateLimiter(options: RateLimitOptions) {
  const buckets = new Map<string, RateLimitBucket>();

  function getClientKey(req: Request): string {
    const forwarded = req.headers['x-forwarded-for'];
    const rawIp =
      typeof forwarded === 'string'
        ? forwarded.split(',')[0]?.trim()
        : req.ip || req.socket.remoteAddress || 'unknown';
    const email =
      req.body && typeof req.body === 'object' && typeof (req.body as { email?: unknown }).email === 'string'
        ? (req.body as { email: string }).email.trim().toLowerCase()
        : '';
    return `${options.keyPrefix}:${rawIp}:${email}`;
  }

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const key = getClientKey(req);

    // Opportunistically keep bucket map bounded
    if (buckets.size > 5000) {
      for (const [bucketKey, bucket] of buckets) {
        if (bucket.timestamps.every((t) => t <= cutoff)) {
          buckets.delete(bucketKey);
        }
      }
    }

    const existing = buckets.get(key) ?? { timestamps: [] };
    existing.timestamps = existing.timestamps.filter((t) => t > cutoff);

    if (existing.timestamps.length >= options.maxRequests) {
      const oldest = existing.timestamps[0] ?? now;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      sendError(
        res,
        429,
        'TOO_MANY_REQUESTS',
        'Too many attempts. Please wait before trying again.',
        undefined,
        (req as AuthenticatedRequest).requestId
      );
      return;
    }

    existing.timestamps.push(now);
    buckets.set(key, existing);
    next();
  };
}
