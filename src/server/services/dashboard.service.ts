import { AppError } from '../middleware/error-handler.ts';
import { computeDashboardOverviewData, toLocalDateKey } from '../lib/dashboard.ts';
import { computePerformanceAnalytics } from '../lib/performance.ts';
import type { DashboardRepository } from '../repositories/dashboard.repository.ts';
import type { DashboardOverviewQuery, PerformanceQuery } from '../schemas/dashboard.schema.ts';

export function createDashboardService(repo: DashboardRepository) {
  return {
    async getOverview(userId: string, query: DashboardOverviewQuery = {}) {
      const tzOffsetMinutes = query.tzOffsetMinutes ?? 0;
      const todayKey = query.today ?? toLocalDateKey(new Date(), tzOffsetMinutes);

      const snapshot = await repo.getUserSnapshot(userId);
      if (!snapshot.user) {
        throw new AppError(404, 'USER_NOT_FOUND', 'Authenticated user record was not found.');
      }

      return computeDashboardOverviewData({
        user: snapshot.user,
        goals: snapshot.goals,
        missions: snapshot.missions,
        skills: snapshot.skills,
        objectives: snapshot.objectives,
        focusSessions: snapshot.focusSessions,
        achievements: snapshot.achievements,
        pointTransactions: snapshot.pointTransactions,
        todayKey,
        tzOffsetMinutes,
      });
    },

    async getPerformance(userId: string, query: PerformanceQuery = {}) {
      const tzOffsetMinutes = query.tzOffsetMinutes ?? 0;
      const todayKey = query.today ?? toLocalDateKey(new Date(), tzOffsetMinutes);
      const days = query.days ?? 14;

      const snapshot = await repo.getUserSnapshot(userId);
      if (!snapshot.user) {
        throw new AppError(404, 'USER_NOT_FOUND', 'Authenticated user record was not found.');
      }

      return computePerformanceAnalytics({
        goals: snapshot.goals,
        missions: snapshot.missions,
        skills: snapshot.skills,
        objectives: snapshot.objectives,
        focusSessions: snapshot.focusSessions,
        todayKey,
        tzOffsetMinutes,
        days,
      });
    },
  };
}

export type DashboardService = ReturnType<typeof createDashboardService>;
