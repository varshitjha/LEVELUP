import {
  PRIORITY_RANK,
  computeMissionCompletion,
  computeSkillCompletion,
  isDateOverdue,
  type Priority,
  type WorkStatus,
} from './progress.ts';
import {
  ACHIEVEMENT_BY_KEY,
  buildAchievementList,
  buildAchievementOverviewSummary,
  computeAchievementMetrics,
  type AchievementCategory,
} from './achievements.ts';

export interface DashboardObjectiveInput {
  id: string;
  missionId: string | null;
  skillId: string | null;
  title: string;
  description: string;
  status: WorkStatus;
  priority: Priority;
  estimatedMinutes: number;
  actualMinutes: number;
  dueDate: string | null;
  notes: string;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface DashboardMissionInput {
  id: string;
  goalId: string | null;
  title: string;
  description: string;
  status: WorkStatus;
  priority: Priority;
  startDate: string | null;
  dueDate: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface DashboardGoalInput {
  id: string;
  title: string;
  status: WorkStatus;
  targetDate: string | null;
  createdAt: Date;
}

export interface DashboardSkillInput {
  id: string;
  name: string;
  category: string;
  description: string;
  updatedAt?: Date;
}

export interface DashboardFocusSessionInput {
  id: string;
  objectiveId: string | null;
  skillId?: string | null;
  durationMinutes: number;
  startedAt: Date;
  completedAt: Date | null;
}

export interface DashboardAchievementRow {
  id: string;
  achievementType: string;
  unlockedAt: Date;
}

export interface DashboardPointTxRow {
  id: string;
  amount: number;
  transactionType: string;
  sourceId: string | null;
  description: string;
  createdAt: Date;
}

/**
 * Converts a UTC Date to a YYYY-MM-DD key in the user's local timezone.
 * `tzOffsetMinutes` follows Date.prototype.getTimezoneOffset() convention
 * (minutes to ADD to local time to get UTC, e.g., UTC+5:30 => -330, UTC-8 => 480).
 */
export function toLocalDateKey(date: Date, tzOffsetMinutes = 0): string {
  const shiftedMs = date.getTime() - tzOffsetMinutes * 60_000;
  const shifted = new Date(shiftedMs);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, (m! - 1), d!));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  const ry = dt.getUTCFullYear();
  const rm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const rd = String(dt.getUTCDate()).padStart(2, '0');
  return `${ry}-${rm}-${rd}`;
}

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function getWeekdayShort(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  return WEEKDAY_SHORT[dt.getUTCDay()] ?? '';
}

export interface DailyProgressMetrics {
  date: string;
  total: number;
  completed: number;
  pending: number;
  percentage: number;
  estimatedMinutesRemaining: number;
}

export function computeDailyProgress(
  objectives: readonly DashboardObjectiveInput[],
  todayKey: string
): DailyProgressMetrics {
  const scheduled = objectives.filter(
    (o) => o.dueDate === todayKey && o.status !== 'CANCELLED'
  );
  const completed = scheduled.filter((o) => o.status === 'COMPLETED').length;
  const pendingItems = scheduled.filter((o) => o.status !== 'COMPLETED');
  const estimatedMinutesRemaining = pendingItems.reduce(
    (sum, o) => sum + Math.max(0, o.estimatedMinutes),
    0
  );
  const percentage =
    scheduled.length > 0 ? Math.round((completed / scheduled.length) * 100) : 0;

  return {
    date: todayKey,
    total: scheduled.length,
    completed,
    pending: pendingItems.length,
    percentage,
    estimatedMinutesRemaining,
  };
}

export interface ConsistencyMetrics {
  currentStreakDays: number;
  activeToday: boolean;
  totalActiveDays: number;
  lastActiveDate: string | null;
}

/**
 * Computes consecutive days of genuine activity ending today or yesterday.
 * Activity days come strictly from completed objectives (`completedAt`)
 * and completed focus sessions (`completedAt`).
 */
export function computeConsistencyStreak(
  objectives: readonly DashboardObjectiveInput[],
  focusSessions: readonly DashboardFocusSessionInput[],
  todayKey: string,
  tzOffsetMinutes = 0
): ConsistencyMetrics {
  const activeDates = new Set<string>();

  for (const obj of objectives) {
    if (obj.status === 'COMPLETED' && obj.completedAt) {
      activeDates.add(toLocalDateKey(obj.completedAt, tzOffsetMinutes));
    }
  }

  for (const session of focusSessions) {
    if (session.completedAt && session.durationMinutes > 0) {
      activeDates.add(toLocalDateKey(session.completedAt, tzOffsetMinutes));
    }
  }

  const activeToday = activeDates.has(todayKey);
  const yesterdayKey = shiftDateKey(todayKey, -1);

  let currentStreakDays = 0;
  let cursor = activeToday ? todayKey : activeDates.has(yesterdayKey) ? yesterdayKey : null;
  while (cursor && activeDates.has(cursor)) {
    currentStreakDays++;
    cursor = shiftDateKey(cursor, -1);
  }

  const sortedDates = [...activeDates].sort();
  return {
    currentStreakDays,
    activeToday,
    totalActiveDays: activeDates.size,
    lastActiveDate: sortedDates.length > 0 ? sortedDates[sortedDates.length - 1]! : null,
  };
}

export interface WeeklyFocusMetrics {
  totalMinutes: number;
  todayMinutes: number;
  sessionCount: number;
  hasData: boolean;
}

export function computeWeeklyFocus(
  focusSessions: readonly DashboardFocusSessionInput[],
  todayKey: string,
  tzOffsetMinutes = 0
): WeeklyFocusMetrics {
  const windowStart = shiftDateKey(todayKey, -6);
  let totalMinutes = 0;
  let todayMinutes = 0;
  let sessionCount = 0;

  for (const session of focusSessions) {
    if (!session.completedAt || session.durationMinutes <= 0) continue;
    const key = toLocalDateKey(session.completedAt, tzOffsetMinutes);
    if (key >= windowStart && key <= todayKey) {
      totalMinutes += session.durationMinutes;
      sessionCount++;
      if (key === todayKey) {
        todayMinutes += session.durationMinutes;
      }
    }
  }

  return {
    totalMinutes,
    todayMinutes,
    sessionCount,
    hasData: sessionCount > 0,
  };
}

export interface WeeklyPerformancePoint {
  date: string;
  label: string;
  planned: number;
  completed: number;
  focusMinutes: number;
  isToday: boolean;
}

export function computeWeeklyPerformance(
  objectives: readonly DashboardObjectiveInput[],
  focusSessions: readonly DashboardFocusSessionInput[],
  todayKey: string,
  tzOffsetMinutes = 0
): WeeklyPerformancePoint[] {
  const points: WeeklyPerformancePoint[] = [];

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

  for (let offset = -6; offset <= 0; offset++) {
    const dateKey = shiftDateKey(todayKey, offset);
    points.push({
      date: dateKey,
      label: getWeekdayShort(dateKey),
      planned: plannedByDate.get(dateKey) ?? 0,
      completed: completedByDate.get(dateKey) ?? 0,
      focusMinutes: focusByDate.get(dateKey) ?? 0,
      isToday: dateKey === todayKey,
    });
  }

  return points;
}

export interface SkillProgressItem {
  id: string;
  name: string;
  category: string;
  totalObjectives: number;
  completedObjectives: number;
  progressPercent: number | null;
  hasData: boolean;
}

export function computeSkillsProgress(
  skills: readonly DashboardSkillInput[],
  objectives: readonly DashboardObjectiveInput[]
): { items: SkillProgressItem[]; averageProgressPercent: number | null; trackedCount: number } {
  const objectivesBySkill = new Map<string, DashboardObjectiveInput[]>();

  for (const obj of objectives) {
    if (!obj.skillId) continue;
    const arr = objectivesBySkill.get(obj.skillId) ?? [];
    arr.push(obj);
    objectivesBySkill.set(obj.skillId, arr);
  }

  const items: SkillProgressItem[] = skills
    .map((skill) => {
      const progress = computeSkillCompletion(objectivesBySkill.get(skill.id) ?? []);
      return {
        id: skill.id,
        name: skill.name,
        category: skill.category,
        totalObjectives: progress.totalObjectives,
        completedObjectives: progress.completedObjectives,
        progressPercent: progress.progressPercent,
        hasData: progress.hasData,
      };
    })
    .sort((a, b) => {
      if (a.hasData !== b.hasData) return a.hasData ? -1 : 1;
      return (b.progressPercent ?? -1) - (a.progressPercent ?? -1) || a.name.localeCompare(b.name);
    });

  const withData = items.filter((item) => item.progressPercent !== null);
  const averageProgressPercent =
    withData.length > 0
      ? Math.round(withData.reduce((sum, s) => sum + (s.progressPercent ?? 0), 0) / withData.length)
      : null;

  return {
    items,
    averageProgressPercent,
    trackedCount: withData.length,
  };
}

export interface AchievementDefinitionResult {
  id: string;
  key: string;
  title: string;
  description: string;
  category: AchievementCategory;
  unlockCondition: string;
  pointsReward: number;
  unit: string;
  currentValue: number;
  targetValue: number;
  progressPercent: number;
  unlocked: boolean;
  unlockedAt: string | null;
}

export function computeAchievements(input: {
  objectives: readonly DashboardObjectiveInput[];
  missions: readonly DashboardMissionInput[];
  skills?: readonly DashboardSkillInput[];
  focusSessions?: readonly DashboardFocusSessionInput[];
  storedRows: readonly DashboardAchievementRow[];
  tzOffsetMinutes?: number;
}): AchievementDefinitionResult[] {
  const metrics = computeAchievementMetrics({
    objectives: input.objectives,
    missions: input.missions,
    skills: input.skills ?? [],
    focusSessions: input.focusSessions ?? [],
    tzOffsetMinutes: input.tzOffsetMinutes ?? 0,
  });
  return buildAchievementList({
    metrics,
    storedRows: input.storedRows,
  });
}

export interface RecentActivityItem {
  id: string;
  type:
    | 'objective_completed'
    | 'points_earned'
    | 'mission_created'
    | 'goal_created'
    | 'focus_completed'
    | 'achievement_unlocked';
  title: string;
  detail: string;
  occurredAt: string;
}

export function buildRecentActivity(input: {
  objectives: readonly DashboardObjectiveInput[];
  missions: readonly DashboardMissionInput[];
  goals: readonly DashboardGoalInput[];
  pointTransactions: readonly DashboardPointTxRow[];
  focusSessions?: readonly DashboardFocusSessionInput[];
  achievements?: readonly DashboardAchievementRow[];
}): RecentActivityItem[] {
  const items: RecentActivityItem[] = [];
  const objTitleById = new Map(input.objectives.map((o) => [o.id, o.title]));

  for (const ach of (input.achievements ?? []).slice(0, 10)) {
    const def = ACHIEVEMENT_BY_KEY.get(ach.achievementType);
    if (!def) continue;
    items.push({
      id: `ach:${ach.id}`,
      type: 'achievement_unlocked',
      title: `Achievement: ${def.title}`,
      detail: `+${def.pointsReward} pts · ${def.category}`,
      occurredAt: ach.unlockedAt.toISOString(),
    });
  }

  for (const tx of input.pointTransactions.slice(0, 10)) {
    items.push({
      id: `tx:${tx.id}`,
      type: 'points_earned',
      title: tx.description,
      detail: `${tx.amount >= 0 ? '+' : ''}${tx.amount} pts`,
      occurredAt: tx.createdAt.toISOString(),
    });
  }

  for (const session of (input.focusSessions ?? []).slice(0, 10)) {
    if (!session.completedAt || session.durationMinutes <= 0) continue;
    const objTitle = session.objectiveId ? objTitleById.get(session.objectiveId) : undefined;
    items.push({
      id: `focus:${session.id}`,
      type: 'focus_completed',
      title: objTitle ? `Focus: ${objTitle}` : 'Focus session',
      detail: `${session.durationMinutes}m logged`,
      occurredAt: session.completedAt.toISOString(),
    });
  }

  for (const obj of input.objectives) {
    if (obj.status === 'COMPLETED' && obj.completedAt) {
      items.push({
        id: `obj:${obj.id}`,
        type: 'objective_completed',
        title: `Completed "${obj.title}"`,
        detail: obj.actualMinutes > 0 ? `${obj.actualMinutes}m logged` : `${obj.priority} priority`,
        occurredAt: obj.completedAt.toISOString(),
      });
    }
  }

  for (const m of input.missions) {
    items.push({
      id: `mission:${m.id}`,
      type: 'mission_created',
      title: `Mission "${m.title}"`,
      detail: m.status.replace('_', ' ').toLowerCase(),
      occurredAt: m.createdAt.toISOString(),
    });
  }

  for (const g of input.goals) {
    items.push({
      id: `goal:${g.id}`,
      type: 'goal_created',
      title: `Goal "${g.title}"`,
      detail: g.status.replace('_', ' ').toLowerCase(),
      occurredAt: g.createdAt.toISOString(),
    });
  }

  return items
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
    .slice(0, 8);
}

export function computeDashboardOverviewData(input: {
  user: { id: string; name: string; email: string; track: string; pointsBalance: number };
  goals: readonly DashboardGoalInput[];
  missions: readonly DashboardMissionInput[];
  skills: readonly DashboardSkillInput[];
  objectives: readonly DashboardObjectiveInput[];
  focusSessions: readonly DashboardFocusSessionInput[];
  achievements: readonly DashboardAchievementRow[];
  pointTransactions: readonly DashboardPointTxRow[];
  todayKey: string;
  tzOffsetMinutes: number;
}) {
  const { user, goals, missions, skills, objectives, focusSessions, todayKey, tzOffsetMinutes } =
    input;

  const goalById = new Map(goals.map((g) => [g.id, g]));
  const missionById = new Map(missions.map((m) => [m.id, m]));
  const skillById = new Map(skills.map((s) => [s.id, s]));

  const objectivesByMission = new Map<string, DashboardObjectiveInput[]>();
  for (const obj of objectives) {
    if (!obj.missionId) continue;
    const arr = objectivesByMission.get(obj.missionId) ?? [];
    arr.push(obj);
    objectivesByMission.set(obj.missionId, arr);
  }

  // Authoritative points total: sum of ledger rows when present, otherwise user balance column
  const ledgerSum = input.pointTransactions.reduce((sum, tx) => sum + tx.amount, 0);
  const totalPoints = input.pointTransactions.length > 0 ? Math.max(0, ledgerSum) : user.pointsBalance;

  const activeObjectivesAll = objectives.filter((o) => o.status !== 'CANCELLED');
  const completedObjectivesCount = activeObjectivesAll.filter((o) => o.status === 'COMPLETED').length;
  const pendingObjectivesCount = activeObjectivesAll.length - completedObjectivesCount;
  const overdueObjectivesCount = objectives.filter((o) =>
    isDateOverdue(o.dueDate, o.status, todayKey)
  ).length;

  const activeGoalsCount = goals.filter(
    (g) => g.status !== 'COMPLETED' && g.status !== 'CANCELLED'
  ).length;
  const activeMissionsList = missions.filter(
    (m) => m.status !== 'COMPLETED' && m.status !== 'CANCELLED'
  );

  const dailyProgress = computeDailyProgress(objectives, todayKey);
  const consistency = computeConsistencyStreak(objectives, focusSessions, todayKey, tzOffsetMinutes);
  const weeklyFocus = computeWeeklyFocus(focusSessions, todayKey, tzOffsetMinutes);
  const weeklyPerformance = computeWeeklyPerformance(
    objectives,
    focusSessions,
    todayKey,
    tzOffsetMinutes
  );
  const skillsProgressResult = computeSkillsProgress(skills, objectives);
  const achievementsList = computeAchievements({
    objectives,
    missions,
    skills,
    focusSessions,
    storedRows: input.achievements,
    tzOffsetMinutes,
  });
  const achievementsOverview = buildAchievementOverviewSummary(achievementsList);

  const serializeObj = (obj: DashboardObjectiveInput) => {
    const mission = obj.missionId ? missionById.get(obj.missionId) : undefined;
    const goal = mission?.goalId ? goalById.get(mission.goalId) : undefined;
    const skill = obj.skillId ? skillById.get(obj.skillId) : undefined;
    return {
      id: obj.id,
      title: obj.title,
      description: obj.description,
      status: obj.status,
      priority: obj.priority,
      estimatedMinutes: obj.estimatedMinutes,
      actualMinutes: obj.actualMinutes,
      dueDate: obj.dueDate,
      notes: obj.notes,
      missionId: obj.missionId,
      missionTitle: mission?.title ?? null,
      goalId: goal?.id ?? null,
      goalTitle: goal?.title ?? null,
      skillId: obj.skillId,
      skillName: skill?.name ?? null,
      completedAt: obj.completedAt ? obj.completedAt.toISOString() : null,
      isOverdue: isDateOverdue(obj.dueDate, obj.status, todayKey),
    };
  };

  const todayObjectives = objectives
    .filter((o) => o.dueDate === todayKey && o.status !== 'CANCELLED')
    .sort((a, b) => {
      if (a.status === 'COMPLETED' && b.status !== 'COMPLETED') return 1;
      if (a.status !== 'COMPLETED' && b.status === 'COMPLETED') return -1;
      return PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority];
    })
    .map(serializeObj);

  const upcomingDeadlines = objectives
    .filter((o) => Boolean(o.dueDate) && o.status !== 'COMPLETED' && o.status !== 'CANCELLED')
    .sort((a, b) => {
      const dateCmp = (a.dueDate ?? '').localeCompare(b.dueDate ?? '');
      if (dateCmp !== 0) return dateCmp;
      return PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority];
    })
    .slice(0, 5)
    .map(serializeObj);

  const activeMissions = activeMissionsList
    .map((m) => {
      const linked = objectivesByMission.get(m.id) ?? [];
      const progress = computeMissionCompletion(m.status, linked);
      const goal = m.goalId ? goalById.get(m.goalId) : undefined;
      return {
        id: m.id,
        title: m.title,
        description: m.description,
        status: m.status,
        priority: m.priority,
        goalId: m.goalId,
        goalTitle: goal?.title ?? null,
        startDate: m.startDate,
        dueDate: m.dueDate,
        progressPercent: progress.completionPercent,
        completedObjectives: progress.completedObjectives,
        activeObjectives: progress.activeObjectives,
        totalObjectives: progress.totalObjectives,
      };
    })
    .sort((a, b) => {
      if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      if (a.dueDate) return -1;
      if (b.dueDate) return 1;
      return PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority];
    });

  const recentActivity = buildRecentActivity({
    objectives,
    missions,
    goals,
    pointTransactions: input.pointTransactions,
    focusSessions,
    achievements: input.achievements,
  });

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      track: user.track,
    },
    summary: {
      totalObjectives: activeObjectivesAll.length,
      completedObjectives: completedObjectivesCount,
      pendingObjectives: pendingObjectivesCount,
      overdueObjectives: overdueObjectivesCount,
      activeGoals: activeGoalsCount,
      totalGoals: goals.length,
      activeMissions: activeMissionsList.length,
      totalMissions: missions.length,
      activeSkills: skills.length,
      totalPoints,
    },
    dailyProgress,
    consistency,
    weeklyFocus,
    weeklyPerformance,
    skillsOverview: {
      averageProgressPercent: skillsProgressResult.averageProgressPercent,
      trackedSkills: skillsProgressResult.trackedCount,
      totalSkills: skills.length,
    },
    skillsProgress: skillsProgressResult.items,
    todayObjectives,
    upcomingDeadlines,
    activeMissions,
    recentActivity,
    achievements: achievementsList,
    achievementsOverview,
    meta: {
      todayKey,
      tzOffsetMinutes,
      source: 'postgresql',
      hasMilestonesTable: false,
    },
  };
}
