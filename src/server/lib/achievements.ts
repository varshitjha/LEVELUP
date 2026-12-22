import { computeSkillCompletion, type WorkStatus } from './progress.ts';

export type AchievementCategory = 'objectives' | 'missions' | 'skills' | 'focus';

export interface AchievementDefinition {
  key: string;
  title: string;
  description: string;
  category: AchievementCategory;
  unlockCondition: string;
  targetValue: number;
  pointsReward: number;
  unit: string;
}

export const ACHIEVEMENT_CATEGORIES: ReadonlyArray<{
  key: AchievementCategory;
  label: string;
}> = [
  { key: 'objectives', label: 'Objectives' },
  { key: 'missions', label: 'Missions' },
  { key: 'skills', label: 'Skills' },
  { key: 'focus', label: 'Focus' },
];

/**
 * Minimal, curated Achievement Catalogue across the four core LEVELUP domains.
 * Every unlock condition is verified strictly server-side from genuine PostgreSQL records.
 */
export const ACHIEVEMENT_CATALOG: ReadonlyArray<AchievementDefinition> = [
  // Objectives
  {
    key: 'first_objective',
    title: 'First Objective',
    description: 'Complete your first objective in Mission Control.',
    category: 'objectives',
    unlockCondition: 'Complete 1 objective',
    targetValue: 1,
    pointsReward: 25,
    unit: 'objectives',
  },
  {
    key: 'ten_objectives',
    title: 'Execution Momentum',
    description: 'Build sustained output by completing 10 objectives.',
    category: 'objectives',
    unlockCondition: 'Complete 10 objectives',
    targetValue: 10,
    pointsReward: 100,
    unit: 'objectives',
  },
  {
    key: 'streak_3_objectives',
    title: 'Three-Day Streak',
    description: 'Complete at least one objective on 3 consecutive calendar days.',
    category: 'objectives',
    unlockCondition: 'Complete objectives on 3 consecutive days',
    targetValue: 3,
    pointsReward: 75,
    unit: 'days',
  },

  // Missions
  {
    key: 'first_mission',
    title: 'Mission Complete',
    description: 'Carry a learning or engineering mission all the way to completion.',
    category: 'missions',
    unlockCondition: 'Complete 1 mission',
    targetValue: 1,
    pointsReward: 50,
    unit: 'missions',
  },
  {
    key: 'five_missions',
    title: 'Campaign Builder',
    description: 'Finish 5 missions across your long-term goals.',
    category: 'missions',
    unlockCondition: 'Complete 5 missions',
    targetValue: 5,
    pointsReward: 150,
    unit: 'missions',
  },

  // Skills
  {
    key: 'first_skill_progress',
    title: 'Skill in Motion',
    description: 'Complete an objective linked directly to a tracked skill.',
    category: 'skills',
    unlockCondition: 'Complete 1 objective linked to a skill',
    targetValue: 1,
    pointsReward: 25,
    unit: 'objectives',
  },
  {
    key: 'skill_mastery',
    title: 'Skill Mastery',
    description: 'Reach 100% completion on a skill with at least 3 active linked objectives.',
    category: 'skills',
    unlockCondition: 'Reach 100% on a skill with 3+ objectives',
    targetValue: 1,
    pointsReward: 125,
    unit: 'skills',
  },

  // Focus
  {
    key: 'first_focus_session',
    title: 'First Focus Session',
    description: 'Complete and save your first deep-work session in Focus Studio.',
    category: 'focus',
    unlockCondition: 'Save 1 completed focus session',
    targetValue: 1,
    pointsReward: 25,
    unit: 'sessions',
  },
  {
    key: 'focus_600',
    title: 'Deep Work Builder',
    description: 'Log 10 hours (600 minutes) of completed focus sessions.',
    category: 'focus',
    unlockCondition: 'Log 600 focus minutes',
    targetValue: 600,
    pointsReward: 150,
    unit: 'minutes',
  },
];

export const ACHIEVEMENT_BY_KEY = new Map<string, AchievementDefinition>(
  ACHIEVEMENT_CATALOG.map((def) => [def.key, def])
);

export interface AchievementObjectiveInput {
  id: string;
  skillId: string | null;
  status: WorkStatus;
  completedAt: Date | null;
}

export interface AchievementMissionInput {
  id: string;
  status: WorkStatus;
}

export interface AchievementSkillInput {
  id: string;
}

export interface AchievementFocusSessionInput {
  id: string;
  durationMinutes: number;
  completedAt: Date | null;
}

export interface StoredAchievementRecord {
  id: string;
  achievementType: string;
  unlockedAt: Date;
}

export interface AchievementProgressMetrics {
  completedObjectives: number;
  longestObjectiveStreakDays: number;
  completedMissions: number;
  completedSkillObjectives: number;
  masteredSkills: number;
  completedFocusSessions: number;
  totalFocusMinutes: number;
}

function toUtcOrOffsetDateKey(date: Date, tzOffsetMinutes = 0): string {
  const shifted = new Date(date.getTime() - tzOffsetMinutes * 60_000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function dateKeyToDayNumber(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  return Math.floor(Date.UTC(y!, m! - 1, d!) / 86_400_000);
}

/**
 * Longest run of consecutive calendar days with at least one completed objective.
 * Strictly ignores focus sessions and non-completed objectives.
 */
export function computeLongestObjectiveStreakDays(
  objectives: readonly AchievementObjectiveInput[],
  tzOffsetMinutes = 0
): number {
  const dayNumbers = new Set<number>();
  for (const obj of objectives) {
    if (obj.status === 'COMPLETED' && obj.completedAt) {
      dayNumbers.add(dateKeyToDayNumber(toUtcOrOffsetDateKey(obj.completedAt, tzOffsetMinutes)));
    }
  }
  if (dayNumbers.size === 0) return 0;

  const sorted = [...dayNumbers].sort((a, b) => a - b);
  let longest = 1;
  let current = 1;
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i]! === sorted[i - 1]! + 1) {
      current++;
      if (current > longest) longest = current;
    } else {
      current = 1;
    }
  }
  return longest;
}

export function computeAchievementMetrics(input: {
  objectives: readonly AchievementObjectiveInput[];
  missions: readonly AchievementMissionInput[];
  skills: readonly AchievementSkillInput[];
  focusSessions: readonly AchievementFocusSessionInput[];
  tzOffsetMinutes?: number;
}): AchievementProgressMetrics {
  const tzOffsetMinutes = input.tzOffsetMinutes ?? 0;
  const skillIds = new Set(input.skills.map((s) => s.id));

  let completedObjectives = 0;
  let completedSkillObjectives = 0;
  const objectivesBySkill = new Map<string, AchievementObjectiveInput[]>();

  for (const obj of input.objectives) {
    if (obj.status === 'COMPLETED') {
      completedObjectives++;
      if (obj.skillId && skillIds.has(obj.skillId)) {
        completedSkillObjectives++;
      }
    }
    if (obj.skillId && skillIds.has(obj.skillId)) {
      const list = objectivesBySkill.get(obj.skillId) ?? [];
      list.push(obj);
      objectivesBySkill.set(obj.skillId, list);
    }
  }

  let masteredSkills = 0;
  for (const linked of objectivesBySkill.values()) {
    const progress = computeSkillCompletion(linked);
    if (progress.totalObjectives >= 3 && progress.progressPercent === 100) {
      masteredSkills++;
    }
  }

  const completedMissions = input.missions.filter((m) => m.status === 'COMPLETED').length;

  let completedFocusSessions = 0;
  let totalFocusMinutes = 0;
  for (const session of input.focusSessions) {
    if (session.completedAt && session.durationMinutes > 0) {
      completedFocusSessions++;
      totalFocusMinutes += session.durationMinutes;
    }
  }

  return {
    completedObjectives,
    longestObjectiveStreakDays: computeLongestObjectiveStreakDays(
      input.objectives,
      tzOffsetMinutes
    ),
    completedMissions,
    completedSkillObjectives,
    masteredSkills,
    completedFocusSessions,
    totalFocusMinutes,
  };
}

export function getMetricValueForAchievement(
  key: string,
  metrics: AchievementProgressMetrics
): number {
  switch (key) {
    case 'first_objective':
    case 'ten_objectives':
      return metrics.completedObjectives;
    case 'streak_3_objectives':
      return metrics.longestObjectiveStreakDays;
    case 'first_mission':
    case 'five_missions':
      return metrics.completedMissions;
    case 'first_skill_progress':
      return metrics.completedSkillObjectives;
    case 'skill_mastery':
      return metrics.masteredSkills;
    case 'first_focus_session':
      return metrics.completedFocusSessions;
    case 'focus_600':
      return metrics.totalFocusMinutes;
    default:
      return 0;
  }
}

/**
 * Returns catalogue definitions whose genuine conditions are met and that are not yet persisted.
 */
export function findEligibleNewAchievements(
  metrics: AchievementProgressMetrics,
  existingUnlockedKeys: ReadonlySet<string>
): AchievementDefinition[] {
  return ACHIEVEMENT_CATALOG.filter(
    (def) =>
      !existingUnlockedKeys.has(def.key) &&
      getMetricValueForAchievement(def.key, metrics) >= def.targetValue
  );
}

export interface AchievementItemDto {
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

export interface AchievementHistoryItemDto {
  id: string;
  key: string;
  title: string;
  category: AchievementCategory;
  pointsReward: number;
  unlockedAt: string;
}

/**
 * Builds the authoritative achievement list.
 * `unlocked` reflects strictly persisted PostgreSQL rows — never fabricates historical unlocks.
 */
export function buildAchievementList(input: {
  metrics: AchievementProgressMetrics;
  storedRows: readonly StoredAchievementRecord[];
}): AchievementItemDto[] {
  const storedByKey = new Map(input.storedRows.map((row) => [row.achievementType, row]));

  return ACHIEVEMENT_CATALOG.map((def) => {
    const stored = storedByKey.get(def.key);
    const currentValue = getMetricValueForAchievement(def.key, input.metrics);
    const clampedValue = stored ? def.targetValue : Math.min(def.targetValue, Math.max(0, currentValue));
    const progressPercent = stored
      ? 100
      : Math.min(100, Math.round((clampedValue / def.targetValue) * 100));

    return {
      id: stored?.id ?? def.key,
      key: def.key,
      title: def.title,
      description: def.description,
      category: def.category,
      unlockCondition: def.unlockCondition,
      pointsReward: def.pointsReward,
      unit: def.unit,
      currentValue: stored ? Math.max(currentValue, def.targetValue) : Math.max(0, currentValue),
      targetValue: def.targetValue,
      progressPercent,
      unlocked: Boolean(stored),
      unlockedAt: stored ? stored.unlockedAt.toISOString() : null,
    };
  }).sort((a, b) => {
    if (a.unlocked !== b.unlocked) return a.unlocked ? -1 : 1;
    if (a.unlocked && b.unlocked) {
      return (b.unlockedAt ?? '').localeCompare(a.unlockedAt ?? '') || a.title.localeCompare(b.title);
    }
    return b.progressPercent - a.progressPercent || a.title.localeCompare(b.title);
  });
}

export function buildAchievementOverviewSummary(items: readonly AchievementItemDto[]) {
  const total = items.length;
  const unlockedItems = items
    .filter((a) => a.unlocked && a.unlockedAt)
    .sort((a, b) => (b.unlockedAt ?? '').localeCompare(a.unlockedAt ?? ''));
  const unlocked = items.filter((a) => a.unlocked).length;
  const locked = total - unlocked;
  const progressPercent = total > 0 ? Math.round((unlocked / total) * 100) : 0;
  const pointsEarnedFromAchievements = items
    .filter((a) => a.unlocked)
    .reduce((sum, a) => sum + a.pointsReward, 0);
  const totalPossiblePoints = items.reduce((sum, a) => sum + a.pointsReward, 0);
  const recentlyUnlocked = unlockedItems[0]
    ? {
        key: unlockedItems[0].key,
        title: unlockedItems[0].title,
        category: unlockedItems[0].category,
        pointsReward: unlockedItems[0].pointsReward,
        unlockedAt: unlockedItems[0].unlockedAt!,
      }
    : null;

  return {
    total,
    unlocked,
    locked,
    progressPercent,
    pointsEarnedFromAchievements,
    totalPossiblePoints,
    recentlyUnlocked,
  };
}

export function buildAchievementHistory(
  storedRows: readonly StoredAchievementRecord[]
): AchievementHistoryItemDto[] {
  return storedRows
    .map((row) => {
      const def = ACHIEVEMENT_BY_KEY.get(row.achievementType);
      if (!def) return null;
      return {
        id: row.id,
        key: def.key,
        title: def.title,
        category: def.category,
        pointsReward: def.pointsReward,
        unlockedAt: row.unlockedAt.toISOString(),
      };
    })
    .filter((item): item is AchievementHistoryItemDto => item !== null)
    .sort((a, b) => b.unlockedAt.localeCompare(a.unlockedAt));
}
