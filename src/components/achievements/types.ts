export type AchievementCategory = 'objectives' | 'missions' | 'skills' | 'focus';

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

export interface AchievementSummaryDto {
  total: number;
  unlocked: number;
  locked: number;
  progressPercent: number;
  pointsEarnedFromAchievements: number;
  totalPossiblePoints: number;
  recentlyUnlocked: {
    key: string;
    title: string;
    category: AchievementCategory;
    pointsReward: number;
    unlockedAt: string;
  } | null;
}

export interface AchievementCategoryCountDto {
  key: AchievementCategory;
  label: string;
  total: number;
  unlocked: number;
}

export interface AchievementHistoryItemDto {
  id: string;
  key: string;
  title: string;
  category: AchievementCategory;
  pointsReward: number;
  unlockedAt: string;
}

export interface AchievementsResponseDto {
  summary: AchievementSummaryDto;
  categories: AchievementCategoryCountDto[];
  achievements: AchievementItemDto[];
  history: AchievementHistoryItemDto[];
}
