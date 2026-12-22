import type { NextFunction, Request, Response } from 'express';
import type { ApiErrorDetail, AuthenticatedRequest } from '../types/api.ts';
import { sendError } from '../utils/response.ts';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: ApiErrorDetail[];

  constructor(statusCode: number, code: string, message: string, details?: ApiErrorDetail[]) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function notFoundHandler(req: Request, res: Response): void {
  const requestId = (req as AuthenticatedRequest).requestId;
  sendError(res, 404, 'NOT_FOUND', `Route ${req.method} ${req.path} not found.`, undefined, requestId);
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  const requestId = (req as AuthenticatedRequest).requestId;

  if (err instanceof AppError) {
    sendError(res, err.statusCode, err.code, err.message, err.details, requestId);
    return;
  }

  // Handle malformed JSON request bodies cleanly from express.json()
  if (
    err instanceof SyntaxError &&
    'status' in err &&
    (err as { status?: unknown }).status === 400
  ) {
    sendError(res, 400, 'INVALID_JSON', 'Request body contains invalid JSON.', undefined, requestId);
    return;
  }

  console.error('Unhandled API error:', { requestId, err });
  sendError(
    res,
    500,
    'INTERNAL_SERVER_ERROR',
    'An unexpected server error occurred. Please try again later.',
    undefined,
    requestId
  );
}
