import { and, count, desc, eq } from 'drizzle-orm';
import { db as defaultDb, type Database } from '../../db/index.ts';
import {
  achievements,
  focusSessions,
  goals,
  missions,
  objectives,
  skills,
  studyPlans,
  type StudyPlanItemRecord,
  type StudyPlanSkillFocusRecord,
} from '../../db/schema.ts';
import type { PlannerUserSnapshot } from '../lib/study-planner.ts';

export type StudyPlanStatus = 'DRAFT' | 'ACCEPTED';

export interface StoredStudyPlanRecord {
  id: string;
  userId: string;
  planDate: string;
  status: StudyPlanStatus;
  startTime: string;
  availableMinutes: number;
  includeBreaks: boolean;
  summary: string;
  items: StudyPlanItemRecord[];
  skillFocus: StudyPlanSkillFocusRecord[];
  createdAt: Date;
  updatedAt: Date;
  acceptedAt: Date | null;
}

export interface UpsertStudyPlanInput {
  userId: string;
  planDate: string;
  startTime: string;
  availableMinutes: number;
  includeBreaks: boolean;
  summary: string;
  items: StudyPlanItemRecord[];
  skillFocus: StudyPlanSkillFocusRecord[];
}

export interface UpdateStudyPlanRecordPatch {
  items?: StudyPlanItemRecord[];
  status?: StudyPlanStatus;
  acceptedAt?: Date | null;
  summary?: string;
}

export interface StudyPlannerRepository {
  getUserSnapshot(userId: string): Promise<PlannerUserSnapshot>;
  listByUser(userId: string, limit?: number): Promise<StoredStudyPlanRecord[]>;
  findByDate(userId: string, planDate: string): Promise<StoredStudyPlanRecord | null>;
  findById(userId: string, id: string): Promise<StoredStudyPlanRecord | null>;
  upsertDraftByDate(input: UpsertStudyPlanInput): Promise<StoredStudyPlanRecord>;
  updateById(
    userId: string,
    id: string,
    patch: UpdateStudyPlanRecordPatch
  ): Promise<StoredStudyPlanRecord | null>;
  deleteById(userId: string, id: string): Promise<boolean>;
}

function mapRow(row: typeof studyPlans.$inferSelect): StoredStudyPlanRecord {
  return {
    id: row.id,
    userId: row.userId,
    planDate: row.planDate,
    status: row.status,
    startTime: row.startTime,
    availableMinutes: row.availableMinutes,
    includeBreaks: row.includeBreaks,
    summary: row.summary,
    items: Array.isArray(row.items) ? row.items : [],
    skillFocus: Array.isArray(row.skillFocus) ? row.skillFocus : [],
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    acceptedAt: row.acceptedAt,
  };
}

export function createStudyPlannerRepository(db: Database = defaultDb): StudyPlannerRepository {
  return {
    async getUserSnapshot(userId: string): Promise<PlannerUserSnapshot> {
      const [goalRows, missionRows, skillRows, objectiveRows, focusRows, achCountRows] =
        await Promise.all([
          db
            .select({
              id: goals.id,
              title: goals.title,
              status: goals.status,
              priority: goals.priority,
              targetDate: goals.targetDate,
            })
            .from(goals)
            .where(eq(goals.userId, userId)),
          db
            .select({
              id: missions.id,
              goalId: missions.goalId,
              title: missions.title,
              status: missions.status,
              priority: missions.priority,
              dueDate: missions.dueDate,
            })
            .from(missions)
            .where(eq(missions.userId, userId)),
          db
            .select({
              id: skills.id,
              name: skills.name,
              category: skills.category,
            })
            .from(skills)
            .where(eq(skills.userId, userId)),
          db
            .select({
              id: objectives.id,
              missionId: objectives.missionId,
              skillId: objectives.skillId,
              title: objectives.title,
              status: objectives.status,
              priority: objectives.priority,
              estimatedMinutes: objectives.estimatedMinutes,
              actualMinutes: objectives.actualMinutes,
              dueDate: objectives.dueDate,
            })
            .from(objectives)
            .where(eq(objectives.userId, userId)),
          db
            .select({
              durationMinutes: focusSessions.durationMinutes,
              startedAt: focusSessions.startedAt,
              completedAt: focusSessions.completedAt,
            })
            .from(focusSessions)
            .where(eq(focusSessions.userId, userId)),
          db
            .select({ value: count() })
            .from(achievements)
            .where(eq(achievements.userId, userId)),
        ]);

      return {
        goals: goalRows,
        missions: missionRows,
        skills: skillRows,
        objectives: objectiveRows,
        focusSessions: focusRows,
        unlockedAchievementsCount: Number(achCountRows[0]?.value ?? 0),
      };
    },

    async listByUser(userId: string, limit = 14): Promise<StoredStudyPlanRecord[]> {
      const rows = await db
        .select()
        .from(studyPlans)
        .where(eq(studyPlans.userId, userId))
        .orderBy(desc(studyPlans.planDate), desc(studyPlans.updatedAt))
        .limit(limit);
      return rows.map(mapRow);
    },

    async findByDate(userId: string, planDate: string): Promise<StoredStudyPlanRecord | null> {
      const [row] = await db
        .select()
        .from(studyPlans)
        .where(and(eq(studyPlans.userId, userId), eq(studyPlans.planDate, planDate)))
        .limit(1);
      return row ? mapRow(row) : null;
    },

    async findById(userId: string, id: string): Promise<StoredStudyPlanRecord | null> {
      const [row] = await db
        .select()
        .from(studyPlans)
        .where(and(eq(studyPlans.userId, userId), eq(studyPlans.id, id)))
        .limit(1);
      return row ? mapRow(row) : null;
    },

    async upsertDraftByDate(input: UpsertStudyPlanInput): Promise<StoredStudyPlanRecord> {
      const now = new Date();
      const [row] = await db
        .insert(studyPlans)
        .values({
          userId: input.userId,
          planDate: input.planDate,
          status: 'DRAFT',
          startTime: input.startTime,
          availableMinutes: input.availableMinutes,
          includeBreaks: input.includeBreaks,
          summary: input.summary,
          items: input.items,
          skillFocus: input.skillFocus,
          createdAt: now,
          updatedAt: now,
          acceptedAt: null,
        })
        .onConflictDoUpdate({
          target: [studyPlans.userId, studyPlans.planDate],
          set: {
            status: 'DRAFT',
            startTime: input.startTime,
            availableMinutes: input.availableMinutes,
            includeBreaks: input.includeBreaks,
            summary: input.summary,
            items: input.items,
            skillFocus: input.skillFocus,
            updatedAt: now,
            acceptedAt: null,
          },
        })
        .returning();

      return mapRow(row!);
    },

    async updateById(
      userId: string,
      id: string,
      patch: UpdateStudyPlanRecordPatch
    ): Promise<StoredStudyPlanRecord | null> {
      const setFields: Partial<typeof studyPlans.$inferInsert> = {
        updatedAt: new Date(),
      };
      if (patch.items !== undefined) setFields.items = patch.items;
      if (patch.status !== undefined) setFields.status = patch.status;
      if (patch.acceptedAt !== undefined) setFields.acceptedAt = patch.acceptedAt;
      if (patch.summary !== undefined) setFields.summary = patch.summary;

      const [row] = await db
        .update(studyPlans)
        .set(setFields)
        .where(and(eq(studyPlans.userId, userId), eq(studyPlans.id, id)))
        .returning();
      return row ? mapRow(row) : null;
    },

    async deleteById(userId: string, id: string): Promise<boolean> {
      const deleted = await db
        .delete(studyPlans)
        .where(and(eq(studyPlans.userId, userId), eq(studyPlans.id, id)))
        .returning({ id: studyPlans.id });
      return deleted.length > 0;
    },
  };
}
