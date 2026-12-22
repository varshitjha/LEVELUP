import { and, desc, eq, isNotNull, sql } from 'drizzle-orm';
import { db, type Database } from '../../db/index.ts';
import { focusSessions, objectives, skills } from '../../db/schema.ts';
import { evaluateAndUnlockAchievementsInTx } from './achievement.repository.ts';

export interface FocusSessionRecord {
  id: string;
  userId: string;
  objectiveId: string | null;
  objectiveTitle: string | null;
  skillId: string | null;
  skillName: string | null;
  durationMinutes: number;
  startedAt: Date;
  completedAt: Date | null;
}

export interface CreateFocusSessionData {
  id?: string;
  objectiveId?: string | null;
  skillId?: string | null;
  startedAt: Date;
  completedAt: Date;
  durationMinutes: number;
}

export type CreateFocusSessionResult =
  | { status: 'created'; session: FocusSessionRecord }
  | { status: 'duplicate'; session: FocusSessionRecord }
  | { status: 'conflict' }
  | { status: 'objective_not_found' }
  | { status: 'skill_not_found' };

export interface FocusRepository {
  listByUser(userId: string, limit: number): Promise<FocusSessionRecord[]>;
  createIdempotent(userId: string, data: CreateFocusSessionData): Promise<CreateFocusSessionResult>;
}

async function fetchHydratedSession(
  executor: Pick<Database, 'select'>,
  userId: string,
  sessionId: string
): Promise<FocusSessionRecord | null> {
  const rows = await executor
    .select({
      id: focusSessions.id,
      userId: focusSessions.userId,
      objectiveId: focusSessions.objectiveId,
      objectiveTitle: objectives.title,
      objectiveSkillId: objectives.skillId,
      sessionSkillId: focusSessions.skillId,
      durationMinutes: focusSessions.durationMinutes,
      startedAt: focusSessions.startedAt,
      completedAt: focusSessions.completedAt,
    })
    .from(focusSessions)
    .leftJoin(
      objectives,
      and(eq(focusSessions.objectiveId, objectives.id), eq(objectives.userId, userId))
    )
    .where(and(eq(focusSessions.id, sessionId), eq(focusSessions.userId, userId)))
    .limit(1);

  const row = rows[0];
  if (!row) return null;

  const resolvedSkillId = row.sessionSkillId ?? row.objectiveSkillId ?? null;
  let skillName: string | null = null;
  if (resolvedSkillId) {
    const skillRows = await executor
      .select({ name: skills.name })
      .from(skills)
      .where(and(eq(skills.id, resolvedSkillId), eq(skills.userId, userId)))
      .limit(1);
    skillName = skillRows[0]?.name ?? null;
  }

  return {
    id: row.id,
    userId: row.userId,
    objectiveId: row.objectiveId,
    objectiveTitle: row.objectiveTitle ?? null,
    skillId: resolvedSkillId,
    skillName,
    durationMinutes: row.durationMinutes,
    startedAt: row.startedAt,
    completedAt: row.completedAt,
  };
}

export function createFocusRepository(database: Database = db): FocusRepository {
  return {
    async listByUser(userId: string, limit: number): Promise<FocusSessionRecord[]> {
      const rows = await database
        .select({
          id: focusSessions.id,
          userId: focusSessions.userId,
          objectiveId: focusSessions.objectiveId,
          objectiveTitle: objectives.title,
          objectiveSkillId: objectives.skillId,
          sessionSkillId: focusSessions.skillId,
          durationMinutes: focusSessions.durationMinutes,
          startedAt: focusSessions.startedAt,
          completedAt: focusSessions.completedAt,
        })
        .from(focusSessions)
        .leftJoin(
          objectives,
          and(eq(focusSessions.objectiveId, objectives.id), eq(objectives.userId, userId))
        )
        .where(and(eq(focusSessions.userId, userId), isNotNull(focusSessions.completedAt)))
        .orderBy(desc(focusSessions.completedAt), desc(focusSessions.startedAt))
        .limit(limit);

      if (rows.length === 0) return [];

      const userSkills = await database
        .select({ id: skills.id, name: skills.name })
        .from(skills)
        .where(eq(skills.userId, userId));
      const skillNameById = new Map(userSkills.map((s) => [s.id, s.name]));

      return rows.map((row) => {
        const resolvedSkillId = row.sessionSkillId ?? row.objectiveSkillId ?? null;
        return {
          id: row.id,
          userId: row.userId,
          objectiveId: row.objectiveId,
          objectiveTitle: row.objectiveTitle ?? null,
          skillId: resolvedSkillId,
          skillName: resolvedSkillId ? skillNameById.get(resolvedSkillId) ?? null : null,
          durationMinutes: row.durationMinutes,
          startedAt: row.startedAt,
          completedAt: row.completedAt,
        };
      });
    },

    async createIdempotent(
      userId: string,
      data: CreateFocusSessionData
    ): Promise<CreateFocusSessionResult> {
      return database.transaction(async (tx) => {
        // 1. Idempotency check if client supplied a UUID
        if (data.id) {
          const existingRows = await tx
            .select({ id: focusSessions.id, userId: focusSessions.userId })
            .from(focusSessions)
            .where(eq(focusSessions.id, data.id))
            .limit(1);

          const existing = existingRows[0];
          if (existing) {
            if (existing.userId !== userId) {
              return { status: 'conflict' };
            }
            const hydrated = await fetchHydratedSession(tx, userId, existing.id);
            if (hydrated) {
              return { status: 'duplicate', session: hydrated };
            }
          }
        }

        // 2. Validate objective ownership (if linked)
        let objectiveSkillId: string | null = null;
        if (data.objectiveId) {
          const objRows = await tx
            .select({ id: objectives.id, skillId: objectives.skillId })
            .from(objectives)
            .where(and(eq(objectives.id, data.objectiveId), eq(objectives.userId, userId)))
            .limit(1);
          const obj = objRows[0];
          if (!obj) {
            return { status: 'objective_not_found' };
          }
          objectiveSkillId = obj.skillId;
        }

        // 3. Resolve & validate skill ownership (direct skill overrides objective skill)
        const resolvedSkillId =
          data.skillId !== undefined ? data.skillId : objectiveSkillId;

        if (resolvedSkillId) {
          const skillRows = await tx
            .select({ id: skills.id })
            .from(skills)
            .where(and(eq(skills.id, resolvedSkillId), eq(skills.userId, userId)))
            .limit(1);
          if (!skillRows[0]) {
            return { status: 'skill_not_found' };
          }
        }

        // 4. Insert idempotently to guard against concurrent double-submits
        const insertedRows = await tx
          .insert(focusSessions)
          .values({
            ...(data.id ? { id: data.id } : {}),
            userId,
            objectiveId: data.objectiveId ?? null,
            skillId: resolvedSkillId ?? null,
            durationMinutes: data.durationMinutes,
            startedAt: data.startedAt,
            completedAt: data.completedAt,
          })
          .onConflictDoNothing({ target: focusSessions.id })
          .returning({ id: focusSessions.id });

        const inserted = insertedRows[0];
        if (!inserted && data.id) {
          const raced = await fetchHydratedSession(tx, userId, data.id);
          if (raced) {
            return { status: 'duplicate', session: raced };
          }
          return { status: 'conflict' };
        }

        // 5. Increment objective actualMinutes atomically without auto-completing it
        if (data.objectiveId) {
          await tx
            .update(objectives)
            .set({
              actualMinutes: sql`${objectives.actualMinutes} + ${data.durationMinutes}`,
              updatedAt: new Date(),
            })
            .where(and(eq(objectives.id, data.objectiveId), eq(objectives.userId, userId)));
        }

        // 6. Evaluate & persist focus achievements atomically (only on newly created sessions)
        await evaluateAndUnlockAchievementsInTx(tx, userId, data.completedAt);

        const hydrated = await fetchHydratedSession(tx, userId, inserted!.id);
        return { status: 'created', session: hydrated! };
      });
    },
  };
}
