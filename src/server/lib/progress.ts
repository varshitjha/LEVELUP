export type WorkStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED' | 'ON_HOLD' | 'CANCELLED';
export type Priority = 'low' | 'medium' | 'high' | 'critical';

export const PRIORITY_RANK: Record<Priority, number> = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

export const OBJECTIVE_COMPLETION_POINTS: Record<Priority, number> = {
  low: 20,
  medium: 25,
  high: 40,
  critical: 50,
};

export interface ObjectiveProgressInput {
  status: WorkStatus;
}

export interface MissionProgressResult {
  totalObjectives: number;
  activeObjectives: number;
  completedObjectives: number;
  completionPercent: number;
}

/**
 * Mission completion percentage:
 * - Excludes CANCELLED objectives from the active denominator.
 * - If >= 1 active objective exists: round((completed / active) * 100).
 * - If 0 active objectives exist: 100 when mission status is COMPLETED, else 0.
 */
export function computeMissionCompletion(
  missionStatus: WorkStatus,
  objectives: readonly ObjectiveProgressInput[]
): MissionProgressResult {
  const totalObjectives = objectives.length;
  const active = objectives.filter((obj) => obj.status !== 'CANCELLED');
  const completedObjectives = active.filter((obj) => obj.status === 'COMPLETED').length;

  const completionPercent =
    active.length > 0
      ? Math.round((completedObjectives / active.length) * 100)
      : missionStatus === 'COMPLETED'
        ? 100
        : 0;

  return {
    totalObjectives,
    activeObjectives: active.length,
    completedObjectives,
    completionPercent,
  };
}

export interface GoalProgressInput {
  status: WorkStatus;
  completionPercent: number;
}

export interface GoalProgressResult {
  totalMissions: number;
  activeMissions: number;
  completedMissions: number;
  completionPercent: number;
}

/**
 * Goal completion percentage:
 * - Excludes CANCELLED missions.
 * - If >= 1 active mission exists: average of each active mission's completionPercent, rounded.
 * - If 0 active missions exist: 100 when goal status is COMPLETED, else 0.
 */
export function computeGoalCompletion(
  goalStatus: WorkStatus,
  missions: readonly GoalProgressInput[]
): GoalProgressResult {
  const totalMissions = missions.length;
  const active = missions.filter((m) => m.status !== 'CANCELLED');
  const completedMissions = active.filter((m) => m.status === 'COMPLETED').length;

  const completionPercent =
    active.length > 0
      ? Math.round(active.reduce((sum, m) => sum + m.completionPercent, 0) / active.length)
      : goalStatus === 'COMPLETED'
        ? 100
        : 0;

  return {
    totalMissions,
    activeMissions: active.length,
    completedMissions,
    completionPercent,
  };
}

export interface SkillProgressResult {
  totalObjectives: number;
  completedObjectives: number;
  pendingObjectives: number;
  cancelledObjectives: number;
  progressPercent: number | null;
  hasData: boolean;
}

/**
 * Skill completion percentage (single source of truth for Command Center,
 * Mission Control, and Skill Engine):
 * - Excludes CANCELLED objectives from linked/completed/pending denominators.
 * - Pending = non-COMPLETED, non-CANCELLED linked objectives.
 * - Returns progressPercent: null and hasData: false when 0 active objectives are linked.
 */
export function computeSkillCompletion(
  objectives: readonly ObjectiveProgressInput[]
): SkillProgressResult {
  let completedObjectives = 0;
  let activeObjectives = 0;
  let cancelledObjectives = 0;

  for (const obj of objectives) {
    if (obj.status === 'CANCELLED') {
      cancelledObjectives++;
      continue;
    }
    activeObjectives++;
    if (obj.status === 'COMPLETED') {
      completedObjectives++;
    }
  }

  const hasData = activeObjectives > 0;
  return {
    totalObjectives: activeObjectives,
    completedObjectives,
    pendingObjectives: activeObjectives - completedObjectives,
    cancelledObjectives,
    progressPercent: hasData ? Math.round((completedObjectives / activeObjectives) * 100) : null,
    hasData,
  };
}

export function isDateOverdue(dueDate: string | null | undefined, status: WorkStatus, todayKey: string): boolean {
  if (!dueDate) return false;
  if (status === 'COMPLETED' || status === 'CANCELLED') return false;
  return dueDate < todayKey;
}
