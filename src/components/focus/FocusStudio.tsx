import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Clock, Pause, Play, RefreshCw, Square, Timer } from 'lucide-react';
import {
  FOCUS_MIN_SAVE_SECONDS,
  buildCompletePayload,
  formatElapsedClock,
  getElapsedMs,
  getFocusStorageKey,
  isValidActiveFocusDraft,
  pauseTimerDraft,
  resumeTimerDraft,
  startTimerDraft,
  type ActiveFocusDraft,
} from '../../lib/focusTimer';
import { formatMinutesToHours } from '../../lib/metrics';
import type { WeeklyFocusDto } from '../command/types';
import { ApiClientError, missionControlApi } from '../mission-control/api';
import { AuthGate } from '../mission-control/AuthGate';
import type { AuthUserDto, ObjectiveDto, SkillDto } from '../mission-control/types';
import { Button, EmptyState, SectionHeader } from '../ui/Primitives';
import type { FocusSessionDto } from './types';

interface FocusStudioProps {
  authState: 'checking' | 'unauthenticated' | 'authenticated';
  user: AuthUserDto | null;
  weeklyFocus: WeeklyFocusDto | null;
  dataVersion: number;
  onAuthenticated: (user: AuthUserDto) => void;
  onSessionExpired: () => void;
  onSessionSaved: () => void;
}

function readStoredDraft(userId: string): ActiveFocusDraft | null {
  try {
    const raw = window.localStorage.getItem(getFocusStorageKey(userId));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isValidActiveFocusDraft(parsed, userId) ? parsed : null;
  } catch {
    return null;
  }
}

function writeStoredDraft(userId: string, draft: ActiveFocusDraft | null): void {
  try {
    const key = getFocusStorageKey(userId);
    if (!draft) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, JSON.stringify(draft));
    }
  } catch {
    // Ignore storage quota errors
  }
}

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function formatSessionTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function FocusStudio({
  authState,
  user,
  weeklyFocus,
  dataVersion,
  onAuthenticated,
  onSessionExpired,
  onSessionSaved,
}: FocusStudioProps) {
  const [sessions, setSessions] = useState<FocusSessionDto[]>([]);
  const [objectives, setObjectives] = useState<ObjectiveDto[]>([]);
  const [skills, setSkills] = useState<SkillDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  const [draft, setDraft] = useState<ActiveFocusDraft | null>(null);
  const [selectedObjectiveId, setSelectedObjectiveId] = useState<string>('');
  const [selectedSkillId, setSelectedSkillId] = useState<string>('');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const [saving, setSaving] = useState(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);

  const loadReqIdRef = useRef(0);
  const hydratedUserRef = useRef<string | null>(null);

  // Restore user-scoped active session on mount / user switch (survives browser refresh)
  useEffect(() => {
    if (authState !== 'authenticated' || !user) {
      hydratedUserRef.current = null;
      setDraft(null);
      setConfirmDiscardOpen(false);
      return;
    }
    if (hydratedUserRef.current === user.id) return;
    hydratedUserRef.current = user.id;

    const restored = readStoredDraft(user.id);
    if (restored) {
      setDraft(restored);
      setSelectedObjectiveId(restored.objectiveId ?? '');
      setSelectedSkillId(restored.skillId ?? '');
      setNowMs(Date.now());
    } else {
      setDraft(null);
      setSelectedObjectiveId('');
      setSelectedSkillId('');
    }
  }, [authState, user]);

  // Persist active draft to localStorage strictly scoped to user.id
  useEffect(() => {
    if (authState !== 'authenticated' || !user) return;
    if (hydratedUserRef.current !== user.id) return;
    writeStoredDraft(user.id, draft);
  }, [authState, user, draft]);

  // Tick clock once per second only while running
  useEffect(() => {
    if (draft?.status !== 'running') return;
    setNowMs(Date.now());
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 500);
    return () => window.clearInterval(interval);
  }, [draft?.status]);

  const loadData = useCallback(async () => {
    if (authState !== 'authenticated') return;
    const reqId = ++loadReqIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const [sessionList, objectiveList, skillList] = await Promise.all([
        missionControlApi.listFocusSessions(50),
        missionControlApi.listObjectives({ sort: 'createdAt', order: 'desc' }),
        missionControlApi.listSkills({ sort: 'name', order: 'asc' }),
      ]);
      if (reqId !== loadReqIdRef.current) return;
      setSessions(sessionList);
      setObjectives(objectiveList);
      setSkills(skillList);
    } catch (err) {
      if (reqId !== loadReqIdRef.current) return;
      if (err instanceof ApiClientError && err.status === 401) {
        onSessionExpired();
      } else {
        setError(
          err instanceof ApiClientError
            ? err.message
            : 'Unable to load focus studio data.'
        );
      }
    } finally {
      if (reqId === loadReqIdRef.current) {
        setLoading(false);
      }
    }
  }, [authState, onSessionExpired]);

  useEffect(() => {
    void loadData();
  }, [loadData, dataVersion]);

  const selectableObjectives = useMemo(
    () => objectives.filter((o) => o.status !== 'CANCELLED'),
    [objectives]
  );

  // Sync draft association if user changes dropdowns during an active session
  const handleObjectiveChange = (nextId: string) => {
    setSelectedObjectiveId(nextId);
    const matchedObjective = selectableObjectives.find((o) => o.id === nextId);
    const nextSkillId = matchedObjective?.skillId ?? (nextId ? '' : selectedSkillId);
    if (matchedObjective?.skillId) {
      setSelectedSkillId(matchedObjective.skillId);
    }
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            objectiveId: nextId || null,
            skillId: matchedObjective?.skillId ?? (nextSkillId || prev.skillId),
          }
        : prev
    );
  };

  const handleSkillChange = (nextSkillId: string) => {
    setSelectedSkillId(nextSkillId);
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            skillId: nextSkillId || null,
          }
        : prev
    );
  };

  const handleStart = () => {
    if (!user || draft || saving) return;
    setError(null);
    setSaveNotice(null);
    setConfirmDiscardOpen(false);
    const now = Date.now();
    const nextDraft = startTimerDraft({
      id: generateUuid(),
      userId: user.id,
      nowMs: now,
      objectiveId: selectedObjectiveId || null,
      skillId: selectedSkillId || null,
    });
    setNowMs(now);
    setDraft(nextDraft);
  };

  const handlePause = () => {
    if (!draft || draft.status !== 'running' || saving) return;
    const now = Date.now();
    setNowMs(now);
    setDraft(pauseTimerDraft(draft, now));
  };

  const handleResume = () => {
    if (!draft || draft.status !== 'paused' || saving) return;
    const now = Date.now();
    setNowMs(now);
    setConfirmDiscardOpen(false);
    setDraft(resumeTimerDraft(draft, now));
  };

  const handleEndSession = async () => {
    if (!draft || saving) return;
    const now = Date.now();
    setNowMs(now);
    setError(null);
    setSaveNotice(null);

    // Pause immediately while checking duration / saving so clock freezes accurately
    const frozen = draft.status === 'running' ? pauseTimerDraft(draft, now) : draft;
    const payload = buildCompletePayload(frozen, now);

    if (!payload) {
      setDraft(frozen);
      setConfirmDiscardOpen(true);
      return;
    }

    setDraft(frozen);
    setSaving(true);
    try {
      const result = await missionControlApi.recordFocusSession(payload);
      setDraft(null);
      setConfirmDiscardOpen(false);
      setSaveNotice(
        result.duplicate
          ? 'Session was already recorded.'
          : `Saved ${formatMinutesToHours(result.session.durationMinutes)} focus session.`
      );
      setSessions((prev) =>
        prev.some((s) => s.id === result.session.id)
          ? prev
          : [result.session, ...prev]
      );
      onSessionSaved();
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        onSessionExpired();
      } else {
        setError(
          err instanceof ApiClientError
            ? err.message
            : 'Could not save session. Your timer progress is preserved.'
        );
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDiscard = () => {
    setDraft(null);
    setConfirmDiscardOpen(false);
    setError(null);
    setSaveNotice(null);
  };

  const elapsedMs = getElapsedMs(draft, nowMs);
  const formattedClock = formatElapsedClock(elapsedMs);
  const activeObjective = draft?.objectiveId
    ? selectableObjectives.find((o) => o.id === draft.objectiveId)
    : undefined;
  const activeSkill = draft?.skillId
    ? skills.find((s) => s.id === draft.skillId)
    : undefined;

  if (authState === 'checking') {
    return (
      <div className="py-16 text-center text-[13.5px] text-[#70798C]">
        Checking session…
      </div>
    );
  }

  if (authState === 'unauthenticated' || !user) {
    return <AuthGate onAuthenticated={onAuthenticated} />;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-5 border-b border-[#232836]">
        <div>
          <h1 className="font-display text-[24px] sm:text-[26px] font-semibold tracking-[-0.02em] text-[#ECEFF4] leading-tight">
            Focus Studio
          </h1>
          <p className="mt-1 text-[13.5px] text-[#70798C]">
            Track study and deep-work sessions synced to your objectives and dashboard.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] font-mono tabular-nums text-[#70798C]">
          <span>
            Today{' '}
            <span className="text-[#ECEFF4]">
              {weeklyFocus && weeklyFocus.todayMinutes > 0
                ? formatMinutesToHours(weeklyFocus.todayMinutes)
                : '0m'}
            </span>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            7 days{' '}
            <span className="text-[#ECEFF4]">
              {weeklyFocus && weeklyFocus.totalMinutes > 0
                ? formatMinutesToHours(weeklyFocus.totalMinutes)
                : '0m'}
            </span>
          </span>
        </div>
      </div>

      {/* Inline error / confirmation notices */}
      {error ? (
        <div
          role="alert"
          className="px-4 py-2.5 rounded-md border border-[#DC6262]/40 bg-[#DC6262]/10 text-[13px] text-[#F08A8A] flex items-center justify-between gap-3"
        >
          <span>{error}</span>
          {draft ? (
            <Button variant="ghost" size="sm" onClick={() => void handleEndSession()} disabled={saving}>
              <RefreshCw className="w-3.5 h-3.5" />
              Retry save
            </Button>
          ) : (
            <Button variant="ghost" size="sm" onClick={() => void loadData()}>
              <RefreshCw className="w-3.5 h-3.5" />
              Retry
            </Button>
          )}
        </div>
      ) : null}

      {saveNotice ? (
        <div
          role="status"
          className="px-4 py-2.5 rounded-md border border-[#34B37E]/35 bg-[#34B37E]/10 text-[13px] text-[#6EE7B7]"
        >
          {saveNotice}
        </div>
      ) : null}

      {/* Minimalist Timer Panel */}
      <section
        aria-label="Focus timer"
        className="rounded-lg bg-[#12151C] border border-[#232836] p-6 sm:p-8"
      >
        <div className="max-w-xl mx-auto flex flex-col items-center text-center">
          <div className="flex items-center gap-2 text-[12px] font-medium">
            <span
              className={`w-2 h-2 rounded-full ${
                draft?.status === 'running'
                  ? 'bg-[#34B37E]'
                  : draft?.status === 'paused'
                  ? 'bg-[#D99B3D]'
                  : 'bg-[#566075]'
              }`}
              aria-hidden="true"
            />
            <span
              className={
                draft?.status === 'running'
                  ? 'text-[#34B37E]'
                  : draft?.status === 'paused'
                  ? 'text-[#D99B3D]'
                  : 'text-[#70798C]'
              }
            >
              {saving
                ? 'Saving session…'
                : draft?.status === 'running'
                ? 'Focusing'
                : draft?.status === 'paused'
                ? 'Paused'
                : 'Ready'}
            </span>
          </div>

          <div
            aria-live="off"
            aria-label="Elapsed focus time"
            className="mt-4 font-mono tabular-nums text-[56px] sm:text-[72px] font-semibold tracking-[-0.03em] leading-none text-[#ECEFF4]"
          >
            {formattedClock}
          </div>

          {draft && (activeObjective || activeSkill) ? (
            <p className="mt-3 text-[13px] text-[#A0A8B8] max-w-full truncate">
              {activeObjective ? activeObjective.title : 'General focus'}
              {activeSkill ? ` · ${activeSkill.name}` : ''}
            </p>
          ) : (
            <p className="mt-3 text-[13px] text-[#566075]">
              {draft ? 'General focus session' : 'Optional: link an objective or skill before starting'}
            </p>
          )}

          {/* Controls */}
          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            {!draft ? (
              <Button
                variant="primary"
                size="md"
                onClick={handleStart}
                disabled={saving}
                className="min-w-[152px]"
              >
                <Play className="w-4 h-4" />
                Start session
              </Button>
            ) : draft.status === 'running' ? (
              <>
                <Button
                  variant="secondary"
                  size="md"
                  onClick={handlePause}
                  disabled={saving}
                  className="min-w-[120px]"
                >
                  <Pause className="w-4 h-4" />
                  Pause
                </Button>
                <Button
                  variant="primary"
                  size="md"
                  onClick={() => void handleEndSession()}
                  disabled={saving}
                  className="min-w-[136px]"
                >
                  <Square className="w-3.5 h-3.5" />
                  End session
                </Button>
              </>
            ) : (
              <>
                <Button
                  variant="primary"
                  size="md"
                  onClick={handleResume}
                  disabled={saving}
                  className="min-w-[124px]"
                >
                  <Play className="w-4 h-4" />
                  Resume
                </Button>
                <Button
                  variant="secondary"
                  size="md"
                  onClick={() => void handleEndSession()}
                  disabled={saving}
                  className="min-w-[136px]"
                >
                  <Square className="w-3.5 h-3.5" />
                  {saving ? 'Saving…' : 'End session'}
                </Button>
              </>
            )}
          </div>

          {/* Inline discard confirmation for sessions under minimum save threshold */}
          {confirmDiscardOpen && draft ? (
            <div
              role="alert"
              className="mt-6 w-full rounded-md border border-[#D99B3D]/35 bg-[#D99B3D]/10 p-4 text-left space-y-3"
            >
              <p className="text-[13px] text-[#ECEFF4]">
                This session is under {FOCUS_MIN_SAVE_SECONDS} seconds ({formattedClock}). Interrupted sessions under {FOCUS_MIN_SAVE_SECONDS}s are not saved.
              </p>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <Button variant="ghost" size="sm" onClick={handleResume}>
                  Keep focusing
                </Button>
                <Button variant="danger" size="sm" onClick={handleDiscard}>
                  Discard session
                </Button>
              </div>
            </div>
          ) : null}

          {/* Association selectors */}
          <div className="mt-8 w-full pt-6 border-t border-[#232836] grid grid-cols-1 sm:grid-cols-2 gap-4 text-left">
            <label className="block space-y-1.5">
              <span className="text-[12px] font-medium text-[#A0A8B8]">Objective</span>
              <select
                aria-label="Associate objective"
                value={selectedObjectiveId}
                onChange={(e) => handleObjectiveChange(e.target.value)}
                disabled={saving}
                className="w-full h-10 px-3 rounded-md bg-[#0B0D11] border border-[#232836] text-[13px] text-[#ECEFF4] focus:outline-none focus:border-[#3B82F6] disabled:opacity-60"
              >
                <option value="">No objective (general focus)</option>
                {selectableObjectives.map((obj) => (
                  <option key={obj.id} value={obj.id}>
                    {obj.title}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-[12px] font-medium text-[#A0A8B8]">Skill (optional)</span>
              <select
                aria-label="Associate skill"
                value={selectedSkillId}
                onChange={(e) => handleSkillChange(e.target.value)}
                disabled={saving}
                className="w-full h-10 px-3 rounded-md bg-[#0B0D11] border border-[#232836] text-[13px] text-[#ECEFF4] focus:outline-none focus:border-[#3B82F6] disabled:opacity-60"
              >
                <option value="">No skill</option>
                {skills.map((skill) => (
                  <option key={skill.id} value={skill.id}>
                    {skill.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </section>

      {/* Focus History */}
      <section
        aria-label="Focus history"
        className="rounded-lg bg-[#12151C] border border-[#232836] p-5"
      >
        <SectionHeader
          title="Focus history"
          meta={
            sessions.length > 0
              ? `${sessions.length} recorded ${sessions.length === 1 ? 'session' : 'sessions'}`
              : 'Completed sessions saved to PostgreSQL'
          }
        />

        {loading && sessions.length === 0 ? (
          <div className="mt-4 space-y-2" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-14 rounded-md bg-[#0B0D11] border border-[#232836] animate-pulse"
              />
            ))}
          </div>
        ) : sessions.length === 0 ? (
          <EmptyState
            title="No focus sessions recorded yet"
            description="Start a session above and end it once you reach at least 30 seconds to build your focus history."
          />
        ) : (
          <ul className="mt-3 divide-y divide-[#232836]">
            {sessions.map((session) => (
              <li
                key={session.id}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-4"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="mt-0.5 w-7 h-7 rounded-md bg-[#1C212C] border border-[#232836] flex items-center justify-center shrink-0">
                    <Timer className="w-3.5 h-3.5 text-[#60A5FA]" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[13.5px] font-medium text-[#ECEFF4] truncate">
                      {session.objectiveTitle ?? 'General focus session'}
                    </p>
                    <p className="mt-0.5 text-[12px] text-[#70798C] truncate">
                      {session.skillName ? `${session.skillName} · ` : ''}
                      {formatSessionTimestamp(session.completedAt ?? session.startedAt)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 text-[13px] font-mono tabular-nums text-[#ECEFF4] sm:shrink-0 pl-10 sm:pl-0">
                  <Clock className="w-3.5 h-3.5 text-[#566075]" aria-hidden="true" />
                  <span>{formatMinutesToHours(session.durationMinutes)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
