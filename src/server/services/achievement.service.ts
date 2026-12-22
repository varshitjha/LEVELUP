import {
  ACHIEVEMENT_CATEGORIES,
  buildAchievementHistory,
  buildAchievementList,
  buildAchievementOverviewSummary,
  computeAchievementMetrics,
} from '../lib/achievements.ts';
import type { AchievementRepository } from '../repositories/achievement.repository.ts';
import type { AchievementQuery } from '../schemas/achievement.schema.ts';

export function createAchievementService(repo: AchievementRepository) {
  return {
    async listAchievements(userId: string, query: AchievementQuery = {}) {
      const snapshot = await repo.getUserSnapshot(userId);
      const metrics = computeAchievementMetrics({
        objectives: snapshot.objectives,
        missions: snapshot.missions,
        skills: snapshot.skills,
        focusSessions: snapshot.focusSessions,
        tzOffsetMinutes: query.tzOffsetMinutes ?? 0,
      });

      const allItems = buildAchievementList({
        metrics,
        storedRows: snapshot.storedAchievements,
      });
      const summary = buildAchievementOverviewSummary(allItems);
      const history = buildAchievementHistory(snapshot.storedAchievements);

      const categories = ACHIEVEMENT_CATEGORIES.map((cat) => {
        const catItems = allItems.filter((a) => a.category === cat.key);
        return {
          key: cat.key,
          label: cat.label,
          total: catItems.length,
          unlocked: catItems.filter((a) => a.unlocked).length,
        };
      });

      const filtered = allItems.filter((item) => {
        if (query.category && item.category !== query.category) return false;
        if (query.status === 'unlocked' && !item.unlocked) return false;
        if (query.status === 'locked' && item.unlocked) return false;
        return true;
      });

      return {
        summary,
        categories,
        achievements: filtered,
        history,
      };
    },
  };
}

export type AchievementService = ReturnType<typeof createAchievementService>;
