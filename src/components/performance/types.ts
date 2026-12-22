import type { ConsistencyDto } from '../command/types';

export type PerformanceRangeDays = 7 | 14 | 30;

export interface PerformanceDailyPointDto {
  date: string;
  label: string;
  planned: number;
  completed: number;
  focusMinutes: number;
  isToday: boolean;
}

export interface PerformanceWeeklyPointDto {
  weekStart: string;
  weekEnd: string;
  label: string;
  planned: number;
  completed: number;
  focusMinutes: number;
  isCurrentWeek: boolean;
}

export interface PerformanceSkillItemDto {
  id: string;
  name: string;
  category: string;
  totalObjectives: number;
  completedObjectives: number;
  pendingObjectives: number;
  progressPercent: number | null;
  hasData: boolean;
}

export interface PerformanceActivityEntryDto {
  id: string;
  entityId: string;
  type: 'objective_completed' | 'mission_updated' | 'skill_updated' | 'focus_completed';
  title: string;
  detail: string;
  occurredAt: string;
}

export interface PerformanceFocusHistoryItemDto {
  id: string;
  durationMinutes: number;
  objectiveId: string | null;
  objectiveTitle: string | null;
  skillId: string | null;
  skillName: string | null;
  startedAt: string;
  completedAt: string;
}

export interface PerformanceAnalyticsDto {
  overview: {
    totalObjectives: number;
    completedObjectives: number;
    pendingObjectives: number;
    cancelledObjectives: number;
    overallCompletionPercent: number | null;
    totalMissions: number;
    activeMissions: number;
    completedMissions: number;
  };
  consistency: ConsistencyDto;
  trends: {
    days: PerformanceRangeDays;
    daily: PerformanceDailyPointDto[];
    weekly: PerformanceWeeklyPointDto[];
    totals: {
      completedInRange: number;
      plannedInRange: number;
      focusMinutesInRange: number;
      activeDaysInRange: number;
      hasActivity: boolean;
    };
  };
  skills: {
    totalSkills: number;
    trackedSkills: number;
    averageProgressPercent: number | null;
    items: PerformanceSkillItemDto[];
    strongest: PerformanceSkillItemDto[];
    needsAttention: PerformanceSkillItemDto[];
  };
  activity: {
    timeline: PerformanceActivityEntryDto[];
    completedObjectives: PerformanceActivityEntryDto[];
    updatedMissions: PerformanceActivityEntryDto[];
    skills: PerformanceActivityEntryDto[];
    focusSessions: PerformanceActivityEntryDto[];
  };
  focusHistory: PerformanceFocusHistoryItemDto[];
  meta: {
    todayKey: string;
    tzOffsetMinutes: number;
    days: PerformanceRangeDays;
    source: 'postgresql';
  };
}
