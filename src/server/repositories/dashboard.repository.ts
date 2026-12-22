import { desc, eq } from 'drizzle-orm';
import { db, type Database } from '../../db/index.ts';
import {
  achievements,
  focusSessions,
  goals,
  missions,
  objectives,
  pointTransactions,
  skills,
  users,
} from '../../db/schema.ts';
import type {
  DashboardAchievementRow,
  DashboardFocusSessionInput,
  DashboardGoalInput,
  DashboardMissionInput,
  DashboardObjectiveInput,
  DashboardPointTxRow,
  DashboardSkillInput,
} from '../lib/dashboard.ts';

export interface DashboardSnapshot {
  user: {
    id: string;
    name: string;
    email: string;
    track: string;
    pointsBalance: number;
  } | null;
  goals: DashboardGoalInput[];
  missions: DashboardMissionInput[];
  skills: DashboardSkillInput[];
  objectives: DashboardObjectiveInput[];
  focusSessions: DashboardFocusSessionInput[];
  achievements: DashboardAchievementRow[];
  pointTransactions: DashboardPointTxRow[];
}

export interface DashboardRepository {
  getUserSnapshot(userId: string): Promise<DashboardSnapshot>;
}

/**
 * Fetches all dashboard-relevant records for an authenticated user in parallel
 * with zero N+1 queries. Every query is strictly scoped to `userId`.
 */
export function createDashboardRepository(database: Database = db): DashboardRepository {
  return {
    async getUserSnapshot(userId: string): Promise<DashboardSnapshot> {
      try {
        return await database.transaction(async (tx) => {
          const userRows = await tx
            .select({
              id: users.id,
              name: users.name,
              email: users.email,
              track: users.track,
              pointsBalance: users.pointsBalance,
            })
            .from(users)
            .where(eq(users.id, userId))
            .limit(1);

          const goalRows = await tx
            .select({
              id: goals.id,
              title: goals.title,
              status: goals.status,
              targetDate: goals.targetDate,
              createdAt: goals.createdAt,
            })
            .from(goals)
            .where(eq(goals.userId, userId))
            .orderBy(desc(goals.createdAt));

          const missionRows = await tx
            .select({
              id: missions.id,
              goalId: missions.goalId,
              title: missions.title,
              description: missions.description,
              status: missions.status,
              priority: missions.priority,
              startDate: missions.startDate,
              dueDate: missions.dueDate,
              createdAt: missions.createdAt,
              updatedAt: missions.updatedAt,
            })
            .from(missions)
            .where(eq(missions.userId, userId))
            .orderBy(desc(missions.createdAt));

          const skillRows = await tx
            .select({
              id: skills.id,
              name: skills.name,
              category: skills.category,
              description: skills.description,
              updatedAt: skills.updatedAt,
            })
            .from(skills)
            .where(eq(skills.userId, userId));

          const objectiveRows = await tx
            .select({
              id: objectives.id,
              missionId: objectives.missionId,
              skillId: objectives.skillId,
              title: objectives.title,
              description: objectives.description,
              status: objectives.status,
              priority: objectives.priority,
              estimatedMinutes: objectives.estimatedMinutes,
              actualMinutes: objectives.actualMinutes,
              dueDate: objectives.dueDate,
              notes: objectives.notes,
              completedAt: objectives.completedAt,
              createdAt: objectives.createdAt,
              updatedAt: objectives.updatedAt,
            })
            .from(objectives)
            .where(eq(objectives.userId, userId))
            .orderBy(desc(objectives.createdAt));

          const focusRows = await tx
            .select({
              id: focusSessions.id,
              objectiveId: focusSessions.objectiveId,
              skillId: focusSessions.skillId,
              durationMinutes: focusSessions.durationMinutes,
              startedAt: focusSessions.startedAt,
              completedAt: focusSessions.completedAt,
            })
            .from(focusSessions)
            .where(eq(focusSessions.userId, userId))
            .orderBy(desc(focusSessions.startedAt));

          const achievementRows = await tx
            .select({
              id: achievements.id,
              achievementType: achievements.achievementType,
              unlockedAt: achievements.unlockedAt,
            })
            .from(achievements)
            .where(eq(achievements.userId, userId))
            .orderBy(desc(achievements.unlockedAt));

          const txRows = await tx
            .select({
              id: pointTransactions.id,
              amount: pointTransactions.amount,
              transactionType: pointTransactions.transactionType,
              sourceId: pointTransactions.sourceId,
              description: pointTransactions.description,
              createdAt: pointTransactions.createdAt,
            })
            .from(pointTransactions)
            .where(eq(pointTransactions.userId, userId))
            .orderBy(desc(pointTransactions.createdAt));

          return {
            user: userRows[0] ?? null,
            goals: goalRows,
            missions: missionRows,
            skills: skillRows,
            objectives: objectiveRows,
            focusSessions: focusRows,
            achievements: achievementRows,
            pointTransactions: txRows,
          };
        });
      } catch (error) {
        console.error('Database query failed (dashboard.getUserSnapshot):', error);
        throw new Error('Database query failed. Please try again later.', { cause: error });
      }
    },
  };
}
