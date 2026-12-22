import {
  computeConsistencyStreak,
  computeSkillsProgress,
  getWeekdayShort,
  shiftDateKey,
  toLocalDateKey,
  type DashboardFocusSessionInput,
  type DashboardGoalInput,
  type DashboardMissionInput,
  type DashboardObjectiveInput,
  type DashboardSkillInput,
} from './dashboard.ts';

export type PerformanceRangeDays = 7 | 14 | 30;

export interface PerformanceDailyPoint {
  date: string;
  label: string;
  planned: number;
  completed: number;
  focusMinutes: number;
  isToday: boolean;
}

export interface PerformanceWeeklyPoint {
  weekStart: string;
  weekEnd: string;
  label: string;
  planned: number;
  completed: number;
  focusMinutes: number;
  isCurrentWeek: boolean;
}

export interface PerformanceSkillItem {
  id: string;
  name: string;
  category: string;
  totalObjectives: number;
  completedObjectives: number;
  pendingObjectives: number;
  progressPercent: number | null;
  hasData: boolean;
}

export interface PerformanceActivityEntry {
  id: string;
  entityId: string;
  type: 'objective_completed' | 'mission_updated' | 'skill_updated' | 'focus_completed';
  title: string;
  detail: string;
  occurredAt: string;
}

export interface PerformanceFocusHistoryItem {
  id: string;
  durationMinutes: number;
  objectiveId: string | null;
  objectiveTitle: string | null;
  skillId: string | null;
  skillName: string | null;
  startedAt: string;
  completedAt: string;
}

function formatShortMonthDay(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

export function computePerformanceAnalytics(input: {
  goals: readonly DashboardGoalInput[];
  missions: readonly DashboardMissionInput[];
  skills: readonly DashboardSkillInput[];
  objectives: readonly DashboardObjectiveInput[];
  focusSessions: readonly DashboardFocusSessionInput[];
  todayKey: string;
  tzOffsetMinutes: number;
  days: PerformanceRangeDays;
}) {
  const { goals, missions, skills, objectives, focusSessions, todayKey, tzOffsetMinutes, days } =
    input;

  const goalById = new Map(goals.map((g) => [g.id, g]));
  const missionById = new Map(missions.map((m) => [m.id, m]));
  const skillById = new Map(skills.map((s) => [s.id, s]));

  // A. Progress Overview (CANCELLED excluded from active denominators)
  const activeObjectives = objectives.filter((o) => o.status !== 'CANCELLED');
  const completedObjectives = activeObjectives.filter((o) => o.status === 'COMPLETED').length;
  const pendingObjectives = activeObjectives.length - completedObjectives;
  const cancelledObjectives = objectives.length - activeObjectives.length;
  const overallCompletionPercent =
    activeObjectives.length > 0
      ? Math.round((completedObjectives / activeObjectives.length) * 100)
      : null;

  const nonCancelledMissions = missions.filter((m) => m.status !== 'CANCELLED');
  const completedMissions = nonCancelledMissions.filter((m) => m.status === 'COMPLETED').length;
  const activeMissions = nonCancelledMissions.length - completedMissions;

  // B. Productivity Trends (timezone-aware, zero fabricated history)
  const plannedByDate = new Map<string, number>();
  const completedByDate = new Map<string, number>();
  const focusByDate = new Map<string, number>();

  for (const obj of objectives) {
    if (obj.status === 'CANCELLED') continue;
    if (obj.dueDate) {
      plannedByDate.set(obj.dueDate, (plannedByDate.get(obj.dueDate) ?? 0) + 1);
    }
    if (obj.status === 'COMPLETED' && obj.completedAt) {
      const doneKey = toLocalDateKey(obj.completedAt, tzOffsetMinutes);
      completedByDate.set(doneKey, (completedByDate.get(doneKey) ?? 0) + 1);
    }
  }

  for (const session of focusSessions) {
    if (!session.completedAt || session.durationMinutes <= 0) continue;
    const key = toLocalDateKey(session.completedAt, tzOffsetMinutes);
    focusByDate.set(key, (focusByDate.get(key) ?? 0) + session.durationMinutes);
  }

  const daily: PerformanceDailyPoint[] = [];
  let completedInRange = 0;
  let plannedInRange = 0;
  let focusMinutesInRange = 0;
  let activeDaysInRange = 0;

  for (let offset = -(days - 1); offset <= 0; offset++) {
    const dateKey = shiftDateKey(todayKey, offset);
    const planned = plannedByDate.get(dateKey) ?? 0;
    const completed = completedByDate.get(dateKey) ?? 0;
    const focusMinutes = focusByDate.get(dateKey) ?? 0;

    plannedInRange += planned;
    completedInRange += completed;
    focusMinutesInRange += focusMinutes;
    if (completed > 0 || focusMinutes > 0) activeDaysInRange++;

    daily.push({
      date: dateKey,
      label: days === 7 ? getWeekdayShort(dateKey) : formatShortMonthDay(dateKey),
      planned,
      completed,
      focusMinutes,
      isToday: dateKey === todayKey,
    });
  }

  // Rolling 4-week buckets ending on todayKey
  const weekly: PerformanceWeeklyPoint[] = [];
  for (let weekIdx = 3; weekIdx >= 0; weekIdx--) {
    const endOffset = -(weekIdx * 7);
    const startOffset = endOffset - 6;
    const weekStart = shiftDateKey(todayKey, startOffset);
    const weekEnd = shiftDateKey(todayKey, endOffset);

    let planned = 0;
    let completed = 0;
    let focusMinutes = 0;
    for (let d = startOffset; d <= endOffset; d++) {
      const k = shiftDateKey(todayKey, d);
      planned += plannedByDate.get(k) ?? 0;
      completed += completedByDate.get(k) ?? 0;
      focusMinutes += focusByDate.get(k) ?? 0;
    }

    weekly.push({
      weekStart,
      weekEnd,
      label: formatShortMonthDay(weekStart),
      planned,
      completed,
      focusMinutes,
      isCurrentWeek: weekIdx === 0,
    });
  }

  const consistency = computeConsistencyStreak(objectives, focusSessions, todayKey, tzOffsetMinutes);

  // C. Skill Analytics (strictly reuses computeSkillsProgress -> computeSkillCompletion)
  const skillsProgress = computeSkillsProgress(skills, objectives);
  const skillItems: PerformanceSkillItem[] = skillsProgress.items.map((item) => ({
    id: item.id,
    name: item.name,
    category: item.category,
    totalObjectives: item.totalObjectives,
    completedObjectives: item.completedObjectives,
    pendingObjectives: Math.max(0, item.totalObjectives - item.completedObjectives),
    progressPercent: item.progressPercent,
    hasData: item.hasData,
  }));

  const trackedItems = skillItems.filter((s) => s.hasData && s.progressPercent !== null);
  const strongest = [...trackedItems]
    .filter((s) => (s.progressPercent ?? 0) > 0)
    .sort((a, b) => (b.progressPercent ?? 0) - (a.progressPercent ?? 0) || b.completedObjectives - a.completedObjectives || a.name.localeCompare(b.name))
    .slice(0, 3);
  const needsAttention = [...trackedItems]
    .filter((s) => (s.progressPercent ?? 0) < 100)
    .sort((a, b) => (a.progressPercent ?? 0) - (b.progressPercent ?? 0) || b.pendingObjectives - a.pendingObjectives || a.name.localeCompare(b.name))
    .slice(0, 3);

  // D. Activity History (strictly real database timestamps)
  const completedObjectivesActivity: PerformanceActivityEntry[] = objectives
    .filter((o) => o.status === 'COMPLETED' && o.completedAt)
    .sort((a, b) => (b.completedAt!.getTime() - a.completedAt!.getTime()))
    .slice(0, 8)
    .map((o) => {
      const skillName = o.skillId ? skillById.get(o.skillId)?.name : undefined;
      const missionTitle = o.missionId ? missionById.get(o.missionId)?.title : undefined;
      const parts = [skillName, missionTitle].filter(Boolean);
      return {
        id: `obj:${o.id}`,
        entityId: o.id,
        type: 'objective_completed',
        title: o.title,
        detail: parts.length > 0 ? parts.join(' · ') : 'Completed objective',
        occurredAt: o.completedAt!.toISOString(),
      };
    });

  const updatedMissionsActivity: PerformanceActivityEntry[] = [...missions]
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
    .slice(0, 8)
    .map((m) => {
      const goalTitle = m.goalId ? goalById.get(m.goalId)?.title : undefined;
      const statusLabel = m.status.replace('_', ' ').toLowerCase();
      return {
        id: `mission:${m.id}`,
        entityId: m.id,
        type: 'mission_updated',
        title: m.title,
        detail: goalTitle ? `${statusLabel} · ${goalTitle}` : statusLabel,
        occurredAt: m.updatedAt.toISOString(),
      };
    });

  const skillActivity: PerformanceActivityEntry[] = [...skills]
    .filter((s) => Boolean(s.updatedAt))
    .sort((a, b) => (b.updatedAt!.getTime() - a.updatedAt!.getTime()))
    .slice(0, 8)
    .map((s) => ({
      id: `skill:${s.id}`,
      entityId: s.id,
      type: 'skill_updated',
      title: s.name,
      detail: s.category,
      occurredAt: s.updatedAt!.toISOString(),
    }));

  const objectiveById = new Map(objectives.map((o) => [o.id, o]));

  const focusHistory: PerformanceFocusHistoryItem[] = [...focusSessions]
    .filter((f) => Boolean(f.completedAt) && f.durationMinutes > 0)
    .sort((a, b) => b.completedAt!.getTime() - a.completedAt!.getTime())
    .slice(0, 12)
    .map((f) => {
      const obj = f.objectiveId ? objectiveById.get(f.objectiveId) : undefined;
      const resolvedSkillId = f.skillId ?? obj?.skillId ?? null;
      const skillName = resolvedSkillId ? skillById.get(resolvedSkillId)?.name ?? null : null;
      return {
        id: f.id,
        durationMinutes: f.durationMinutes,
        objectiveId: f.objectiveId,
        objectiveTitle: obj?.title ?? null,
        skillId: resolvedSkillId,
        skillName,
        startedAt: f.startedAt.toISOString(),
        completedAt: f.completedAt!.toISOString(),
      };
    });

  const focusActivity: PerformanceActivityEntry[] = focusHistory.slice(0, 8).map((f) => {
    const parts = [`${f.durationMinutes}m`, f.skillName].filter(Boolean);
    return {
      id: `focus:${f.id}`,
      entityId: f.objectiveId ?? f.skillId ?? f.id,
      type: 'focus_completed',
      title: f.objectiveTitle ?? 'General focus session',
      detail: parts.join(' · '),
      occurredAt: f.completedAt,
    };
  });

  const timeline: PerformanceActivityEntry[] = [
    ...completedObjectivesActivity,
    ...updatedMissionsActivity,
    ...skillActivity,
    ...focusActivity,
  ]
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
    .slice(0, 12);

  return {
    overview: {
      totalObjectives: activeObjectives.length,
      completedObjectives,
      pendingObjectives,
      cancelledObjectives,
      overallCompletionPercent,
      totalMissions: nonCancelledMissions.length,
      activeMissions,
      completedMissions,
    },
    consistency,
    trends: {
      days,
      daily,
      weekly,
      totals: {
        completedInRange,
        plannedInRange,
        focusMinutesInRange,
        activeDaysInRange,
        hasActivity: completedInRange > 0 || plannedInRange > 0 || focusMinutesInRange > 0,
      },
    },
    skills: {
      totalSkills: skills.length,
      trackedSkills: skillsProgress.trackedCount,
      averageProgressPercent: skillsProgress.averageProgressPercent,
      items: skillItems,
      strongest,
      needsAttention,
    },
    activity: {
      timeline,
      completedObjectives: completedObjectivesActivity,
      updatedMissions: updatedMissionsActivity,
      skills: skillActivity,
      focusSessions: focusActivity,
    },
    focusHistory,
    meta: {
      todayKey,
      tzOffsetMinutes,
      days,
      source: 'postgresql' as const,
    },
  };
}
