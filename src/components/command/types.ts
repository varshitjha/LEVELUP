import type { Priority, WorkStatus } from '../mission-control/types';

export interface DashboardUserDto {
  id: string;
  name: string;
  email: string;
  track: string;
}

export interface DashboardSummaryDto {
  totalObjectives: number;
  completedObjectives: number;
  pendingObjectives: number;
  overdueObjectives: number;
  activeGoals: number;
  totalGoals: number;
  activeMissions: number;
  totalMissions: number;
  activeSkills: number;
  totalPoints: number;
}

export interface DailyProgressDto {
  date: string;
  total: number;
  completed: number;
  pending: number;
  percentage: number;
  estimatedMinutesRemaining: number;
}

export interface ConsistencyDto {
  currentStreakDays: number;
  activeToday: boolean;
  totalActiveDays: number;
  lastActiveDate: string | null;
}

export interface WeeklyFocusDto {
  totalMinutes: number;
  todayMinutes: number;
  sessionCount: number;
  hasData: boolean;
}

export interface WeeklyPerformancePointDto {
  date: string;
  label: string;
  planned: number;
  completed: number;
  focusMinutes: number;
  isToday: boolean;
}

export interface SkillProgressDto {
  id: string;
  name: string;
  category: string;
  totalObjectives: number;
  completedObjectives: number;
  progressPercent: number | null;
  hasData: boolean;
}

export interface DashboardObjectiveDto {
  id: string;
  title: string;
  description: string;
  status: WorkStatus;
  priority: Priority;
  estimatedMinutes: number;
  actualMinutes: number;
  dueDate: string | null;
  notes: string;
  missionId: string | null;
  missionTitle: string | null;
  goalId: string | null;
  goalTitle: string | null;
  skillId: string | null;
  skillName: string | null;
  completedAt: string | null;
  isOverdue: boolean;
}

export interface DashboardActiveMissionDto {
  id: string;
  title: string;
  description: string;
  status: WorkStatus;
  priority: Priority;
  goalId: string | null;
  goalTitle: string | null;
  startDate: string | null;
  dueDate: string | null;
  progressPercent: number;
  completedObjectives: number;
  activeObjectives: number;
  totalObjectives: number;
}

export interface DashboardActivityDto {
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

export interface DashboardAchievementDto {
  id: string;
  key: string;
  title: string;
  description: string;
  category: 'objectives' | 'missions' | 'skills' | 'focus';
  unlockCondition: string;
  pointsReward: number;
  unit: string;
  currentValue: number;
  targetValue: number;
  progressPercent: number;
  unlocked: boolean;
  unlockedAt: string | null;
}

export interface DashboardAchievementsOverviewDto {
  total: number;
  unlocked: number;
  locked: number;
  progressPercent: number;
  pointsEarnedFromAchievements: number;
  totalPossiblePoints: number;
  recentlyUnlocked: {
    key: string;
    title: string;
    category: 'objectives' | 'missions' | 'skills' | 'focus';
    pointsReward: number;
    unlockedAt: string;
  } | null;
}

export interface DashboardOverviewDto {
  user: DashboardUserDto;
  summary: DashboardSummaryDto;
  dailyProgress: DailyProgressDto;
  consistency: ConsistencyDto;
  weeklyFocus: WeeklyFocusDto;
  weeklyPerformance: WeeklyPerformancePointDto[];
  skillsOverview: {
    averageProgressPercent: number | null;
    trackedSkills: number;
    totalSkills: number;
  };
  skillsProgress: SkillProgressDto[];
  todayObjectives: DashboardObjectiveDto[];
  upcomingDeadlines: DashboardObjectiveDto[];
  activeMissions: DashboardActiveMissionDto[];
  recentActivity: DashboardActivityDto[];
  achievements: DashboardAchievementDto[];
  achievementsOverview?: DashboardAchievementsOverviewDto;
  meta: {
    todayKey: string;
    tzOffsetMinutes: number;
    source: 'postgresql';
    hasMilestonesTable: boolean;
  };
}

export interface DashboardUiPreferences {
  dailyObjectiveTarget: number;
  weeklyFocusTargetHours: number;
  notificationsEnabled: boolean;
}

export const DEFAULT_UI_PREFERENCES: DashboardUiPreferences = {
  dailyObjectiveTarget: 5,
  weeklyFocusTargetHours: 10,
  notificationsEnabled: true,
};
