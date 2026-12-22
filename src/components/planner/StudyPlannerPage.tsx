import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Coffee,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { AuthGate } from '../mission-control/AuthGate';
import { ApiClientError, missionControlApi } from '../mission-control/api';
import type { AuthUserDto, MissionControlTab } from '../mission-control/types';
import { Button, EmptyState, ProgressBar, SectionHeader } from '../ui/Primitives';
import { formatReadableDate } from '../../lib/metrics';
import type { ModuleId } from '../../types/domain';
import type {
  StudyPlanDto,
  StudyPlanItemDto,
  StudyPlannerCurrentResponseDto,
} from './types';

interface StudyPlannerPageProps {
  authState: 'checking' | 'unauthenticated' | 'authenticated';
  user: AuthUserDto | null;
  todayKey: string;
  dataVersion: number;
  onAuthenticated: (user: AuthUserDto) => void;
  onSessionExpired: () => void;
  onNavigateModule: (moduleId: ModuleId, focusTab?: MissionControlTab) => void;
}

const MINUTE_PRESETS = [60, 120, 180, 240] as const;

function formatMinutesLabel(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const hrs = Math.floor(minutes / 60);
  const rem = minutes % 60;
  return rem === 0 ? `${hrs}h` : `${hrs}h ${rem}m`;
}

export function StudyPlannerPage({
  authState,
  user,
  todayKey,
  dataVersion,
  onAuthenticated,
  onSessionExpired,
  onNavigateModule,
}: StudyPlannerPageProps) {
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [startTime, setStartTime] = useState('09:00');
  const [availableMinutes, setAvailableMinutes] = useState(120);
  const [includeBreaks, setIncludeBreaks] = useState(false);

  const [currentData, setCurrentData] = useState<StudyPlannerCurrentResponseDto | null>(null);
  const [savedPlans, setSavedPlans] = useState<StudyPlanDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [planNotice, setPlanNotice] = useState<string | null>(null);

  const [draftMinutesById, setDraftMinutesById] = useState<Record<string, string>>({});
  const reqIdRef = useRef(0);

  const syncDraftMinutes = useCallback((plan: StudyPlanDto | null) => {
    const next: Record<string, string> = {};
    if (plan) {
      for (const item of plan.items) {
        next[item.id] = String(item.allocatedMinutes);
      }
    }
    setDraftMinutesById(next);
  }, []);

  const loadPlannerData = useCallback(async () => {
    if (authState !== 'authenticated') return;
    const reqId = ++reqIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const [currentRes, listRes] = await Promise.all([
        missionControlApi.getCurrentStudyPlan(selectedDate),
        missionControlApi.listStudyPlans(),
      ]);
      if (reqId !== reqIdRef.current) return;
      setCurrentData(currentRes);
      setSavedPlans(listRes);
      if (currentRes.plan) {
        setStartTime(currentRes.plan.startTime);
        setAvailableMinutes(currentRes.plan.availableMinutes);
        setIncludeBreaks(currentRes.plan.includeBreaks);
      }
      syncDraftMinutes(currentRes.plan);
    } catch (err) {
      if (reqId !== reqIdRef.current) return;
      if (err instanceof ApiClientError && err.status === 401) {
        onSessionExpired();
      } else {
        setError(
          err instanceof ApiClientError
            ? err.message
            : 'Unable to load study planner data.'
        );
      }
    } finally {
      if (reqId === reqIdRef.current) {
        setLoading(false);
      }
    }
  }, [authState, selectedDate, onSessionExpired, syncDraftMinutes]);

  useEffect(() => {
    void loadPlannerData();
  }, [loadPlannerData, dataVersion]);

  const refreshSavedPlans = useCallback(async () => {
    try {
      const listRes = await missionControlApi.listStudyPlans();
      setSavedPlans(listRes);
    } catch {
      // Keep existing list on background refresh failure
    }
  }, []);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    setError(null);
    setPlanNotice(null);
    try {
      const generated = await missionControlApi.generateStudyPlan({
        planDate: selectedDate,
        startTime,
        availableMinutes: Number(availableMinutes),
        includeBreaks,
      });
      setCurrentData((prev) =>
        prev
          ? { ...prev, planDate: selectedDate, plan: generated }
          : {
              planDate: selectedDate,
              plan: generated,
              context: {
                pendingObjectives: 0,
                activeMissions: 0,
                activeGoals: 0,
                trackedSkills: 0,
                recentFocusMinutes7d: 0,
                recentFocusSessions7d: 0,
                unlockedAchievements: 0,
                skillsNeedingAttention: [],
                topCandidates: [],
              },
            }
      );
      syncDraftMinutes(generated);
      setPlanNotice('Draft schedule generated. Review allocations and click Accept plan when ready.');
      await refreshSavedPlans();
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        onSessionExpired();
      } else {
        setError(
          err instanceof ApiClientError
            ? err.message
            : 'Unable to generate a study plan right now.'
        );
      }
    } finally {
      setGenerating(false);
    }
  };

  const applyPlanUpdate = async (
    plan: StudyPlanDto,
    nextItems: StudyPlanItemDto[],
    accept?: boolean,
    noticeText?: string
  ) => {
    setSaving(true);
    setError(null);
    setPlanNotice(null);
    try {
      const updated = await missionControlApi.updateStudyPlan(plan.id, {
        items: nextItems.map((item) => ({
          id: item.id,
          allocatedMinutes: item.allocatedMinutes,
          completed: item.completed,
        })),
        status: accept ? 'ACCEPTED' : undefined,
      });
      setCurrentData((prev) => (prev ? { ...prev, plan: updated } : prev));
      setSavedPlans((prev) =>
        prev.some((entry) => entry.id === updated.id)
          ? prev.map((entry) => (entry.id === updated.id ? updated : entry))
          : [updated, ...prev]
      );
      syncDraftMinutes(updated);
      if (noticeText) setPlanNotice(noticeText);
      await refreshSavedPlans();
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        onSessionExpired();
      } else {
        setError(
          err instanceof ApiClientError ? err.message : 'Unable to update the study plan.'
        );
      }
    } finally {
      setSaving(false);
    }
  };

  const handleAcceptPlan = async () => {
    if (!currentData?.plan) return;
    await applyPlanUpdate(
      currentData.plan,
      currentData.plan.items,
      true,
      'Plan accepted and saved. Mission Control objectives remain unchanged until you complete them.'
    );
  };

  const handleToggleItemCompleted = async (itemId: string) => {
    const plan = currentData?.plan;
    if (!plan) return;
    const nextItems = plan.items.map((item) =>
      item.id === itemId ? { ...item, completed: !item.completed } : item
    );
    await applyPlanUpdate(plan, nextItems);
  };

  const handleUpdateItemMinutes = async (itemId: string) => {
    const plan = currentData?.plan;
    if (!plan) return;
    const raw = draftMinutesById[itemId];
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      setError('Duration must be a positive whole number of minutes.');
      return;
    }
    const nextItems = plan.items.map((item) =>
      item.id === itemId ? { ...item, allocatedMinutes: parsed } : item
    );
    await applyPlanUpdate(plan, nextItems, false, 'Block duration updated.');
  };

  const handleRemoveItem = async (itemId: string) => {
    const plan = currentData?.plan;
    if (!plan) return;
    const nextItems = plan.items.filter((item) => item.id !== itemId);
    await applyPlanUpdate(plan, nextItems, false, 'Block removed from this plan.');
  };

  const handleDeletePlan = async () => {
    const plan = currentData?.plan;
    if (!plan) return;
    setSaving(true);
    setError(null);
    setPlanNotice(null);
    try {
      await missionControlApi.deleteStudyPlan(plan.id);
      setCurrentData((prev) => (prev ? { ...prev, plan: null } : prev));
      setSavedPlans((prev) => prev.filter((entry) => entry.id !== plan.id));
      setDraftMinutesById({});
      setPlanNotice('Study plan deleted.');
      await refreshSavedPlans();
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        onSessionExpired();
      } else {
        setError(
          err instanceof ApiClientError ? err.message : 'Unable to delete study plan.'
        );
      }
    } finally {
      setSaving(false);
    }
  };

  if (authState === 'checking') {
    return (
      <div className="py-16 text-center text-[13.5px] text-[#70798C]">
        Loading study planner…
      </div>
    );
  }

  if (authState === 'unauthenticated' || !user) {
    return <AuthGate onAuthenticated={onAuthenticated} />;
  }

  const plan = currentData?.plan ?? null;
  const ctx = currentData?.context ?? null;
  const utilizationPercent =
    plan && plan.availableMinutes > 0
      ? Math.min(100, Math.round((plan.totalPlannedMinutes / plan.availableMinutes) * 100))
      : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-[24px] sm:text-[26px] font-display font-semibold tracking-[-0.02em] text-[#ECEFF4] leading-tight">
            AI Study Planner
          </h1>
          <p className="mt-1 text-[13.5px] text-[#70798C]">
            Generate realistic daily study blocks from your actual Mission Control objectives and skill needs.
          </p>
        </div>
        {ctx ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] font-mono tabular-nums text-[#70798C]">
            <span className="whitespace-nowrap text-[#ECEFF4]">
              {ctx.pendingObjectives} pending objective{ctx.pendingObjectives === 1 ? '' : 's'}
            </span>
            <span className="hidden sm:inline" aria-hidden="true">·</span>
            <span className="whitespace-nowrap">
              {formatMinutesLabel(ctx.recentFocusMinutes7d)} focus (7d)
            </span>
          </div>
        ) : null}
      </div>

      {/* Planning Inputs */}
      <section
        aria-label="Daily planning inputs"
        className="rounded-lg bg-[#12151C] border border-[#232836] p-5"
      >
        <form onSubmit={(e) => void handleGenerate(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <label className="block space-y-1.5">
              <span className="text-[12px] text-[#A0A8B8]">Planning date</span>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => {
                  setSelectedDate(e.target.value);
                  setError(null);
                  setPlanNotice(null);
                }}
                required
                className="w-full h-9 px-3 rounded-md bg-[#0B0D11] border border-[#232836] text-[13px] font-mono tabular-nums text-[#ECEFF4] focus:outline-none focus:border-[#3B82F6]"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-[12px] text-[#A0A8B8]">Preferred start time</span>
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                required
                className="w-full h-9 px-3 rounded-md bg-[#0B0D11] border border-[#232836] text-[13px] font-mono tabular-nums text-[#ECEFF4] focus:outline-none focus:border-[#3B82F6]"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-[12px] text-[#A0A8B8]">Available study time (minutes)</span>
              <input
                type="number"
                min={15}
                max={720}
                step={5}
                value={availableMinutes}
                onChange={(e) => setAvailableMinutes(Number(e.target.value))}
                required
                className="w-full h-9 px-3 rounded-md bg-[#0B0D11] border border-[#232836] text-[13px] font-mono tabular-nums text-[#ECEFF4] focus:outline-none focus:border-[#3B82F6]"
              />
            </label>

            <div className="flex flex-col justify-end gap-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                {MINUTE_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setAvailableMinutes(preset)}
                    className={`px-2 py-1 rounded text-[11.5px] font-mono tabular-nums border transition-colors cursor-pointer ${
                      availableMinutes === preset
                        ? 'bg-[#1E2430] border-[#3B82F6] text-[#ECEFF4]'
                        : 'bg-[#0B0D11] border-[#232836] text-[#70798C] hover:text-[#ECEFF4]'
                    }`}
                  >
                    {formatMinutesLabel(preset)}
                  </button>
                ))}
              </div>
              <label className="flex items-center gap-2 text-[12.5px] text-[#A0A8B8] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeBreaks}
                  onChange={(e) => setIncludeBreaks(e.target.checked)}
                  className="rounded border-[#232836] bg-[#0B0D11] accent-[#3B82F6]"
                />
                Include short breaks
              </label>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[#232836]">
            <p className="text-[12px] text-[#70798C]">
              Prioritizes real deadlines, objective priority, mission importance, and skills needing attention.
            </p>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={generating || saving || (ctx !== null && ctx.pendingObjectives === 0)}
              className="self-start sm:self-auto"
            >
              <Sparkles className="w-4 h-4" />
              {generating
                ? 'Generating plan…'
                : plan
                  ? 'Regenerate draft'
                  : 'Generate daily plan'}
            </Button>
          </div>
        </form>
      </section>

      {error ? (
        <div
          role="alert"
          className="px-4 py-3 rounded-lg border border-[#DC6262]/40 bg-[#DC6262]/10 text-[13px] text-[#F08A8A] flex items-center justify-between gap-3"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadPlannerData()}
            className="text-[12px] text-[#ECEFF4] hover:underline whitespace-nowrap cursor-pointer inline-flex items-center gap-1"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>
      ) : null}

      {planNotice ? (
        <div
          role="status"
          className="px-4 py-3 rounded-lg border border-[#34B37E]/35 bg-[#34B37E]/10 text-[13px] text-[#7EE0B5]"
        >
          {planNotice}
        </div>
      ) : null}

      {loading && !currentData ? (
        <div className="space-y-4" aria-busy="true" aria-label="Loading study planner">
          <div className="h-24 rounded-lg bg-[#12151C] border border-[#232836] animate-pulse" />
          <div className="h-56 rounded-lg bg-[#12151C] border border-[#232836] animate-pulse" />
        </div>
      ) : null}

      {/* Live Context Strip */}
      {ctx ? (
        <section
          aria-label="Planning context"
          className="rounded-lg bg-[#12151C] border border-[#232836] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#232836]"
        >
          <div className="p-4 space-y-1">
            <p className="text-[12px] text-[#70798C]">Pending objectives</p>
            <p className="text-[22px] font-mono tabular-nums font-semibold text-[#ECEFF4] leading-none">
              {ctx.pendingObjectives}
            </p>
            <p className="text-[11.5px] text-[#566075]">Available for scheduling</p>
          </div>
          <div className="p-4 space-y-1">
            <p className="text-[12px] text-[#70798C]">Active missions</p>
            <p className="text-[22px] font-mono tabular-nums font-semibold text-[#ECEFF4] leading-none">
              {ctx.activeMissions}
            </p>
            <p className="text-[11.5px] text-[#566075]">{ctx.activeGoals} active goals</p>
          </div>
          <div className="p-4 space-y-1">
            <p className="text-[12px] text-[#70798C]">Recent focus (7d)</p>
            <p className="text-[22px] font-mono tabular-nums font-semibold text-[#ECEFF4] leading-none">
              {formatMinutesLabel(ctx.recentFocusMinutes7d)}
            </p>
            <p className="text-[11.5px] text-[#566075]">
              {ctx.recentFocusSessions7d} session{ctx.recentFocusSessions7d === 1 ? '' : 's'}
            </p>
          </div>
          <div className="p-4 space-y-1">
            <p className="text-[12px] text-[#70798C]">Skills needing attention</p>
            <p className="text-[22px] font-mono tabular-nums font-semibold text-[#ECEFF4] leading-none">
              {ctx.skillsNeedingAttention.length}
            </p>
            <p className="text-[11.5px] text-[#566075]">
              {ctx.skillsNeedingAttention[0]
                ? `Top: ${ctx.skillsNeedingAttention[0].skillName}`
                : 'No pending skill objectives'}
            </p>
          </div>
        </section>
      ) : null}

      {/* Skills Needing Attention */}
      {ctx && ctx.skillsNeedingAttention.length > 0 ? (
        <section
          aria-label="Skills needing attention"
          className="rounded-lg bg-[#12151C] border border-[#232836] p-5"
        >
          <SectionHeader
            title="Skills needing attention"
            meta="Derived from real Skill Engine completion progress"
          />
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 mt-2">
            {ctx.skillsNeedingAttention.map((skill) => (
              <div
                key={skill.skillId}
                className="rounded-md bg-[#0B0D11] border border-[#232836] p-3.5 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[13.5px] font-medium text-[#ECEFF4] truncate">
                      {skill.skillName}
                    </p>
                    <p className="text-[11.5px] text-[#70798C]">{skill.category}</p>
                  </div>
                  <span className="text-[12px] font-mono tabular-nums text-[#A0A8B8] shrink-0">
                    {skill.progressPercent !== null ? `${skill.progressPercent}%` : '—'}
                  </span>
                </div>
                <ProgressBar
                  value={skill.progressPercent ?? 0}
                  tone={(skill.progressPercent ?? 0) < 40 ? 'accent' : 'muted'}
                  label={`${skill.skillName} completion`}
                />
                <p className="text-[11.5px] text-[#566075]">{skill.reason}</p>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* Active Plan or Empty State */}
      {plan ? (
        <section
          aria-label="Daily study plan"
          className="rounded-lg bg-[#12151C] border border-[#232836] p-5 space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-[16px] font-medium text-[#ECEFF4]">
                  {formatReadableDate(plan.planDate)}
                </h2>
                <span
                  className={`text-[12px] font-medium ${
                    plan.status === 'ACCEPTED' ? 'text-[#34B37E]' : 'text-[#60A5FA]'
                  }`}
                >
                  {plan.status === 'ACCEPTED' ? 'Accepted' : 'Draft — awaiting approval'}
                </span>
              </div>
              <p className="text-[13px] text-[#A0A8B8] leading-relaxed">{plan.summary}</p>
              <p className="text-[11.5px] text-[#566075]">
                Checking off a block updates this saved plan only — it does not auto-complete Mission Control objectives.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              {plan.status === 'DRAFT' ? (
                <Button
                  variant="primary"
                  size="sm"
                  disabled={saving}
                  onClick={() => void handleAcceptPlan()}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Accept plan
                </Button>
              ) : null}
              <Button
                variant="secondary"
                size="sm"
                disabled={saving}
                onClick={() => void handleDeletePlan()}
              >
                <Trash2 className="w-4 h-4" />
                {plan.status === 'DRAFT' ? 'Discard draft' : 'Delete plan'}
              </Button>
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-[#232836]">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] font-mono tabular-nums">
              <span className="text-[#A0A8B8]">
                {plan.totalPlannedMinutes}m planned / {plan.availableMinutes}m available
                {plan.breakMinutes > 0 ? ` (${plan.studyMinutes}m study · ${plan.breakMinutes}m breaks)` : ''}
              </span>
              <span className="text-[#70798C]">
                {plan.completedCount}/{plan.studyCount} blocks done
              </span>
            </div>
            <ProgressBar
              value={utilizationPercent}
              tone={plan.status === 'ACCEPTED' ? 'success' : 'accent'}
              label="Time allocation"
            />
          </div>

          <ul className="divide-y divide-[#232836]">
            {plan.items.map((item) => {
              const draftVal = draftMinutesById[item.id] ?? String(item.allocatedMinutes);
              const dirty = draftVal !== String(item.allocatedMinutes);
              const isBreak = item.type === 'break';

              return (
                <li
                  key={item.id}
                  className="py-4 flex flex-col md:flex-row md:items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    {!isBreak ? (
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={item.completed}
                        aria-label={`Mark ${item.title} ${item.completed ? 'incomplete' : 'completed'} on plan`}
                        disabled={saving}
                        onClick={() => void handleToggleItemCompleted(item.id)}
                        className={`mt-0.5 w-5 h-5 rounded border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                          item.completed
                            ? 'bg-[#34B37E] border-[#34B37E] text-[#0B0D11]'
                            : 'bg-[#0B0D11] border-[#3A4154] hover:border-[#60A5FA]'
                        }`}
                      >
                        {item.completed ? <Check className="w-3.5 h-3.5" /> : null}
                      </button>
                    ) : (
                      <Coffee className="w-4 h-4 text-[#70798C] mt-1 shrink-0" />
                    )}

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                        <span className="text-[12px] font-mono tabular-nums text-[#60A5FA] inline-flex items-center gap-1 whitespace-nowrap">
                          <Clock className="w-3.5 h-3.5" />
                          {item.startTime}–{item.endTime}
                        </span>
                        <span
                          className={`text-[14px] font-medium ${
                            item.completed ? 'text-[#70798C] line-through' : 'text-[#ECEFF4]'
                          }`}
                        >
                          {item.title}
                        </span>
                      </div>
                      {!isBreak ? (
                        <p className="text-[12px] text-[#70798C]">
                          {[
                            item.priority ? `${item.priority} priority` : null,
                            item.missionTitle,
                            item.skillName,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      ) : null}
                      <p className="text-[12.5px] text-[#A0A8B8]">{item.reason}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 pl-8 md:pl-0">
                    <label className="sr-only" htmlFor={`mins-${item.id}`}>
                      Minutes for {item.title}
                    </label>
                    <input
                      id={`mins-${item.id}`}
                      type="number"
                      min={5}
                      max={isBreak ? 60 : 240}
                      step={5}
                      value={draftVal}
                      onChange={(e) =>
                        setDraftMinutesById((prev) => ({
                          ...prev,
                          [item.id]: e.target.value,
                        }))
                      }
                      className="w-16 h-8 px-2 rounded bg-[#0B0D11] border border-[#232836] text-[12.5px] font-mono tabular-nums text-[#ECEFF4] text-right focus:outline-none focus:border-[#3B82F6]"
                    />
                    <span className="text-[12px] text-[#566075]">min</span>
                    {dirty ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={saving}
                        onClick={() => void handleUpdateItemMinutes(item.id)}
                      >
                        Save
                      </Button>
                    ) : null}
                    <button
                      type="button"
                      disabled={saving}
                      aria-label={`Remove ${item.title} from plan`}
                      onClick={() => void handleRemoveItem(item.id)}
                      className="p-1.5 rounded text-[#70798C] hover:text-[#F08A8A] hover:bg-[#DC6262]/10 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ) : ctx && ctx.pendingObjectives === 0 ? (
        <div className="rounded-lg bg-[#12151C] border border-[#232836] p-8">
          <EmptyState
            title="No pending objectives to schedule"
            description="Create at least one pending objective in Mission Control so the AI Study Planner can build a grounded daily schedule."
            action={
              <Button
                variant="primary"
                size="sm"
                onClick={() => onNavigateModule('mission-control', 'objectives')}
              >
                Open Mission Control
              </Button>
            }
          />
        </div>
      ) : !loading ? (
        <div className="rounded-lg bg-[#12151C] border border-[#232836] p-8">
          <EmptyState
            title={`No plan saved for ${formatReadableDate(selectedDate)}`}
            description="Set your start time and available study minutes above, then generate a draft schedule from your pending objectives."
          />
        </div>
      ) : null}

      {/* Saved Plans History */}
      {savedPlans.length > 0 ? (
        <section
          aria-label="Saved study plans"
          className="rounded-lg bg-[#12151C] border border-[#232836] p-5"
        >
          <SectionHeader
            title="Saved plans"
            meta="Select a date to review or update its schedule"
          />
          <ul className="divide-y divide-[#232836] mt-1">
            {savedPlans.map((entry) => {
              const active = entry.planDate === selectedDate;
              return (
                <li key={entry.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDate(entry.planDate);
                      setPlanNotice(null);
                    }}
                    className={`w-full py-3 px-3 rounded-md flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                      active ? 'bg-[#1E2430]/70' : 'hover:bg-[#1A1F2A]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Calendar className="w-4 h-4 text-[#70798C] shrink-0" />
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-medium text-[#ECEFF4]">
                          {formatReadableDate(entry.planDate)}
                        </p>
                        <p className="text-[12px] text-[#70798C]">
                          {entry.status === 'ACCEPTED' ? 'Accepted' : 'Draft'} ·{' '}
                          {entry.completedCount}/{entry.studyCount} blocks done
                        </p>
                      </div>
                    </div>
                    <span className="text-[12px] font-mono tabular-nums text-[#A0A8B8] shrink-0">
                      {entry.totalPlannedMinutes}m / {entry.availableMinutes}m
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
