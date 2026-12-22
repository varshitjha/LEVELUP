import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApiApp } from '../../src/server/app.ts';
import type { ServerConfig } from '../../src/server/config/env.ts';
import type {
  DashboardAchievementRow,
  DashboardFocusSessionInput,
  DashboardPointTxRow,
} from '../../src/server/lib/dashboard.ts';
import { OBJECTIVE_COMPLETION_POINTS } from '../../src/server/lib/progress.ts';
import type { DashboardRepository } from '../../src/server/repositories/dashboard.repository.ts';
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
import { createDashboardService } from '../../src/server/services/dashboard.service.ts';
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

function createSharedInMemoryState() {
  const usersById = new Map<string, AuthUserRecord>();
  const sessionsByHash = new Map<string, SessionRecord & { tokenHash: string }>();
  const goalsMap = new Map<string, GoalRow>();
  const missionsMap = new Map<string, MissionRow>();
  const skillsMap = new Map<string, SkillRow>();
  const objectivesMap = new Map<string, ObjectiveRow>();
  const focusSessions: Array<DashboardFocusSessionInput & { userId: string }> = [];
  const achievementRows: Array<DashboardAchievementRow & { userId: string }> = [];
  const pointTxs: Array<DashboardPointTxRow & { userId: string }> = [];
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
        pointTxs.unshift({
          id: randomUUID(),
          userId,
          amount: pointsAwarded,
          transactionType: 'task_complete',
          sourceId: objectiveId,
          description: `Completed objective: ${existing.title}`,
          createdAt: now,
        });
      }
      return { objective: updated, pointsAwarded, pointsBalance: user.pointsBalance };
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

  const dashboardRepository: DashboardRepository = {
    async getUserSnapshot(userId) {
      const user = usersById.get(userId);
      return {
        user: user
          ? {
              id: user.id,
              name: user.name,
              email: user.email,
              track: user.track,
              pointsBalance: user.pointsBalance,
            }
          : null,
        goals: [...goalsMap.values()].filter((g) => g.userId === userId),
        missions: [...missionsMap.values()].filter((m) => m.userId === userId),
        skills: [...skillsMap.values()].filter((s) => s.userId === userId),
        objectives: [...objectivesMap.values()].filter((o) => o.userId === userId),
        focusSessions: focusSessions.filter((f) => f.userId === userId),
        achievements: achievementRows.filter((a) => a.userId === userId),
        pointTransactions: pointTxs.filter((tx) => tx.userId === userId),
      };
    },
  };

  return { userRepository, sessionRepository, missionControlRepository, dashboardRepository };
}

function extractCookie(headers: string | string[] | undefined): string {
  const list = Array.isArray(headers) ? headers : headers ? [headers] : [];
  const line = list.find((c) => c.startsWith('levelup_session='));
  expect(line).toBeDefined();
  return line!.split(';')[0]!;
}

describe('Performance Intelligence API', () => {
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
    const state = createSharedInMemoryState();
    app = createApiApp({
      config,
      authService: createAuthService({
        userRepository: state.userRepository,
        sessionRepository: state.sessionRepository,
        sessionTtlMs: config.sessionTtlMs,
      }),
      missionControlService: createMissionControlService(state.missionControlRepository),
      dashboardService: createDashboardService(state.dashboardRepository),
    });

    const regA = await request(app).post('/api/auth/register').set('Origin', origin).send({
      name: 'User Alpha',
      email: 'alpha@levelup.test',
      password: 'Password123!',
    });
    expect(regA.status).toBe(201);
    cookieA = extractCookie(regA.headers['set-cookie']);

    const regB = await request(app).post('/api/auth/register').set('Origin', origin).send({
      name: 'User Beta',
      email: 'beta@levelup.test',
      password: 'Password123!',
    });
    expect(regB.status).toBe(201);
    cookieB = extractCookie(regB.headers['set-cookie']);
  });

  it('requires authentication and rejects invalid query params', async () => {
    const unauth = await request(app).get('/api/performance/analytics');
    expect(unauth.status).toBe(401);

    const badDays = await request(app)
      .get('/api/performance/analytics?days=10')
      .set('Cookie', cookieA);
    expect(badDays.status).toBe(400);

    const badDate = await request(app)
      .get('/api/performance/analytics?today=2026-02-31&days=7')
      .set('Cookie', cookieA);
    expect(badDate.status).toBe(400);
  });

  it('returns honest empty analytics for a fresh user', async () => {
    const res = await request(app)
      .get('/api/performance/analytics?today=2026-12-18&tzOffsetMinutes=0&days=14')
      .set('Cookie', cookieA);
    expect(res.status).toBe(200);
    expect(res.body.data.overview.overallCompletionPercent).toBeNull();
    expect(res.body.data.trends.hasActivity).toBeUndefined();
    expect(res.body.data.trends.totals.hasActivity).toBe(false);
    expect(res.body.data.skills.items).toEqual([]);
    expect(res.body.data.activity.timeline).toEqual([]);
  });

  it('matches /api/skills and /api/dashboard/overview calculations and enforces user isolation', async () => {
    const today = new Date().toISOString().slice(0, 10);

    const missionRes = await request(app)
      .post('/api/missions')
      .set('Origin', origin)
      .set('Cookie', cookieA)
      .send({ title: 'API Reliability', status: 'IN_PROGRESS', priority: 'high', dueDate: today });
    const missionId = missionRes.body.data.mission.id;

    const skillARes = await request(app)
      .post('/api/skills')
      .set('Origin', origin)
      .set('Cookie', cookieA)
      .send({ name: 'Testing', category: 'Backend' });
    const skillAId = skillARes.body.data.skill.id;

    const obj1 = await request(app)
      .post('/api/objectives')
      .set('Origin', origin)
      .set('Cookie', cookieA)
      .send({ title: 'Write integration tests', missionId, skillId: skillAId, dueDate: today });
    const obj2 = await request(app)
      .post('/api/objectives')
      .set('Origin', origin)
      .set('Cookie', cookieA)
      .send({ title: 'Add contract checks', missionId, skillId: skillAId, dueDate: today });
    await request(app)
      .post('/api/objectives')
      .set('Origin', origin)
      .set('Cookie', cookieA)
      .send({ title: 'Dropped task', missionId, skillId: skillAId, status: 'CANCELLED', dueDate: today });

    await request(app)
      .post(`/api/objectives/${obj1.body.data.objective.id}/complete`)
      .set('Origin', origin)
      .set('Cookie', cookieA);

    const [perfRes, skillsRes, overviewRes] = await Promise.all([
      request(app)
        .get(`/api/performance/analytics?today=${today}&tzOffsetMinutes=0&days=7`)
        .set('Cookie', cookieA),
      request(app).get('/api/skills').set('Cookie', cookieA),
      request(app)
        .get(`/api/dashboard/overview?today=${today}&tzOffsetMinutes=0`)
        .set('Cookie', cookieA),
    ]);

    expect(perfRes.status).toBe(200);
    const perf = perfRes.body.data;
    const skillFromApi = skillsRes.body.data.skills.find((s: { id: string }) => s.id === skillAId);
    const skillFromOverview = overviewRes.body.data.skillsProgress.find(
      (s: { id: string }) => s.id === skillAId
    );

    // Exact parity across all three endpoints (CANCELLED excluded -> 1/2 = 50%)
    expect(perf.skills.items[0].progressPercent).toBe(50);
    expect(skillFromApi.progressPercent).toBe(50);
    expect(skillFromOverview.progressPercent).toBe(50);
    expect(perf.overview).toMatchObject({
      totalObjectives: 2,
      completedObjectives: 1,
      pendingObjectives: 1,
      cancelledObjectives: 1,
      overallCompletionPercent: 50,
      totalMissions: 1,
      activeMissions: 1,
      completedMissions: 0,
    });
    expect(perf.skills.strongest[0].id).toBe(skillAId);
    expect(perf.skills.needsAttention[0].id).toBe(skillAId);
    expect(perf.activity.completedObjectives).toHaveLength(1);
    expect(perf.activity.completedObjectives[0].entityId).toBe(obj1.body.data.objective.id);

    // Complete second objective -> 100%, leaves needsAttention
    await request(app)
      .post(`/api/objectives/${obj2.body.data.objective.id}/complete`)
      .set('Origin', origin)
      .set('Cookie', cookieA);
    const perfDone = await request(app)
      .get(`/api/performance/analytics?today=${today}&tzOffsetMinutes=0&days=7`)
      .set('Cookie', cookieA);
    expect(perfDone.body.data.overview.overallCompletionPercent).toBe(100);
    expect(perfDone.body.data.skills.needsAttention).toEqual([]);

    // User B sees strictly zero records from User A
    const perfB = await request(app)
      .get(`/api/performance/analytics?today=${today}&tzOffsetMinutes=0&days=7`)
      .set('Cookie', cookieB);
    expect(perfB.status).toBe(200);
    expect(perfB.body.data.overview.totalObjectives).toBe(0);
    expect(perfB.body.data.overview.totalMissions).toBe(0);
    expect(perfB.body.data.skills.items).toEqual([]);
    expect(perfB.body.data.activity.timeline).toEqual([]);
  });
});
