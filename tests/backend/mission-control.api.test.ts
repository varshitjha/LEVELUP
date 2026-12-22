import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApiApp } from '../../src/server/app.ts';
import type { ServerConfig } from '../../src/server/config/env.ts';
import { OBJECTIVE_COMPLETION_POINTS } from '../../src/server/lib/progress.ts';
import type {
  GoalRow,
  MissionControlRepository,
  MissionRow,
  ObjectiveRow,
  SkillRow,
} from '../../src/server/repositories/mission-control.repository.ts';
import type {
  CreateSessionInput,
  SessionRecord,
  SessionRepository,
} from '../../src/server/repositories/session.repository.ts';
import type {
  AuthUserRecord,
  CreateUserInput,
  UpsertFirebaseUserInput,
  UserRepository,
} from '../../src/server/repositories/user.repository.ts';
import { createAuthService } from '../../src/server/services/auth.service.ts';
import { createMissionControlService } from '../../src/server/services/mission-control.service.ts';
import type { PublicUser } from '../../src/server/types/api.ts';

function toPublicUser(row: AuthUserRecord): PublicUser {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    track: row.track,
    pointsBalance: row.pointsBalance,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function createInMemoryState() {
  const usersById = new Map<string, AuthUserRecord>();
  const sessionsByHash = new Map<string, SessionRecord & { tokenHash: string }>();
  const goalsMap = new Map<string, GoalRow>();
  const missionsMap = new Map<string, MissionRow>();
  const skillsMap = new Map<string, SkillRow>();
  const objectivesMap = new Map<string, ObjectiveRow>();
  const pointTxSet = new Set<string>();

  const userRepository: UserRepository = {
    async findPublicById(id) {
      const row = usersById.get(id);
      return row ? toPublicUser(row) : null;
    },
    async findPublicByEmail(email) {
      const row = [...usersById.values()].find((u) => u.email === email);
      return row ? toPublicUser(row) : null;
    },
    async findAuthByEmail(email) {
      const row = [...usersById.values()].find((u) => u.email === email);
      return row ? { ...row } : null;
    },
    async create(input: CreateUserInput) {
      if ([...usersById.values()].some((u) => u.email === input.email)) {
        throw new Error('UNIQUE_EMAIL_CONFLICT');
      }
      const now = new Date().toISOString();
      const row: AuthUserRecord = {
        id: randomUUID(),
        name: input.name,
        email: input.email,
        passwordHash: input.passwordHash,
        track: input.track ?? 'Software Engineering',
        pointsBalance: 0,
        createdAt: now,
        updatedAt: now,
      };
      usersById.set(row.id, row);
      return toPublicUser(row);
    },
    async upsertFirebaseUser(input: UpsertFirebaseUserInput) {
      const now = new Date().toISOString();
      const row: AuthUserRecord = {
        id: randomUUID(),
        name: input.name,
        email: input.email,
        passwordHash: null,
        track: 'Software Engineering',
        pointsBalance: 0,
        createdAt: now,
        updatedAt: now,
      };
      usersById.set(row.id, row);
      return toPublicUser(row);
    },
  };

  const sessionRepository: SessionRepository = {
    async create(input: CreateSessionInput) {
      const rec = {
        id: randomUUID(),
        tokenHash: input.tokenHash,
        userId: input.userId,
        expiresAt: input.expiresAt,
        createdAt: new Date(),
      };
      sessionsByHash.set(input.tokenHash, rec);
      return { id: rec.id, userId: rec.userId, expiresAt: rec.expiresAt, createdAt: rec.createdAt };
    },
    async findValidByTokenHash(tokenHash, now = new Date()) {
      const rec = sessionsByHash.get(tokenHash);
      if (!rec || rec.expiresAt.getTime() <= now.getTime()) return null;
      return { id: rec.id, userId: rec.userId, expiresAt: rec.expiresAt, createdAt: rec.createdAt };
    },
    async deleteByTokenHash(tokenHash) {
      sessionsByHash.delete(tokenHash);
    },
    async deleteById(id) {
      for (const [k, v] of sessionsByHash) {
        if (v.id === id) sessionsByHash.delete(k);
      }
    },
    async deleteExpired(now = new Date()) {
      let c = 0;
      for (const [k, v] of sessionsByHash) {
        if (v.expiresAt.getTime() < now.getTime()) {
          sessionsByHash.delete(k);
          c++;
        }
      }
      return c;
    },
  };

  const missionControlRepository: MissionControlRepository = {
    async getUserPointsBalance(userId) {
      return usersById.get(userId)?.pointsBalance ?? 0;
    },

    async listGoals(userId) {
      return [...goalsMap.values()].filter((g) => g.userId === userId);
    },
    async findGoalById(userId, goalId) {
      const g = goalsMap.get(goalId);
      return g && g.userId === userId ? g : null;
    },
    async createGoal(userId, data) {
      const now = new Date();
      const row: GoalRow = {
        id: randomUUID(),
        userId,
        title: data.title,
        description: data.description ?? '',
        status: data.status ?? 'NOT_STARTED',
        priority: data.priority ?? 'medium',
        targetDate: data.targetDate ?? null,
        createdAt: now,
        updatedAt: now,
      };
      goalsMap.set(row.id, row);
      return row;
    },
    async updateGoal(userId, goalId, patch) {
      const existing = goalsMap.get(goalId);
      if (!existing || existing.userId !== userId) return null;
      const updated: GoalRow = { ...existing, ...patch, updatedAt: new Date() };
      goalsMap.set(goalId, updated);
      return updated;
    },
    async deleteGoalIfNoMissions(userId, goalId) {
      const existing = goalsMap.get(goalId);
      if (!existing || existing.userId !== userId) return { status: 'not_found' };
      const count = [...missionsMap.values()].filter(
        (m) => m.userId === userId && m.goalId === goalId
      ).length;
      if (count > 0) return { status: 'has_dependents', dependentCount: count };
      goalsMap.delete(goalId);
      return { status: 'deleted' };
    },

    async listMissions(userId) {
      return [...missionsMap.values()].filter((m) => m.userId === userId);
    },
    async findMissionById(userId, missionId) {
      const m = missionsMap.get(missionId);
      return m && m.userId === userId ? m : null;
    },
    async createMission(userId, data) {
      const now = new Date();
      const row: MissionRow = {
        id: randomUUID(),
        userId,
        goalId: data.goalId ?? null,
        title: data.title,
        description: data.description ?? '',
        status: data.status ?? 'NOT_STARTED',
        priority: data.priority ?? 'medium',
        startDate: data.startDate ?? null,
        dueDate: data.dueDate ?? null,
        createdAt: now,
        updatedAt: now,
      };
      missionsMap.set(row.id, row);
      return row;
    },
    async updateMission(userId, missionId, patch) {
      const existing = missionsMap.get(missionId);
      if (!existing || existing.userId !== userId) return null;
      const updated: MissionRow = { ...existing, ...patch, updatedAt: new Date() };
      missionsMap.set(missionId, updated);
      return updated;
    },
    async deleteMissionIfNoObjectives(userId, missionId) {
      const existing = missionsMap.get(missionId);
      if (!existing || existing.userId !== userId) return { status: 'not_found' };
      const count = [...objectivesMap.values()].filter(
        (o) => o.userId === userId && o.missionId === missionId
      ).length;
      if (count > 0) return { status: 'has_dependents', dependentCount: count };
      missionsMap.delete(missionId);
      return { status: 'deleted' };
    },

    async listSkills(userId) {
      return [...skillsMap.values()].filter((s) => s.userId === userId);
    },
    async findSkillById(userId, skillId) {
      const s = skillsMap.get(skillId);
      return s && s.userId === userId ? s : null;
    },
    async createSkill(userId, data) {
      const duplicate = [...skillsMap.values()].some(
        (s) => s.userId === userId && s.name.toLowerCase() === data.name.toLowerCase()
      );
      if (duplicate) throw new Error('UNIQUE_SKILL_CONFLICT');
      const now = new Date();
      const row: SkillRow = {
        id: randomUUID(),
        userId,
        name: data.name,
        category: data.category,
        description: data.description ?? '',
        createdAt: now,
        updatedAt: now,
      };
      skillsMap.set(row.id, row);
      return row;
    },
    async updateSkill(userId, skillId, patch) {
      const existing = skillsMap.get(skillId);
      if (!existing || existing.userId !== userId) return null;
      if (patch.name) {
        const duplicate = [...skillsMap.values()].some(
          (s) =>
            s.userId === userId &&
            s.id !== skillId &&
            s.name.toLowerCase() === patch.name!.toLowerCase()
        );
        if (duplicate) throw new Error('UNIQUE_SKILL_CONFLICT');
      }
      const updated: SkillRow = { ...existing, ...patch, updatedAt: new Date() };
      skillsMap.set(skillId, updated);
      return updated;
    },
    async deleteSkillAndUnlink(userId, skillId) {
      const existing = skillsMap.get(skillId);
      if (!existing || existing.userId !== userId) {
        return { status: 'not_found', unlinkedObjectives: 0 };
      }
      let unlinked = 0;
      for (const [id, obj] of objectivesMap) {
        if (obj.userId === userId && obj.skillId === skillId) {
          objectivesMap.set(id, { ...obj, skillId: null, updatedAt: new Date() });
          unlinked++;
        }
      }
      skillsMap.delete(skillId);
      return { status: 'deleted', unlinkedObjectives: unlinked };
    },

    async listObjectives(userId) {
      return [...objectivesMap.values()].filter((o) => o.userId === userId);
    },
    async findObjectiveById(userId, objectiveId) {
      const o = objectivesMap.get(objectiveId);
      return o && o.userId === userId ? o : null;
    },
    async createObjective(userId, data) {
      const now = new Date();
      const row: ObjectiveRow = {
        id: randomUUID(),
        userId,
        missionId: data.missionId ?? null,
        skillId: data.skillId ?? null,
        title: data.title,
        description: data.description ?? '',
        status: data.status ?? 'NOT_STARTED',
        priority: data.priority ?? 'medium',
        estimatedMinutes: data.estimatedMinutes ?? 30,
        actualMinutes: data.actualMinutes ?? 0,
        dueDate: data.dueDate ?? null,
        notes: data.notes ?? '',
        completedAt: data.completedAt ?? null,
        createdAt: now,
        updatedAt: now,
      };
      objectivesMap.set(row.id, row);
      return row;
    },
    async updateObjective(userId, objectiveId, patch) {
      const existing = objectivesMap.get(objectiveId);
      if (!existing || existing.userId !== userId) return null;
      const updated: ObjectiveRow = { ...existing, ...patch, updatedAt: new Date() };
      objectivesMap.set(objectiveId, updated);
      return updated;
    },
    async completeObjectiveTx(userId, objectiveId) {
      const existing = objectivesMap.get(objectiveId);
      if (!existing || existing.userId !== userId) return null;
      const now = new Date();
      const updated: ObjectiveRow = {
        ...existing,
        status: 'COMPLETED',
        completedAt: existing.completedAt ?? now,
        updatedAt: now,
      };
      objectivesMap.set(objectiveId, updated);

      const awardKey = `${userId}:task_complete:${objectiveId}`;
      const user = usersById.get(userId)!;
      let pointsAwarded = 0;
      if (!pointTxSet.has(awardKey)) {
        pointTxSet.add(awardKey);
        pointsAwarded = OBJECTIVE_COMPLETION_POINTS[existing.priority];
        user.pointsBalance += pointsAwarded;
      }
      return {
        objective: updated,
        pointsAwarded,
        pointsBalance: user.pointsBalance,
      };
    },
    async reopenObjectiveTx(userId, objectiveId, nextStatus) {
      const existing = objectivesMap.get(objectiveId);
      if (!existing || existing.userId !== userId) return null;
      const updated: ObjectiveRow = {
        ...existing,
        status: nextStatus,
        completedAt: null,
        updatedAt: new Date(),
      };
      objectivesMap.set(objectiveId, updated);
      return updated;
    },
    async deleteObjectiveTx(userId, objectiveId) {
      const existing = objectivesMap.get(objectiveId);
      if (!existing || existing.userId !== userId) return false;
      objectivesMap.delete(objectiveId);
      return true;
    },
  };

  return { userRepository, sessionRepository, missionControlRepository };
}

function extractCookie(headers: string | string[] | undefined): string {
  const list = Array.isArray(headers) ? headers : headers ? [headers] : [];
  const line = list.find((c) => c.startsWith('levelup_session='));
  expect(line).toBeDefined();
  return line!.split(';')[0]!;
}

describe('Phase 2B Mission Control API', () => {
  const origin = 'http://localhost:3000';
  let app: ReturnType<typeof createApiApp>;
  let cookieA: string;
  let cookieB: string;

  beforeEach(async () => {
    const config: ServerConfig = {
      port: 3000,
      nodeEnv: 'test',
      isProduction: false,
      sessionCookieName: 'levelup_session',
      sessionTtlMs: 60 * 60 * 1000,
      corsAllowedOrigins: [origin],
      loginRateLimitMax: 20,
      loginRateLimitWindowMs: 60 * 1000,
    };
    const state = createInMemoryState();
    app = createApiApp({
      config,
      authService: createAuthService({
        userRepository: state.userRepository,
        sessionRepository: state.sessionRepository,
        sessionTtlMs: config.sessionTtlMs,
      }),
      missionControlService: createMissionControlService(state.missionControlRepository),
    });

    const regA = await request(app).post('/api/auth/register').set('Origin', origin).send({
      name: 'User One',
      email: 'one@example.com',
      password: 'Password123A',
    });
    cookieA = extractCookie(regA.headers['set-cookie']);

    const regB = await request(app).post('/api/auth/register').set('Origin', origin).send({
      name: 'User Two',
      email: 'two@example.com',
      password: 'Password123B',
    });
    cookieB = extractCookie(regB.headers['set-cookie']);
  });

  it('rejects unauthenticated requests to all Mission Control endpoints with 401 and keeps 404 for unknown routes', async () => {
    const endpoints = [
      '/api/mission-control/summary',
      '/api/goals',
      '/api/missions',
      '/api/skills',
      '/api/objectives',
    ];
    for (const url of endpoints) {
      const res = await request(app).get(url);
      expect(res.status).toBe(401);
    }

    const unknown = await request(app).get('/api/does-not-exist');
    expect(unknown.status).toBe(404);
    expect(unknown.body.error.code).toBe('NOT_FOUND');
  });

  it('supports full CRUD lineage, progress rollups, filtering, and sorting', async () => {
    const goalRes = await request(app)
      .post('/api/goals')
      .set('Origin', origin)
      .set('Cookie', [cookieA])
      .send({
        title: 'Become interview-ready for SDE',
        description: 'Master algorithms and system design',
        status: 'IN_PROGRESS',
        priority: 'critical',
        targetDate: '2027-06-01',
      });
    expect(goalRes.status).toBe(201);
    const goalId = goalRes.body.data.goal.id as string;

    const missionRes = await request(app)
      .post('/api/missions')
      .set('Origin', origin)
      .set('Cookie', [cookieA])
      .send({
        title: 'Complete Striver 180',
        goalId,
        status: 'IN_PROGRESS',
        priority: 'high',
        startDate: '2026-01-01',
        dueDate: '2026-04-01',
      });
    expect(missionRes.status).toBe(201);
    const missionId = missionRes.body.data.mission.id as string;

    const skillRes = await request(app)
      .post('/api/skills')
      .set('Origin', origin)
      .set('Cookie', [cookieA])
      .send({
        name: 'Data Structures',
        category: 'Data Structures',
        description: 'Trees, graphs, dynamic programming',
      });
    expect(skillRes.status).toBe(201);
    const skillId = skillRes.body.data.skill.id as string;

    // Duplicate skill name rejected with 409
    const dupSkill = await request(app)
      .post('/api/skills')
      .set('Origin', origin)
      .set('Cookie', [cookieA])
      .send({ name: 'data structures', category: 'Programming' });
    expect(dupSkill.status).toBe(409);
    expect(dupSkill.body.error.code).toBe('SKILL_EXISTS');

    const obj1Res = await request(app)
      .post('/api/objectives')
      .set('Origin', origin)
      .set('Cookie', [cookieA])
      .send({
        title: 'Solve two binary search problems',
        missionId,
        skillId,
        priority: 'high',
        estimatedMinutes: 60,
        dueDate: '2025-01-01',
      });
    expect(obj1Res.status).toBe(201);
    const obj1Id = obj1Res.body.data.objective.id as string;
    expect(obj1Res.body.data.objective.goalId).toBe(goalId);

    const obj2Res = await request(app)
      .post('/api/objectives')
      .set('Origin', origin)
      .set('Cookie', [cookieA])
      .send({
        title: 'Write BFS shortest path template',
        missionId,
        skillId,
        priority: 'low',
        estimatedMinutes: 30,
      });
    expect(obj2Res.status).toBe(201);

    // Search & filter
    const searchRes = await request(app)
      .get('/api/objectives?search=binary&priority=high')
      .set('Cookie', [cookieA]);
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.objectives).toHaveLength(1);
    expect(searchRes.body.data.objectives[0].id).toBe(obj1Id);

    // Sort by priority desc
    const sorted = await request(app)
      .get('/api/objectives?sort=priority&order=desc')
      .set('Cookie', [cookieA]);
    expect(sorted.body.data.objectives[0].priority).toBe('high');
    expect(sorted.body.data.objectives[1].priority).toBe('low');

    // Summary reflects overdue objective before completion
    const summaryBefore = await request(app)
      .get('/api/mission-control/summary')
      .set('Cookie', [cookieA]);
    expect(summaryBefore.status).toBe(200);
    expect(summaryBefore.body.data.objectives.overdue).toBe(1);
    expect(summaryBefore.body.data.objectives.completionPercent).toBe(0);

    // Complete objective twice -> idempotent points award (high = 40 pts once)
    const complete1 = await request(app)
      .post(`/api/objectives/${obj1Id}/complete`)
      .set('Origin', origin)
      .set('Cookie', [cookieA]);
    expect(complete1.status).toBe(200);
    expect(complete1.body.data.pointsAwarded).toBe(40);
    expect(complete1.body.data.pointsBalance).toBe(40);

    const complete2 = await request(app)
      .post(`/api/objectives/${obj1Id}/complete`)
      .set('Origin', origin)
      .set('Cookie', [cookieA]);
    expect(complete2.status).toBe(200);
    expect(complete2.body.data.pointsAwarded).toBe(0);
    expect(complete2.body.data.pointsBalance).toBe(40);

    // Reopen then complete again -> still idempotent (no double award)
    const reopen = await request(app)
      .post(`/api/objectives/${obj1Id}/reopen`)
      .set('Origin', origin)
      .set('Cookie', [cookieA])
      .send({ status: 'IN_PROGRESS' });
    expect(reopen.status).toBe(200);
    expect(reopen.body.data.objective.status).toBe('IN_PROGRESS');

    const complete3 = await request(app)
      .post(`/api/objectives/${obj1Id}/complete`)
      .set('Origin', origin)
      .set('Cookie', [cookieA]);
    expect(complete3.body.data.pointsAwarded).toBe(0);
    expect(complete3.body.data.pointsBalance).toBe(40);

    // Mission and Goal progress rollup = 50% (1 of 2 objectives completed)
    const goalDetail = await request(app).get(`/api/goals/${goalId}`).set('Cookie', [cookieA]);
    expect(goalDetail.body.data.goal.progress.completionPercent).toBe(50);
    expect(goalDetail.body.data.goal.missions[0].progress.completionPercent).toBe(50);

    // Update objective notes and actual minutes
    const patchObj = await request(app)
      .patch(`/api/objectives/${obj1Id}`)
      .set('Origin', origin)
      .set('Cookie', [cookieA])
      .send({ notes: 'Reviewed monotonic predicate edge cases', actualMinutes: 55 });
    expect(patchObj.status).toBe(200);
    expect(patchObj.body.data.objective.actualMinutes).toBe(55);
  });

  it('enforces safe deletion policies (409 on linked goals/missions, unlink on skill delete)', async () => {
    const g = await request(app).post('/api/goals').set('Origin', origin).set('Cookie', [cookieA]).send({ title: 'Goal A' });
    const goalId = g.body.data.goal.id as string;

    const m = await request(app)
      .post('/api/missions')
      .set('Origin', origin)
      .set('Cookie', [cookieA])
      .send({ title: 'Mission A', goalId });
    const missionId = m.body.data.mission.id as string;

    const s = await request(app)
      .post('/api/skills')
      .set('Origin', origin)
      .set('Cookie', [cookieA])
      .send({ name: 'PostgreSQL', category: 'Database Engineering' });
    const skillId = s.body.data.skill.id as string;

    const o = await request(app)
      .post('/api/objectives')
      .set('Origin', origin)
      .set('Cookie', [cookieA])
      .send({ title: 'Tune composite index', missionId, skillId });
    const objectiveId = o.body.data.objective.id as string;

    // Goal cannot be deleted while mission exists
    const delGoalFail = await request(app)
      .delete(`/api/goals/${goalId}`)
      .set('Origin', origin)
      .set('Cookie', [cookieA]);
    expect(delGoalFail.status).toBe(409);
    expect(delGoalFail.body.error.code).toBe('GOAL_HAS_MISSIONS');

    // Mission cannot be deleted while objective exists
    const delMissionFail = await request(app)
      .delete(`/api/missions/${missionId}`)
      .set('Origin', origin)
      .set('Cookie', [cookieA]);
    expect(delMissionFail.status).toBe(409);
    expect(delMissionFail.body.error.code).toBe('MISSION_HAS_OBJECTIVES');

    // Skill deletion unlinks objectives safely
    const delSkill = await request(app)
      .delete(`/api/skills/${skillId}`)
      .set('Origin', origin)
      .set('Cookie', [cookieA]);
    expect(delSkill.status).toBe(200);
    expect(delSkill.body.data.unlinkedObjectives).toBe(1);

    const objAfter = await request(app).get(`/api/objectives/${objectiveId}`).set('Cookie', [cookieA]);
    expect(objAfter.body.data.objective.skillId).toBeNull();

    // Reverse-order deletion now succeeds
    expect(
      (await request(app).delete(`/api/objectives/${objectiveId}`).set('Origin', origin).set('Cookie', [cookieA])).status
    ).toBe(200);
    expect(
      (await request(app).delete(`/api/missions/${missionId}`).set('Origin', origin).set('Cookie', [cookieA])).status
    ).toBe(200);
    expect(
      (await request(app).delete(`/api/goals/${goalId}`).set('Origin', origin).set('Cookie', [cookieA])).status
    ).toBe(200);
  });

  it('strictly isolates user records and prevents cross-user FK linking', async () => {
    const gA = await request(app).post('/api/goals').set('Origin', origin).set('Cookie', [cookieA]).send({ title: 'Private Goal A' });
    const goalIdA = gA.body.data.goal.id as string;

    const mA = await request(app)
      .post('/api/missions')
      .set('Origin', origin)
      .set('Cookie', [cookieA])
      .send({ title: 'Private Mission A', goalId: goalIdA });
    const missionIdA = mA.body.data.mission.id as string;

    // User B cannot read, edit, or delete User A's goal
    expect((await request(app).get(`/api/goals/${goalIdA}`).set('Cookie', [cookieB])).status).toBe(404);
    expect(
      (await request(app).patch(`/api/goals/${goalIdA}`).set('Origin', origin).set('Cookie', [cookieB]).send({ title: 'Hijack' })).status
    ).toBe(404);
    expect(
      (await request(app).delete(`/api/goals/${goalIdA}`).set('Origin', origin).set('Cookie', [cookieB])).status
    ).toBe(404);

    // User B cannot link a mission to User A's goal
    const hijackMission = await request(app)
      .post('/api/missions')
      .set('Origin', origin)
      .set('Cookie', [cookieB])
      .send({ title: 'Sneaky Mission', goalId: goalIdA });
    expect(hijackMission.status).toBe(404);
    expect(hijackMission.body.error.code).toBe('GOAL_NOT_FOUND');

    // User B cannot link an objective to User A's mission
    const hijackObj = await request(app)
      .post('/api/objectives')
      .set('Origin', origin)
      .set('Cookie', [cookieB])
      .send({ title: 'Sneaky Objective', missionId: missionIdA });
    expect(hijackObj.status).toBe(404);
    expect(hijackObj.body.error.code).toBe('MISSION_NOT_FOUND');

    // User B list endpoints are empty
    const listB = await request(app).get('/api/goals').set('Cookie', [cookieB]);
    expect(listB.body.data.goals).toEqual([]);
  });

  it('validates payloads and date ranges with structured 400 errors', async () => {
    const badGoal = await request(app)
      .post('/api/goals')
      .set('Origin', origin)
      .set('Cookie', [cookieA])
      .send({ title: 'X' });
    expect(badGoal.status).toBe(400);
    expect(badGoal.body.error.code).toBe('VALIDATION_ERROR');

    const badDates = await request(app)
      .post('/api/missions')
      .set('Origin', origin)
      .set('Cookie', [cookieA])
      .send({ title: 'Inverted Dates', startDate: '2026-05-10', dueDate: '2026-05-01' });
    expect(badDates.status).toBe(400);

    const badUuid = await request(app).get('/api/goals/not-a-uuid').set('Cookie', [cookieA]);
    expect(badUuid.status).toBe(400);
  });
});
