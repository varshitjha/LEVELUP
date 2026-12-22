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
      const dup = [...skillsMap.values()].some(
        (s) => s.userId === userId && s.name.toLowerCase() === data.name.toLowerCase()
      );
      if (dup) throw new Error('UNIQUE_SKILL_CONFLICT');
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
      const achKey = `${userId}:first_objective`;
      if (!achievementRows.some((a) => a.userId === userId && a.achievementType === 'first_objective')) {
        achievementRows.push({
          id: randomUUID(),
          userId,
          achievementType: 'first_objective',
          unlockedAt: now,
        });
        if (!pointTxSet.has(`${achKey}:milestone`)) {
          pointTxSet.add(`${achKey}:milestone`);
          user.pointsBalance += 25;
          pointTxs.unshift({
            id: randomUUID(),
            userId,
            amount: 25,
            transactionType: 'milestone_complete',
            sourceId: 'first_objective',
            description: 'Unlocked achievement: First Objective',
            createdAt: now,
          });
        }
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

  return {
    userRepository,
    sessionRepository,
    missionControlRepository,
    dashboardRepository,
  };
}

function extractCookie(headers: string | string[] | undefined): string {
  const list = Array.isArray(headers) ? headers : headers ? [headers] : [];
  const line = list.find((c) => c.startsWith('levelup_session='));
  expect(line).toBeDefined();
  return line!.split(';')[0]!;
}

describe('Dashboard Overview API (Single Source of Truth)', () => {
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

  it('rejects unauthenticated requests with 401 and keeps unknown /api routes 404', async () => {
    const unauth = await request(app).get('/api/dashboard/overview');
    expect(unauth.status).toBe(401);

    const missing = await request(app).get('/api/does-not-exist');
    expect(missing.status).toBe(404);
  });

  it('rejects invalid query parameters with 400', async () => {
    const badDate = await request(app)
      .get('/api/dashboard/overview?today=2026-99-99')
      .set('Cookie', cookieA);
    expect(badDate.status).toBe(400);

    const badTz = await request(app)
      .get('/api/dashboard/overview?tzOffsetMinutes=9999')
      .set('Cookie', cookieA);
    expect(badTz.status).toBe(400);
  });

  it('returns honest empty state for a newly registered user with no records', async () => {
    const res = await request(app)
      .get('/api/dashboard/overview?today=2026-12-18&tzOffsetMinutes=0')
      .set('Cookie', cookieA);

    expect(res.status).toBe(200);
    const d = res.body.data;
    expect(d.user.name).toBe('User Alpha');
    expect(d.summary).toEqual({
      totalObjectives: 0,
      completedObjectives: 0,
      pendingObjectives: 0,
      overdueObjectives: 0,
      activeGoals: 0,
      totalGoals: 0,
      activeMissions: 0,
      totalMissions: 0,
      activeSkills: 0,
      totalPoints: 0,
    });
    expect(d.dailyProgress.total).toBe(0);
    expect(d.consistency.currentStreakDays).toBe(0);
    expect(d.weeklyFocus.hasData).toBe(false);
    expect(d.skillsOverview.averageProgressPercent).toBeNull();
    expect(d.todayObjectives).toEqual([]);
    expect(d.activeMissions).toEqual([]);
    expect(d.recentActivity).toEqual([]);
    expect(d.meta.source).toBe('postgresql');
    expect(d.meta.hasMilestonesTable).toBe(false);
  });

  it('synchronizes Mission Control create, complete (idempotent), and delete immediately with zero cross-user leakage', async () => {
    const today = new Date().toISOString().slice(0, 10);

    const goalRes = await request(app)
      .post('/api/goals')
      .set('Origin', origin)
      .set('Cookie', cookieA)
      .send({ title: 'Become Principal Engineer', status: 'IN_PROGRESS', priority: 'high' });
    expect(goalRes.status).toBe(201);
    const goalId = goalRes.body.data.goal.id;

    const missionRes = await request(app)
      .post('/api/missions')
      .set('Origin', origin)
      .set('Cookie', cookieA)
      .send({
        title: 'Distributed Systems Deep Dive',
        goalId,
        status: 'IN_PROGRESS',
        priority: 'high',
        dueDate: today,
      });
    expect(missionRes.status).toBe(201);
    const missionId = missionRes.body.data.mission.id;

    const skillRes = await request(app)
      .post('/api/skills')
      .set('Origin', origin)
      .set('Cookie', cookieA)
      .send({ name: 'Distributed Systems', category: 'Architecture' });
    expect(skillRes.status).toBe(201);
    const skillId = skillRes.body.data.skill.id;

    const objRes = await request(app)
      .post('/api/objectives')
      .set('Origin', origin)
      .set('Cookie', cookieA)
      .send({
        title: 'Implement Raft log replication',
        missionId,
        skillId,
        priority: 'high',
        estimatedMinutes: 60,
        dueDate: today,
      });
    expect(objRes.status).toBe(201);
    const objectiveId = objRes.body.data.objective.id;

    // Immediately reflected in User A overview
    const afterCreateA = await request(app)
      .get(`/api/dashboard/overview?today=${today}&tzOffsetMinutes=0`)
      .set('Cookie', cookieA);
    expect(afterCreateA.status).toBe(200);
    expect(afterCreateA.body.data.summary).toMatchObject({
      totalObjectives: 1,
      pendingObjectives: 1,
      completedObjectives: 0,
      activeGoals: 1,
      activeMissions: 1,
      activeSkills: 1,
      totalPoints: 0,
    });
    expect(afterCreateA.body.data.dailyProgress).toMatchObject({
      total: 1,
      completed: 0,
      percentage: 0,
    });
    expect(afterCreateA.body.data.activeMissions[0]).toMatchObject({
      id: missionId,
      progressPercent: 0,
      goalTitle: 'Become Principal Engineer',
    });
    expect(afterCreateA.body.data.skillsProgress[0]).toMatchObject({
      id: skillId,
      progressPercent: 0,
      hasData: true,
    });

    // Complete twice — idempotent points (high = 40 pts once)
    const done1 = await request(app)
      .post(`/api/objectives/${objectiveId}/complete`)
      .set('Origin', origin)
      .set('Cookie', cookieA);
    expect(done1.status).toBe(200);

    const done2 = await request(app)
      .post(`/api/objectives/${objectiveId}/complete`)
      .set('Origin', origin)
      .set('Cookie', cookieA);
    expect(done2.status).toBe(200);

    const afterCompleteA = await request(app)
      .get(`/api/dashboard/overview?today=${today}&tzOffsetMinutes=0`)
      .set('Cookie', cookieA);
    const d = afterCompleteA.body.data;
    expect(d.summary.totalPoints).toBe(65);
    expect(d.dailyProgress).toMatchObject({ total: 1, completed: 1, percentage: 100 });
    expect(d.consistency.currentStreakDays).toBe(1);
    expect(d.activeMissions[0].progressPercent).toBe(100);
    expect(d.skillsProgress[0].progressPercent).toBe(100);
    expect(d.skillsOverview.averageProgressPercent).toBe(100);
    const firstAch = d.achievements.find((a: { key: string }) => a.key === 'first_objective');
    expect(firstAch.unlocked).toBe(true);
    expect(firstAch.unlockedAt).toBeTruthy();
    expect(d.recentActivity.length).toBeGreaterThanOrEqual(3);

    // User B remains completely isolated
    const overviewB = await request(app)
      .get(`/api/dashboard/overview?today=${today}&tzOffsetMinutes=0`)
      .set('Cookie', cookieB);
    expect(overviewB.status).toBe(200);
    expect(overviewB.body.data.user.name).toBe('User Beta');
    expect(overviewB.body.data.summary).toMatchObject({
      totalObjectives: 0,
      activeGoals: 0,
      activeMissions: 0,
      activeSkills: 0,
      totalPoints: 0,
    });
    expect(overviewB.body.data.todayObjectives).toEqual([]);
    expect(overviewB.body.data.activeMissions).toEqual([]);
    expect(overviewB.body.data.skillsProgress).toEqual([]);
    expect(overviewB.body.data.recentActivity).toEqual([]);

    // Delete objective — updates mission progress and skill back to honest empty
    const delRes = await request(app)
      .delete(`/api/objectives/${objectiveId}`)
      .set('Origin', origin)
      .set('Cookie', cookieA);
    expect(delRes.status).toBe(200);

    const afterDeleteA = await request(app)
      .get(`/api/dashboard/overview?today=${today}&tzOffsetMinutes=0`)
      .set('Cookie', cookieA);
    expect(afterDeleteA.body.data.summary.totalObjectives).toBe(0);
    expect(afterDeleteA.body.data.activeMissions[0].progressPercent).toBe(0);
    expect(afterDeleteA.body.data.skillsProgress[0].progressPercent).toBeNull();
    expect(afterDeleteA.body.data.skillsOverview.averageProgressPercent).toBeNull();
  });
});
