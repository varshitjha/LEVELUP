export const FOCUS_MIN_SAVE_SECONDS = 30;
export const FOCUS_MAX_MINUTES = 720;

export interface ActiveFocusDraft {
  id: string;
  userId: string;
  status: 'running' | 'paused';
  startedAtIso: string;
  accumulatedMs: number;
  runningSinceMs: number | null;
  objectiveId: string | null;
  skillId: string | null;
}

export interface SaveFocusSessionPayload {
  id: string;
  objectiveId: string | null;
  skillId: string | null;
  startedAt: string;
  completedAt: string;
  durationMinutes: number;
}

export function getFocusStorageKey(userId: string): string {
  return `levelup.focus-active.v1.${userId}`;
}

export function getElapsedMs(draft: ActiveFocusDraft | null, nowMs: number): number {
  if (!draft) return 0;
  const base = Number.isFinite(draft.accumulatedMs) ? Math.max(0, draft.accumulatedMs) : 0;
  if (draft.status !== 'running' || draft.runningSinceMs === null) {
    return Math.min(base, FOCUS_MAX_MINUTES * 60_000);
  }
  const delta = Math.max(0, nowMs - draft.runningSinceMs);
  return Math.min(base + delta, FOCUS_MAX_MINUTES * 60_000);
}

export function startTimerDraft(input: {
  id: string;
  userId: string;
  nowMs: number;
  objectiveId: string | null;
  skillId: string | null;
}): ActiveFocusDraft {
  return {
    id: input.id,
    userId: input.userId,
    status: 'running',
    startedAtIso: new Date(input.nowMs).toISOString(),
    accumulatedMs: 0,
    runningSinceMs: input.nowMs,
    objectiveId: input.objectiveId,
    skillId: input.skillId,
  };
}

export function pauseTimerDraft(draft: ActiveFocusDraft, nowMs: number): ActiveFocusDraft {
  if (draft.status !== 'running') return draft;
  return {
    ...draft,
    status: 'paused',
    accumulatedMs: getElapsedMs(draft, nowMs),
    runningSinceMs: null,
  };
}

export function resumeTimerDraft(draft: ActiveFocusDraft, nowMs: number): ActiveFocusDraft {
  if (draft.status !== 'paused') return draft;
  return {
    ...draft,
    status: 'running',
    runningSinceMs: nowMs,
  };
}

/**
 * Computes integer minutes for persistence.
 * Sessions shorter than 30 seconds return 0 so interrupted accidental starts are never inflated.
 * Sessions >= 30 seconds round to the nearest minute (capped at 720m).
 */
export function computeSessionDurationMinutes(elapsedMs: number): number {
  const safeMs = Math.max(0, elapsedMs);
  const elapsedSeconds = safeMs / 1000;
  if (elapsedSeconds < FOCUS_MIN_SAVE_SECONDS) {
    return 0;
  }
  return Math.min(FOCUS_MAX_MINUTES, Math.round(elapsedSeconds / 60));
}

export function formatElapsedClock(elapsedMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(elapsedMs / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

export function buildCompletePayload(
  draft: ActiveFocusDraft,
  nowMs: number
): SaveFocusSessionPayload | null {
  const elapsedMs = getElapsedMs(draft, nowMs);
  const durationMinutes = computeSessionDurationMinutes(elapsedMs);
  if (durationMinutes < 1) {
    return null;
  }

  const startedAtMs = Date.parse(draft.startedAtIso);
  const safeStartedAtMs = Number.isFinite(startedAtMs) ? Math.min(startedAtMs, nowMs) : nowMs - elapsedMs;
  const completedAtMs = Math.max(safeStartedAtMs, nowMs);

  return {
    id: draft.id,
    objectiveId: draft.objectiveId,
    skillId: draft.skillId,
    startedAt: new Date(safeStartedAtMs).toISOString(),
    completedAt: new Date(completedAtMs).toISOString(),
    durationMinutes,
  };
}

export function isValidActiveFocusDraft(
  value: unknown,
  expectedUserId: string
): value is ActiveFocusDraft {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  if (typeof v['id'] !== 'string' || v['id'].length < 8) return false;
  if (v['userId'] !== expectedUserId) return false;
  if (v['status'] !== 'running' && v['status'] !== 'paused') return false;
  if (typeof v['startedAtIso'] !== 'string' || Number.isNaN(Date.parse(v['startedAtIso']))) {
    return false;
  }
  if (typeof v['accumulatedMs'] !== 'number' || !Number.isFinite(v['accumulatedMs']) || v['accumulatedMs'] < 0) {
    return false;
  }
  if (v['status'] === 'running') {
    if (typeof v['runningSinceMs'] !== 'number' || !Number.isFinite(v['runningSinceMs'])) {
      return false;
    }
  } else if (v['runningSinceMs'] !== null) {
    return false;
  }
  if (v['objectiveId'] !== null && typeof v['objectiveId'] !== 'string') return false;
  if (v['skillId'] !== null && typeof v['skillId'] !== 'string') return false;
  return true;
}
