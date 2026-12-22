import { AppError } from '../middleware/error-handler.ts';
import type { FocusRepository, FocusSessionRecord } from '../repositories/focus.repository.ts';
import type { CreateFocusSessionInput, FocusSessionQuery } from '../schemas/focus.schema.ts';

const FUTURE_SKEW_MS = 5 * 60_000;

export interface FocusSessionDto {
  id: string;
  objectiveId: string | null;
  objectiveTitle: string | null;
  skillId: string | null;
  skillName: string | null;
  durationMinutes: number;
  startedAt: string;
  completedAt: string | null;
}

function serializeFocusSession(row: FocusSessionRecord): FocusSessionDto {
  return {
    id: row.id,
    objectiveId: row.objectiveId,
    objectiveTitle: row.objectiveTitle,
    skillId: row.skillId,
    skillName: row.skillName,
    durationMinutes: row.durationMinutes,
    startedAt: row.startedAt.toISOString(),
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
  };
}

export function createFocusService(repo: FocusRepository) {
  return {
    async listSessions(userId: string, query: FocusSessionQuery = {}): Promise<FocusSessionDto[]> {
      const limit = query.limit ?? 50;
      const rows = await repo.listByUser(userId, limit);
      return rows.map(serializeFocusSession);
    },

    async recordSession(
      userId: string,
      input: CreateFocusSessionInput
    ): Promise<{ session: FocusSessionDto; duplicate: boolean }> {
      const startedAtMs = Date.parse(input.startedAt);
      const completedAtMs = Date.parse(input.completedAt);
      const nowMs = Date.now();

      if (!Number.isFinite(startedAtMs) || !Number.isFinite(completedAtMs)) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Session timestamps must be valid ISO dates.');
      }

      if (completedAtMs < startedAtMs) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Completion time cannot be earlier than start time.', [
          { field: 'completedAt', message: 'Must be on or after startedAt.' },
        ]);
      }

      if (startedAtMs > nowMs + FUTURE_SKEW_MS || completedAtMs > nowMs + FUTURE_SKEW_MS) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Session timestamps cannot be in the future.');
      }

      const wallClockMaxMinutes = Math.max(1, Math.ceil((completedAtMs - startedAtMs) / 60_000) + 1);
      if (input.durationMinutes > wallClockMaxMinutes) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Recorded duration cannot exceed elapsed session time.',
          [{ field: 'durationMinutes', message: `Must be at most ${wallClockMaxMinutes} minutes.` }]
        );
      }

      const result = await repo.createIdempotent(userId, {
        id: input.id,
        objectiveId: input.objectiveId,
        skillId: input.skillId,
        startedAt: new Date(startedAtMs),
        completedAt: new Date(completedAtMs),
        durationMinutes: input.durationMinutes,
      });

      if (result.status === 'conflict') {
        throw new AppError(409, 'SESSION_CONFLICT', 'Session ID is already in use.');
      }
      if (result.status === 'objective_not_found') {
        throw new AppError(404, 'OBJECTIVE_NOT_FOUND', 'Linked objective was not found.');
      }
      if (result.status === 'skill_not_found') {
        throw new AppError(404, 'SKILL_NOT_FOUND', 'Linked skill was not found.');
      }

      return {
        session: serializeFocusSession(result.session),
        duplicate: result.status === 'duplicate',
      };
    },
  };
}

export type FocusService = ReturnType<typeof createFocusService>;
