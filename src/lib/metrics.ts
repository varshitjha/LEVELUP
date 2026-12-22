import type {
  Achievement,
  ActivityLog,
  FocusSession,
  Goal,
  GoalChain,
  LevelUpState,
  Milestone,
  Mission,
  Skill,
  Task,
  TaskStatus,
} from '../types/domain';

export function formatDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function offsetDateKey(baseDateKey: string, deltaDays: number): string {
  const d = parseDateKey(baseDateKey);
  d.setDate(d.getDate() + deltaDays);
  return formatDateKey(d);
}

export function formatShortWeekday(dateKey: string): string {
  const d = parseDateKey(dateKey);
  return d.toLocaleDateString('en-US', { weekday: 'short' });
}

export function formatReadableDate(dateKey: string): string {
  const d = parseDateKey(dateKey);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatRelativeDeadline(
  deadlineKey: string,
  todayKey: string
): { label: string; tone: 'overdue' | 'today' | 'soon' | 'upcoming' } {
  const diffMs = parseDateKey(deadlineKey).getTime() - parseDateKey(todayKey).getTime();
  const diffDays = Math.round(diffMs / 86_400_000);
  if (diffDays < 0) {
    const abs = Math.abs(diffDays);
    return { label: abs === 1 ? '1 day overdue' : `${abs} days overdue`, tone: 'overdue' };
  }
  if (diffDays === 0) return { label: 'Due today', tone: 'today' };
  if (diffDays === 1) return { label: 'Due tomorrow', tone: 'soon' };
  if (diffDays <= 4) return { label: `In ${diffDays} days`, tone: 'soon' };
  const d = parseDateKey(deadlineKey);
  return {
    label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
    tone: 'upcoming',
  };
}

export interface TodayProgress {
  total: number;
  completed: number;
  pending: number;
  percentage: number;
  estimatedMinutesRemaining: number;
  actualMinutesCompleted: number;
}

export function computeTodayProgress(tasks: Task[], todayKey: string): TodayProgress {
  const todays = tasks.filter((t) => t.scheduledDate === todayKey);
  const completedTasks = todays.filter((t) => t.status === 'completed');
  const pendingTasks = todays.filter((t) => t.status !== 'completed');
  const total = todays.length;
  const completed = completedTasks.length;
  const percentage = total === 0 ? 0 : Math.round((completed / total) * 100);
  const estimatedMinutesRemaining = pendingTasks.reduce((sum, t) => sum + t.estimatedMinutes, 0);
  const actualMinutesCompleted = completedTasks.reduce(
    (sum, t) => sum + (t.actualMinutes > 0 ? t.actualMinutes : t.estimatedMinutes),
    0
  );
  return {
    total,
    completed,
    pending: pendingTasks.length,
    percentage,
    estimatedMinutesRemaining,
    actualMinutesCompleted,
  };
}

export function computeStreakDays(activityLogs: ActivityLog[], todayKey: string): number {
  const activeDates = new Set(
    activityLogs
      .filter((log) => log.eventType === 'task-completed' || log.eventType === 'focus-completed')
      .map((log) => log.date)
  );
  if (activeDates.size === 0) return 0;

  let streak = 0;
  // If user has activity today, count backwards from today; otherwise keep streak alive from yesterday.
  let cursorOffset = activeDates.has(todayKey) ? 0 : -1;
  while (true) {
    const key = offsetDateKey(todayKey, cursorOffset);
    if (activeDates.has(key)) {
      streak += 1;
      cursorOffset -= 1;
    } else {
      break;
    }
  }
  return streak;
}

export interface DailyPerformancePoint {
  date: string;
  label: string;
  completed: number;
  planned: number;
  focusMinutes: number;
  isToday: boolean;
}

export function computeWeeklyPerformance(
  tasks: Task[],
  focusSessions: FocusSession[],
  todayKey: string
): DailyPerformancePoint[] {
  const points: DailyPerformancePoint[] = [];
  for (let i = -6; i <= 0; i += 1) {
    const dateKey = offsetDateKey(todayKey, i);
    const scheduled = tasks.filter((t) => t.scheduledDate === dateKey);
    const completed = scheduled.filter((t) => t.status === 'completed').length;
    const focusMinutes = focusSessions
      .filter((s) => s.completed && s.date === dateKey)
      .reduce((sum, s) => sum + s.durationMinutes, 0);
    points.push({
      date: dateKey,
      label: formatShortWeekday(dateKey),
      completed,
      planned: scheduled.length,
      focusMinutes,
      isToday: i === 0,
    });
  }
  return points;
}

export interface WeeklyFocusSummary {
  totalMinutes: number;
  totalHours: number;
  todayMinutes: number;
  sessionCount: number;
}

export function computeWeeklyFocusSummary(
  focusSessions: FocusSession[],
  todayKey: string
): WeeklyFocusSummary {
  const startKey = offsetDateKey(todayKey, -6);
  const weekSessions = focusSessions.filter(
    (s) => s.completed && s.date >= startKey && s.date <= todayKey
  );
  const totalMinutes = weekSessions.reduce((sum, s) => sum + s.durationMinutes, 0);
  const todayMinutes = weekSessions
    .filter((s) => s.date === todayKey)
    .reduce((sum, s) => sum + s.durationMinutes, 0);
  return {
    totalMinutes,
    totalHours: Number((totalMinutes / 60).toFixed(1)),
    todayMinutes,
    sessionCount: weekSessions.length,
  };
}

export function formatMinutesToHours(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const hrs = Math.floor(minutes / 60);
  const rem = minutes % 60;
  return rem === 0 ? `${hrs}h` : `${hrs}h ${rem}m`;
}

export interface MissionProgress {
  missionId: string;
  completedItems: number;
  totalItems: number;
  percentage: number;
  completedMilestones: number;
  totalMilestones: number;
}

export function computeMissionProgress(
  mission: Mission,
  tasks: Task[],
  milestones: Milestone[]
): MissionProgress {
  const linkedTasks = tasks.filter((t) => t.missionId === mission.id);
  const linkedMilestones = milestones.filter((m) => m.missionId === mission.id);
  const completedTasks = linkedTasks.filter((t) => t.status === 'completed').length;
  const completedMilestones = linkedMilestones.filter((m) => m.completed).length;
  const totalItems = linkedTasks.length + linkedMilestones.length;
  const completedItems = completedTasks + completedMilestones;
  const percentage = totalItems === 0 ? 0 : Math.round((completedItems / totalItems) * 100);
  return {
    missionId: mission.id,
    completedItems,
    totalItems,
    percentage,
    completedMilestones,
    totalMilestones: linkedMilestones.length,
  };
}

/**
 * Computes skill progression percentage strictly from measurable evidence:
 * 45% practical exercises + 30% assessment average + 25% project completion.
 * Simply reading materials never increments skill progression.
 */
export function computeSkillCompletion(skill: Skill): number {
  const exerciseRatio =
    skill.totalExercises > 0 ? Math.min(1, skill.completedExercises / skill.totalExercises) : 0;
  const assessmentRatio = Math.max(0, Math.min(1, skill.assessmentScoreAvg / 100));
  const projectRatio =
    skill.totalProjects > 0 ? Math.min(1, skill.completedProjects / skill.totalProjects) : 0;
  const weighted = exerciseRatio * 0.45 + assessmentRatio * 0.3 + projectRatio * 0.25;
  return Math.round(weighted * 100);
}

export function computeAverageSkillCompletion(skills: Skill[]): number {
  if (skills.length === 0) return 0;
  const sum = skills.reduce((acc, s) => acc + computeSkillCompletion(s), 0);
  return Math.round(sum / skills.length);
}

export function computeUpcomingDeadlines(tasks: Task[], limit = 5): Task[] {
  const priorityWeight: Record<Task['priority'], number> = {
    critical: 0,
    high: 1,
    medium: 2,
    low: 3,
  };
  return tasks
    .filter((t) => t.status !== 'completed')
    .slice()
    .sort((a, b) => {
      if (a.deadline !== b.deadline) return a.deadline.localeCompare(b.deadline);
      return priorityWeight[a.priority] - priorityWeight[b.priority];
    })
    .slice(0, limit);
}

export function computeGoalChain(
  task: Task,
  skills: Skill[],
  missions: Mission[],
  goals: Goal[]
): GoalChain {
  const skill = task.skillId ? skills.find((s) => s.id === task.skillId) : undefined;
  const mission = task.missionId ? missions.find((m) => m.id === task.missionId) : undefined;
  const resolvedGoalId = task.goalId ?? mission?.goalId;
  const goal = resolvedGoalId ? goals.find((g) => g.id === resolvedGoalId) : undefined;
  return { task, skill, mission, goal };
}

export function transitionTaskStatus(
  task: Task,
  nextStatus: TaskStatus,
  nowIso: string
): Task {
  if (nextStatus === 'completed') {
    return {
      ...task,
      status: 'completed',
      completedAt: nowIso,
      actualMinutes: task.actualMinutes > 0 ? task.actualMinutes : task.estimatedMinutes,
    };
  }
  return {
    ...task,
    status: nextStatus,
    completedAt: undefined,
  };
}

export function evaluateAchievements(
  state: LevelUpState,
  todayKey: string,
  nowIso: string
): Achievement[] {
  const totalCompletedTasks = state.tasks.filter((t) => t.status === 'completed').length;
  const streak = computeStreakDays(state.activityLogs, todayKey);
  const completedFocusSessions = state.focusSessions.filter((s) => s.completed).length;
  const completedToday = computeTodayProgress(state.tasks, todayKey);
  const dsaSkill = state.skills.find((s) => s.name.toLowerCase().includes('data structures'));
  const mlSkill = state.skills.find((s) => s.name.toLowerCase().includes('machine learning'));

  return state.achievements.map((achievement) => {
    let currentValue = achievement.currentValue;
    switch (achievement.key) {
      case 'first-objective':
        currentValue = totalCompletedTasks;
        break;
      case 'seven-day-streak':
        currentValue = Math.max(achievement.currentValue, streak);
        break;
      case 'focus-sessions-25':
        currentValue = completedFocusSessions;
        break;
      case 'dsa-exercises-50':
        currentValue = dsaSkill ? dsaSkill.completedExercises : achievement.currentValue;
        break;
      case 'ml-milestone':
        currentValue = mlSkill ? computeSkillCompletion(mlSkill) : achievement.currentValue;
        break;
      case 'daily-sweep':
        currentValue =
          completedToday.total > 0 && completedToday.completed === completedToday.total ? 1 : 0;
        break;
      default:
        break;
    }

    const meetsTarget = currentValue >= achievement.targetValue;
    if (meetsTarget && !achievement.unlockedAt) {
      return {
        ...achievement,
        currentValue: Math.min(currentValue, achievement.targetValue),
        unlockedAt: nowIso,
      };
    }
    return {
      ...achievement,
      currentValue: achievement.unlockedAt
        ? Math.min(achievement.targetValue, currentValue)
        : currentValue,
    };
  });
}
