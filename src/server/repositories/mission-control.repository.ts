import { and, desc, eq, sql } from 'drizzle-orm';
import { db, type Database } from '../../db/index.ts';
import {
  focusSessions,
  goals,
  missions,
  objectives,
  pointTransactions,
  skills,
  users,
} from '../../db/schema.ts';
import { isUniqueViolationError } from './user.repository.ts';
import {
  OBJECTIVE_COMPLETION_POINTS,
  type Priority,
  type WorkStatus,
} from '../lib/progress.ts';
import {
  evaluateAndUnlockAchievementsInTx,
  type UnlockedAchievementResult,
} from './achievement.repository.ts';

export interface GoalRow {
  id: string;
  userId: string;
  title: string;
  description: string;
  status: WorkStatus;
  priority: Priority;
  targetDate: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface MissionRow {
  id: string;
  userId: string;
  goalId: string | null;
  title: string;
  description: string;
  status: WorkStatus;
  priority: Priority;
  startDate: string | null;
  dueDate: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface SkillRow {
  id: string;
  userId: string;
  name: string;
  category: string;
  description: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ObjectiveRow {
  id: string;
  userId: string;
  missionId: string | null;
  skillId: string | null;
  title: string;
  description: string;
  status: WorkStatus;
  priority: Priority;
  estimatedMinutes: number;
  actualMinutes: number;
  dueDate: string | null;
  notes: string;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CompleteObjectiveTxResult {
  objective: ObjectiveRow;
  pointsAwarded: number;
  pointsBalance: number;
  achievementsUnlocked?: UnlockedAchievementResult[];
}

export interface MissionControlRepository {
  // User balance
  getUserPointsBalance(userId: string): Promise<number>;

  // Goals
  listGoals(userId: string): Promise<GoalRow[]>;
  findGoalById(userId: string, goalId: string): Promise<GoalRow | null>;
  createGoal(
    userId: string,
    data: {
      title: string;
      description?: string;
      status?: WorkStatus;
      priority?: Priority;
      targetDate?: string | null;
    }
  ): Promise<GoalRow>;
  updateGoal(
    userId: string,
    goalId: string,
    patch: Partial<{
      title: string;
      description: string;
      status: WorkStatus;
      priority: Priority;
      targetDate: string | null;
    }>
  ): Promise<GoalRow | null>;
  deleteGoalIfNoMissions(
    userId: string,
    goalId: string
  ): Promise<{ status: 'deleted' | 'not_found' | 'has_dependents'; dependentCount?: number }>;

  // Missions
  listMissions(userId: string): Promise<MissionRow[]>;
  findMissionById(userId: string, missionId: string): Promise<MissionRow | null>;
  createMission(
    userId: string,
    data: {
      title: string;
      description?: string;
      goalId?: string | null;
      status?: WorkStatus;
      priority?: Priority;
      startDate?: string | null;
      dueDate?: string | null;
    }
  ): Promise<MissionRow>;
  updateMission(
    userId: string,
    missionId: string,
    patch: Partial<{
      title: string;
      description: string;
      goalId: string | null;
      status: WorkStatus;
      priority: Priority;
      startDate: string | null;
      dueDate: string | null;
    }>
  ): Promise<MissionRow | null>;
  deleteMissionIfNoObjectives(
    userId: string,
    missionId: string
  ): Promise<{ status: 'deleted' | 'not_found' | 'has_dependents'; dependentCount?: number }>;

  // Skills
  listSkills(userId: string): Promise<SkillRow[]>;
  findSkillById(userId: string, skillId: string): Promise<SkillRow | null>;
  createSkill(
    userId: string,
    data: { name: string; category: string; description?: string }
  ): Promise<SkillRow>;
  updateSkill(
    userId: string,
    skillId: string,
    patch: Partial<{ name: string; category: string; description: string }>
  ): Promise<SkillRow | null>;
  deleteSkillAndUnlink(
    userId: string,
    skillId: string
  ): Promise<{ status: 'deleted' | 'not_found'; unlinkedObjectives: number }>;

  // Objectives
  listObjectives(userId: string): Promise<ObjectiveRow[]>;
  findObjectiveById(userId: string, objectiveId: string): Promise<ObjectiveRow | null>;
  createObjective(
    userId: string,
    data: {
      title: string;
      description?: string;
      missionId?: string | null;
      skillId?: string | null;
      status?: WorkStatus;
      priority?: Priority;
      estimatedMinutes?: number;
      actualMinutes?: number;
      dueDate?: string | null;
      notes?: string;
      completedAt?: Date | null;
    }
  ): Promise<ObjectiveRow>;
  updateObjective(
    userId: string,
    objectiveId: string,
    patch: Partial<{
      title: string;
      description: string;
      missionId: string | null;
      skillId: string | null;
      status: WorkStatus;
      priority: Priority;
      estimatedMinutes: number;
      actualMinutes: number;
      dueDate: string | null;
      notes: string;
      completedAt: Date | null;
    }>
  ): Promise<ObjectiveRow | null>;
  completeObjectiveTx(userId: string, objectiveId: string): Promise<CompleteObjectiveTxResult | null>;
  reopenObjectiveTx(
    userId: string,
    objectiveId: string,
    nextStatus: 'NOT_STARTED' | 'IN_PROGRESS'
  ): Promise<ObjectiveRow | null>;
  deleteObjectiveTx(userId: string, objectiveId: string): Promise<boolean>;
}

function wrapDbError(op: string, error: unknown): never {
  console.error(`Database query failed (${op}):`, error);
  throw new Error('Database query failed. Please try again later.', { cause: error });
}

type McTx = Pick<Database, 'select' | 'insert' | 'update'>;

async function awardObjectiveCompletionPointsInTx(
  tx: McTx,
  userId: string,
  objective: Pick<ObjectiveRow, 'id' | 'priority' | 'title'>,
  now: Date
): Promise<number> {
  const existingAward = await tx
    .select({ id: pointTransactions.id })
    .from(pointTransactions)
    .where(
      and(
        eq(pointTransactions.userId, userId),
        eq(pointTransactions.transactionType, 'task_complete'),
        eq(pointTransactions.sourceId, objective.id)
      )
    )
    .limit(1);

  if (existingAward[0]) {
    return 0;
  }

  const pointsAwarded = OBJECTIVE_COMPLETION_POINTS[objective.priority];
  await tx.insert(pointTransactions).values({
    userId,
    amount: pointsAwarded,
    transactionType: 'task_complete',
    sourceId: objective.id,
    description: `Completed objective: ${objective.title}`,
  });

  await tx
    .update(users)
    .set({
      pointsBalance: sql`${users.pointsBalance} + ${pointsAwarded}`,
      updatedAt: now,
    })
    .where(eq(users.id, userId));

  return pointsAwarded;
}

export function createMissionControlRepository(database: Database = db): MissionControlRepository {
  return {
    async getUserPointsBalance(userId) {
      try {
        const rows = await database
          .select({ pointsBalance: users.pointsBalance })
          .from(users)
          .where(eq(users.id, userId))
          .limit(1);
        return rows[0]?.pointsBalance ?? 0;
      } catch (error) {
        wrapDbError('mc.getUserPointsBalance', error);
      }
    },

    async listGoals(userId) {
      try {
        return await database
          .select()
          .from(goals)
          .where(eq(goals.userId, userId))
          .orderBy(desc(goals.createdAt));
      } catch (error) {
        wrapDbError('mc.listGoals', error);
      }
    },

    async findGoalById(userId, goalId) {
      try {
        const rows = await database
          .select()
          .from(goals)
          .where(and(eq(goals.id, goalId), eq(goals.userId, userId)))
          .limit(1);
        return rows[0] ?? null;
      } catch (error) {
        wrapDbError('mc.findGoalById', error);
      }
    },

    async createGoal(userId, data) {
      try {
        const rows = await database
          .insert(goals)
          .values({
            userId,
            title: data.title,
            description: data.description ?? '',
            status: data.status ?? 'NOT_STARTED',
            priority: data.priority ?? 'medium',
            targetDate: data.targetDate ?? null,
          })
          .returning();
        if (!rows[0]) throw new Error('Goal insert returned no row.');
        return rows[0];
      } catch (error) {
        wrapDbError('mc.createGoal', error);
      }
    },

    async updateGoal(userId, goalId, patch) {
      try {
        const rows = await database
          .update(goals)
          .set({ ...patch, updatedAt: new Date() })
          .where(and(eq(goals.id, goalId), eq(goals.userId, userId)))
          .returning();
        return rows[0] ?? null;
      } catch (error) {
        wrapDbError('mc.updateGoal', error);
      }
    },

    async deleteGoalIfNoMissions(userId, goalId) {
      try {
        return await database.transaction(async (tx) => {
          const existing = await tx
            .select({ id: goals.id })
            .from(goals)
            .where(and(eq(goals.id, goalId), eq(goals.userId, userId)))
            .limit(1);
          if (!existing[0]) return { status: 'not_found' as const };

          const countRows = await tx
            .select({ count: sql<number>`count(*)::int` })
            .from(missions)
            .where(and(eq(missions.goalId, goalId), eq(missions.userId, userId)));
          const dependentCount = countRows[0]?.count ?? 0;
          if (dependentCount > 0) {
            return { status: 'has_dependents' as const, dependentCount };
          }

          await tx.delete(goals).where(and(eq(goals.id, goalId), eq(goals.userId, userId)));
          return { status: 'deleted' as const };
        });
      } catch (error) {
        wrapDbError('mc.deleteGoalIfNoMissions', error);
      }
    },

    async listMissions(userId) {
      try {
        return await database
          .select()
          .from(missions)
          .where(eq(missions.userId, userId))
          .orderBy(desc(missions.createdAt));
      } catch (error) {
        wrapDbError('mc.listMissions', error);
      }
    },

    async findMissionById(userId, missionId) {
      try {
        const rows = await database
          .select()
          .from(missions)
          .where(and(eq(missions.id, missionId), eq(missions.userId, userId)))
          .limit(1);
        return rows[0] ?? null;
      } catch (error) {
        wrapDbError('mc.findMissionById', error);
      }
    },

    async createMission(userId, data) {
      try {
        return await database.transaction(async (tx) => {
          const rows = await tx
            .insert(missions)
            .values({
              userId,
              title: data.title,
              description: data.description ?? '',
              goalId: data.goalId ?? null,
              status: data.status ?? 'NOT_STARTED',
              priority: data.priority ?? 'medium',
              startDate: data.startDate ?? null,
              dueDate: data.dueDate ?? null,
            })
            .returning();
          if (!rows[0]) throw new Error('Mission insert returned no row.');
          if (rows[0].status === 'COMPLETED') {
            await evaluateAndUnlockAchievementsInTx(tx, userId, new Date());
          }
          return rows[0];
        });
      } catch (error) {
        wrapDbError('mc.createMission', error);
      }
    },

    async updateMission(userId, missionId, patch) {
      try {
        return await database.transaction(async (tx) => {
          const rows = await tx
            .update(missions)
            .set({ ...patch, updatedAt: new Date() })
            .where(and(eq(missions.id, missionId), eq(missions.userId, userId)))
            .returning();
          const updated = rows[0] ?? null;
          if (updated && patch.status === 'COMPLETED') {
            await evaluateAndUnlockAchievementsInTx(tx, userId, new Date());
          }
          return updated;
        });
      } catch (error) {
        wrapDbError('mc.updateMission', error);
      }
    },

    async deleteMissionIfNoObjectives(userId, missionId) {
      try {
        return await database.transaction(async (tx) => {
          const existing = await tx
            .select({ id: missions.id })
            .from(missions)
            .where(and(eq(missions.id, missionId), eq(missions.userId, userId)))
            .limit(1);
          if (!existing[0]) return { status: 'not_found' as const };

          const countRows = await tx
            .select({ count: sql<number>`count(*)::int` })
            .from(objectives)
            .where(and(eq(objectives.missionId, missionId), eq(objectives.userId, userId)));
          const dependentCount = countRows[0]?.count ?? 0;
          if (dependentCount > 0) {
            return { status: 'has_dependents' as const, dependentCount };
          }

          await tx
            .delete(missions)
            .where(and(eq(missions.id, missionId), eq(missions.userId, userId)));
          return { status: 'deleted' as const };
        });
      } catch (error) {
        wrapDbError('mc.deleteMissionIfNoObjectives', error);
      }
    },

    async listSkills(userId) {
      try {
        return await database
          .select()
          .from(skills)
          .where(eq(skills.userId, userId))
          .orderBy(desc(skills.createdAt));
      } catch (error) {
        wrapDbError('mc.listSkills', error);
      }
    },

    async findSkillById(userId, skillId) {
      try {
        const rows = await database
          .select()
          .from(skills)
          .where(and(eq(skills.id, skillId), eq(skills.userId, userId)))
          .limit(1);
        return rows[0] ?? null;
      } catch (error) {
        wrapDbError('mc.findSkillById', error);
      }
    },

    async createSkill(userId, data) {
      try {
        const rows = await database
          .insert(skills)
          .values({
            userId,
            name: data.name,
            category: data.category,
            description: data.description ?? '',
          })
          .returning();
        if (!rows[0]) throw new Error('Skill insert returned no row.');
        return rows[0];
      } catch (error) {
        if (isUniqueViolationError(error)) {
          throw new Error('UNIQUE_SKILL_CONFLICT', { cause: error });
        }
        wrapDbError('mc.createSkill', error);
      }
    },

    async updateSkill(userId, skillId, patch) {
      try {
        const rows = await database
          .update(skills)
          .set({ ...patch, updatedAt: new Date() })
          .where(and(eq(skills.id, skillId), eq(skills.userId, userId)))
          .returning();
        return rows[0] ?? null;
      } catch (error) {
        if (isUniqueViolationError(error)) {
          throw new Error('UNIQUE_SKILL_CONFLICT', { cause: error });
        }
        wrapDbError('mc.updateSkill', error);
      }
    },

    async deleteSkillAndUnlink(userId, skillId) {
      try {
        return await database.transaction(async (tx) => {
          const existing = await tx
            .select({ id: skills.id })
            .from(skills)
            .where(and(eq(skills.id, skillId), eq(skills.userId, userId)))
            .limit(1);
          if (!existing[0]) {
            return { status: 'not_found' as const, unlinkedObjectives: 0 };
          }

          const unlinked = await tx
            .update(objectives)
            .set({ skillId: null, updatedAt: new Date() })
            .where(and(eq(objectives.skillId, skillId), eq(objectives.userId, userId)))
            .returning({ id: objectives.id });

          await tx.delete(skills).where(and(eq(skills.id, skillId), eq(skills.userId, userId)));
          return { status: 'deleted' as const, unlinkedObjectives: unlinked.length };
        });
      } catch (error) {
        wrapDbError('mc.deleteSkillAndUnlink', error);
      }
    },

    async listObjectives(userId) {
      try {
        return await database
          .select()
          .from(objectives)
          .where(eq(objectives.userId, userId))
          .orderBy(desc(objectives.createdAt));
      } catch (error) {
        wrapDbError('mc.listObjectives', error);
      }
    },

    async findObjectiveById(userId, objectiveId) {
      try {
        const rows = await database
          .select()
          .from(objectives)
          .where(and(eq(objectives.id, objectiveId), eq(objectives.userId, userId)))
          .limit(1);
        return rows[0] ?? null;
      } catch (error) {
        wrapDbError('mc.findObjectiveById', error);
      }
    },

    async createObjective(userId, data) {
      try {
        return await database.transaction(async (tx) => {
          const rows = await tx
            .insert(objectives)
            .values({
              userId,
              title: data.title,
              description: data.description ?? '',
              missionId: data.missionId ?? null,
              skillId: data.skillId ?? null,
              status: data.status ?? 'NOT_STARTED',
              priority: data.priority ?? 'medium',
              estimatedMinutes: data.estimatedMinutes ?? 30,
              actualMinutes: data.actualMinutes ?? 0,
              dueDate: data.dueDate ?? null,
              notes: data.notes ?? '',
              completedAt: data.completedAt ?? null,
            })
            .returning();
          const created = rows[0];
          if (!created) throw new Error('Objective insert returned no row.');
          if (created.status === 'COMPLETED') {
            const now = created.completedAt ?? new Date();
            await awardObjectiveCompletionPointsInTx(tx, userId, created, now);
            await evaluateAndUnlockAchievementsInTx(tx, userId, now);
          }
          return created;
        });
      } catch (error) {
        wrapDbError('mc.createObjective', error);
      }
    },

    async updateObjective(userId, objectiveId, patch) {
      try {
        return await database.transaction(async (tx) => {
          const rows = await tx
            .update(objectives)
            .set({ ...patch, updatedAt: new Date() })
            .where(and(eq(objectives.id, objectiveId), eq(objectives.userId, userId)))
            .returning();
          const updated = rows[0] ?? null;
          if (updated && patch.status === 'COMPLETED') {
            const now = updated.completedAt ?? new Date();
            await awardObjectiveCompletionPointsInTx(tx, userId, updated, now);
            await evaluateAndUnlockAchievementsInTx(tx, userId, now);
          }
          return updated;
        });
      } catch (error) {
        wrapDbError('mc.updateObjective', error);
      }
    },

    async completeObjectiveTx(userId, objectiveId) {
      try {
        return await database.transaction(async (tx) => {
          const existingRows = await tx
            .select()
            .from(objectives)
            .where(and(eq(objectives.id, objectiveId), eq(objectives.userId, userId)))
            .limit(1);
          const existing = existingRows[0];
          if (!existing) return null;

          const now = new Date();
          const updatedRows = await tx
            .update(objectives)
            .set({
              status: 'COMPLETED',
              completedAt: existing.completedAt ?? now,
              updatedAt: now,
            })
            .where(and(eq(objectives.id, objectiveId), eq(objectives.userId, userId)))
            .returning();
          const updated = updatedRows[0]!;

          // Idempotent point award inside the same DB transaction
          const pointsAwarded = await awardObjectiveCompletionPointsInTx(tx, userId, updated, now);

          // Evaluate & persist newly unlocked achievements atomically inside the same transaction
          const achResult = await evaluateAndUnlockAchievementsInTx(tx, userId, now);

          const userRow = await tx
            .select({ pointsBalance: users.pointsBalance })
            .from(users)
            .where(eq(users.id, userId))
            .limit(1);
          const pointsBalance = userRow[0]?.pointsBalance ?? 0;

          return {
            objective: updated,
            pointsAwarded,
            pointsBalance,
            achievementsUnlocked: achResult.newlyUnlocked,
          };
        });
      } catch (error) {
        wrapDbError('mc.completeObjectiveTx', error);
      }
    },

    async reopenObjectiveTx(userId, objectiveId, nextStatus) {
      try {
        return await database.transaction(async (tx) => {
          const updatedRows = await tx
            .update(objectives)
            .set({
              status: nextStatus,
              completedAt: null,
              updatedAt: new Date(),
            })
            .where(and(eq(objectives.id, objectiveId), eq(objectives.userId, userId)))
            .returning();
          return updatedRows[0] ?? null;
        });
      } catch (error) {
        wrapDbError('mc.reopenObjectiveTx', error);
      }
    },

    async deleteObjectiveTx(userId, objectiveId) {
      try {
        return await database.transaction(async (tx) => {
          const existing = await tx
            .select({ id: objectives.id })
            .from(objectives)
            .where(and(eq(objectives.id, objectiveId), eq(objectives.userId, userId)))
            .limit(1);
          if (!existing[0]) return false;

          await tx
            .update(focusSessions)
            .set({ objectiveId: null })
            .where(and(eq(focusSessions.objectiveId, objectiveId), eq(focusSessions.userId, userId)));

          await tx
            .delete(objectives)
            .where(and(eq(objectives.id, objectiveId), eq(objectives.userId, userId)));
          return true;
        });
      } catch (error) {
        wrapDbError('mc.deleteObjectiveTx', error);
      }
    },
  };
}
