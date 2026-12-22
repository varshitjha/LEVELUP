import type { NextFunction, Request, Response } from 'express';
import type { ZodType } from 'zod';
import { AppError } from './error-handler.ts';

function formatIssues(issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>) {
  return issues.map((issue) => ({
    field: issue.path.map(String).join('.') || undefined,
    message: issue.message,
  }));
}

export function validateBody<T>(schema: ZodType<T>) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      next(
        new AppError(400, 'VALIDATION_ERROR', 'Request validation failed.', formatIssues(parsed.error.issues))
      );
      return;
    }
    req.body = parsed.data;
    next();
  };
}

export function validateParams<T>(schema: ZodType<T>) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.params);
    if (!parsed.success) {
      next(
        new AppError(400, 'VALIDATION_ERROR', 'Invalid route parameters.', formatIssues(parsed.error.issues))
      );
      return;
    }
    req.params = parsed.data as Request['params'];
    next();
  };
}

export function validateQuery<T>(schema: ZodType<T>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.query);
    if (!parsed.success) {
      next(
        new AppError(400, 'VALIDATION_ERROR', 'Invalid query parameters.', formatIssues(parsed.error.issues))
      );
      return;
    }
    res.locals['validatedQuery'] = parsed.data;
    next();
  };
}

