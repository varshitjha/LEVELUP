import { and, desc, eq, sql } from 'drizzle-orm';
import { db, type Database } from '../../db/index.ts';
import {
  achievements,
  focusSessions,
  missions,
  objectives,
  pointTransactions,
  skills,
  users,
} from '../../db/schema.ts';
import {
  computeAchievementMetrics,
  findEligibleNewAchievements,
  type AchievementCategory,
  type AchievementFocusSessionInput,
  type AchievementMissionInput,
  type AchievementObjectiveInput,
  type AchievementSkillInput,
  type StoredAchievementRecord,
} from '../lib/achievements.ts';

export type DbExecutor = Pick<Database, 'select' | 'insert' | 'update'>;

export interface UnlockedAchievementResult {
  id: string;
  key: string;
  title: string;
  category: AchievementCategory;
  pointsReward: number;
  unlockedAt: Date;
}

export interface EvaluateAchievementsResult {
  newlyUnlocked: UnlockedAchievementResult[];
  pointsAwarded: number;
}

export interface AchievementUserSnapshot {
  objectives: AchievementObjectiveInput[];
  missions: AchievementMissionInput[];
  skills: AchievementSkillInput[];
  focusSessions: AchievementFocusSessionInput[];
  storedAchievements: StoredAchievementRecord[];
}

/**
 * Evaluates all catalogue conditions strictly from the authenticated user's persisted
 * PostgreSQL records inside the caller's transaction.
 * Uses the existing unique index `(user_id, achievement_type)` and point_transactions
 * source check so duplicate unlocks and duplicate point awards are impossible.
 */
export async function evaluateAndUnlockAchievementsInTx(
  tx: DbExecutor,
  userId: string,
  now: Date = new Date(),
  tzOffsetMinutes = 0
): Promise<EvaluateAchievementsResult> {
  const [objectiveRows, missionRows, skillRows, focusRows, existingRows] = await Promise.all([
    tx
      .select({
        id: objectives.id,
        skillId: objectives.skillId,
        status: objectives.status,
        completedAt: objectives.completedAt,
      })
      .from(objectives)
      .where(eq(objectives.userId, userId)),
    tx
      .select({
        id: missions.id,
        status: missions.status,
      })
      .from(missions)
      .where(eq(missions.userId, userId)),
    tx
      .select({
        id: skills.id,
      })
      .from(skills)
      .where(eq(skills.userId, userId)),
    tx
      .select({
        id: focusSessions.id,
        durationMinutes: focusSessions.durationMinutes,
        completedAt: focusSessions.completedAt,
      })
      .from(focusSessions)
      .where(eq(focusSessions.userId, userId)),
    tx
      .select({
        achievementType: achievements.achievementType,
      })
      .from(achievements)
      .where(eq(achievements.userId, userId)),
  ]);

  const existingKeys = new Set(existingRows.map((row) => row.achievementType));
  const metrics = computeAchievementMetrics({
    objectives: objectiveRows,
    missions: missionRows,
    skills: skillRows,
    focusSessions: focusRows,
    tzOffsetMinutes,
  });

  const eligible = findEligibleNewAchievements(metrics, existingKeys);
  if (eligible.length === 0) {
    return { newlyUnlocked: [], pointsAwarded: 0 };
  }

  const newlyUnlocked: UnlockedAchievementResult[] = [];
  let totalPointsAwarded = 0;

  for (const def of eligible) {
    const insertedRows = await tx
      .insert(achievements)
      .values({
        userId,
        achievementType: def.key,
        unlockedAt: now,
      })
      .onConflictDoNothing({
        target: [achievements.userId, achievements.achievementType],
      })
      .returning({
        id: achievements.id,
        unlockedAt: achievements.unlockedAt,
      });

    const inserted = insertedRows[0];
    if (!inserted) {
      // Already unlocked by a concurrent transaction — never award points twice
      continue;
    }

    const existingTx = await tx
      .select({ id: pointTransactions.id })
      .from(pointTransactions)
      .where(
        and(
          eq(pointTransactions.userId, userId),
          eq(pointTransactions.transactionType, 'milestone_complete'),
          eq(pointTransactions.sourceId, def.key)
        )
      )
      .limit(1);

    if (!existingTx[0] && def.pointsReward > 0) {
      await tx.insert(pointTransactions).values({
        userId,
        amount: def.pointsReward,
        transactionType: 'milestone_complete',
        sourceId: def.key,
        description: `Unlocked achievement: ${def.title}`,
      });
      totalPointsAwarded += def.pointsReward;
    }

    newlyUnlocked.push({
      id: inserted.id,
      key: def.key,
      title: def.title,
      category: def.category,
      pointsReward: def.pointsReward,
      unlockedAt: inserted.unlockedAt,
    });
  }

  if (totalPointsAwarded > 0) {
    await tx
      .update(users)
      .set({
        pointsBalance: sql`${users.pointsBalance} + ${totalPointsAwarded}`,
        updatedAt: now,
      })
      .where(eq(users.id, userId));
  }

  return { newlyUnlocked, pointsAwarded: totalPointsAwarded };
}

export interface AchievementRepository {
  getUserSnapshot(userId: string): Promise<AchievementUserSnapshot>;
}

export function createAchievementRepository(database: Database = db): AchievementRepository {
  return {
    async getUserSnapshot(userId: string): Promise<AchievementUserSnapshot> {
      try {
        return await database.transaction(async (tx) => {
          const [objectiveRows, missionRows, skillRows, focusRows, storedRows] = await Promise.all([
            tx
              .select({
                id: objectives.id,
                skillId: objectives.skillId,
                status: objectives.status,
                completedAt: objectives.completedAt,
              })
              .from(objectives)
              .where(eq(objectives.userId, userId)),
            tx
              .select({
                id: missions.id,
                status: missions.status,
              })
              .from(missions)
              .where(eq(missions.userId, userId)),
            tx
              .select({
                id: skills.id,
              })
              .from(skills)
              .where(eq(skills.userId, userId)),
            tx
              .select({
                id: focusSessions.id,
                durationMinutes: focusSessions.durationMinutes,
                completedAt: focusSessions.completedAt,
              })
              .from(focusSessions)
              .where(eq(focusSessions.userId, userId)),
            tx
              .select({
                id: achievements.id,
                achievementType: achievements.achievementType,
                unlockedAt: achievements.unlockedAt,
              })
              .from(achievements)
              .where(eq(achievements.userId, userId))
              .orderBy(desc(achievements.unlockedAt)),
          ]);

          return {
            objectives: objectiveRows,
            missions: missionRows,
            skills: skillRows,
            focusSessions: focusRows,
            storedAchievements: storedRows,
          };
        });
      } catch (error) {
        console.error('Database query failed (achievements.getUserSnapshot):', error);
        throw new Error('Database query failed. Please try again later.', { cause: error });
      }
    },
  };
}
