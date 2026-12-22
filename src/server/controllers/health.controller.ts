import type { Request, Response } from 'express';
import { sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import type { AuthenticatedRequest } from '../types/api.ts';
import { sendError, sendSuccess } from '../utils/response.ts';

export function getHealth(req: Request, res: Response): void {
  const requestId = (req as AuthenticatedRequest).requestId;
  sendSuccess(
    res,
    {
      status: 'ok',
      service: 'levelup-api',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
    },
    200,
    requestId
  );
}

export async function getReadiness(req: Request, res: Response): Promise<void> {
  const requestId = (req as AuthenticatedRequest).requestId;
  try {
    await db.execute(sql`SELECT 1`);
    sendSuccess(
      res,
      {
        status: 'ready',
        database: 'connected',
        aiPlannerConfigured: Boolean(process.env['GEMINI_API_KEY']?.trim()),
        timestamp: new Date().toISOString(),
      },
      200,
      requestId
    );
  } catch (err) {
    console.error('Readiness check database failure:', { requestId, err });
    sendError(
      res,
      503,
      'DATABASE_UNAVAILABLE',
      'Database connection is currently unavailable.',
      undefined,
      requestId
    );
  }
}

