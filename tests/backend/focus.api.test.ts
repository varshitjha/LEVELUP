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
  CreateFocusSessionData,
  FocusRepository,
  FocusSessionRecord,
} from '../../src/server/repositories/focus.repository.ts';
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
import { createFocusService } from '../../src/server/services/focus.service.ts';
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
  const focusRows = new Map<string, DashboardFocusSessionInput & { userId: string }>();
  const achievementRows: Array<DashboardAchievementRow & { userId: string }> = [];
  const pointTxs: Array<DashboardPointTxRow & { userId: string }> = [];
  const pointTxSet = new Set<string>();

  const hydrateFocus = (row: DashboardFocusSessionInput & { userId: string }): FocusSessionRecord => {
    const obj = row.objectiveId ? objectivesMap.get(row.objectiveId) : undefined;
    const resolvedSkillId = row.skillId ?? obj?.skillId ?? null;
    const skill = resolvedSkillId ? skillsMap.get(resolvedSkillId) : undefined;
    return {
      id: row.id,
      userId: row.userId,
      objectiveId: row.objectiveId,
      objectiveTitle: obj && obj.userId === row.userId ? obj.title : null,
      skillId: resolvedSkillId,
      skillName: skill && skill.userId === row.userId ? skill.name : null,
      durationMinutes: row.durationMinutes,
      startedAt: row.startedAt,
      completedAt: row.completedAt,
    };
  };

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
    async deleteExpired() {
      return 0;
    },
  };

  const missionControlRepository: MissionControlRepository = {
    async getUserPointsBalance(userId) {
      return usersById.get(userId)?.pointsBalance ?? 0;
    },
    async listGoals(userId) {
      return [...goalsMap.values()].filter((g) => g.userId === userId);
    },
    async findGoalById(userId, id) {
      const g = goalsMap.get(id);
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
    async updateGoal() {
      return null;
    },
    async deleteGoalIfNoMissions() {
      return { status: 'not_found' };
    },
    async listMissions(userId) {
      return [...missionsMap.values()].filter((m) => m.userId === userId);
    },
    async findMissionById(userId, id) {
      const m = missionsMap.get(id);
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
    async updateMission() {
      return null;
    },
    async deleteMissionIfNoObjectives() {
      return { status: 'not_found' };
    },
    async listSkills(userId) {
      return [...skillsMap.values()].filter((s) => s.userId === userId);
    },
    async findSkillById(userId, id) {
      const s = skillsMap.get(id);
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
    async updateSkill() {
      return null;
    },
    async deleteSkillAndUnlink() {
      return { status: 'not_found', unlinkedObjectives: 0 };
    },
    async listObjectives(userId) {
      return [...objectivesMap.values()].filter((o) => o.userId === userId);
    },
    async findObjectiveById(userId, id) {
      const o = objectivesMap.get(id);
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
    async updateObjective() {
      return null;
    },
    async completeObjectiveTx(userId, id) {
      const existing = objectivesMap.get(id);
      if (!existing || existing.userId !== userId) return null;
      const now = new Date();
      const updated = { ...existing, status: 'COMPLETED' as const, completedAt: now, updatedAt: now };
      objectivesMap.set(id, updated);
      const pts = OBJECTIVE_COMPLETION_POINTS[existing.priority];
      const user = usersById.get(userId)!;
      if (!pointTxSet.has(id)) {
        pointTxSet.add(id);
        user.pointsBalance += pts;
      }
      return { objective: updated, pointsAwarded: pts, pointsBalance: user.pointsBalance };
    },
    async reopenObjectiveTx() {
      return null;
    },
    async deleteObjectiveTx() {
      return false;
    },
  };

  const focusRepository: FocusRepository = {
    async listByUser(userId, limit) {
      return [...focusRows.values()]
        .filter((f) => f.userId === userId && f.completedAt !== null)
        .sort((a, b) => b.completedAt!.getTime() - a.completedAt!.getTime())
        .slice(0, limit)
        .map(hydrateFocus);
    },
    async createIdempotent(userId, data: CreateFocusSessionData) {
      if (data.id && focusRows.has(data.id)) {
        const existing = focusRows.get(data.id)!;
        if (existing.userId !== userId) {
          return { status: 'conflict' };
        }
        return { status: 'duplicate', session: hydrateFocus(existing) };
      }

      let objSkillId: string | null = null;
      if (data.objectiveId) {
        const obj = objectivesMap.get(data.objectiveId);
        if (!obj || obj.userId !== userId) {
          return { status: 'objective_not_found' };
        }
        objSkillId = obj.skillId;
      }

      const resolvedSkillId = data.skillId !== undefined ? data.skillId : objSkillId;
      if (resolvedSkillId) {
        const skill = skillsMap.get(resolvedSkillId);
        if (!skill || skill.userId !== userId) {
          return { status: 'skill_not_found' };
        }
      }

      const id = data.id ?? randomUUID();
      const row = {
        id,
        userId,
        objectiveId: data.objectiveId ?? null,
        skillId: resolvedSkillId ?? null,
        durationMinutes: data.durationMinutes,
        startedAt: data.startedAt,
        completedAt: data.completedAt,
      };
      focusRows.set(id, row);

      if (data.objectiveId) {
        const obj = objectivesMap.get(data.objectiveId)!;
        objectivesMap.set(obj.id, {
          ...obj,
          actualMinutes: obj.actualMinutes + data.durationMinutes,
          updatedAt: new Date(),
        });
      }

      return { status: 'created', session: hydrateFocus(row) };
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
        focusSessions: [...focusRows.values()].filter((f) => f.userId === userId),
        achievements: achievementRows.filter((a) => a.userId === userId),
        pointTransactions: pointTxs.filter((tx) => tx.userId === userId),
      };
    },
  };

  return {
    userRepository,
    sessionRepository,
    missionControlRepository,
    focusRepository,
    dashboardRepository,
  };
}

function extractCookie(headers: string | string[] | undefined): string {
  const list = Array.isArray(headers) ? headers : headers ? [headers] : [];
  const line = list.find((c) => c.startsWith('levelup_session='));
  expect(line).toBeDefined();
  return line!.split(';')[0]!;
}

describe('Focus Studio API & Cross-Module Sync', () => {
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
      focusService: createFocusService(state.focusRepository),
    });

    const regA = await request(app).post('/api/auth/register').set('Origin', origin).send({
      name: 'Alpha',
      email: 'alpha@levelup.test',
      password: 'Password123!',
    });
    cookieA = extractCookie(regA.headers['set-cookie']);

    const regB = await request(app).post('/api/auth/register').set('Origin', origin).send({
      name: 'Beta',
      email: 'beta@levelup.test',
      password: 'Password123!',
    });
    cookieB = extractCookie(regB.headers['set-cookie']);
  });

  it('requires authentication and validates timestamps and duration bounds', async () => {
    expect((await request(app).get('/api/focus-sessions')).status).toBe(401);

    const now = Date.now();
    // Completed before started
    const badOrder = await request(app)
      .post('/api/focus-sessions')
      .set('Origin', origin)
      .set('Cookie', cookieA)
      .send({
        startedAt: new Date(now - 60_000).toISOString(),
        completedAt: new Date(now - 120_000).toISOString(),
        durationMinutes: 1,
      });
    expect(badOrder.status).toBe(400);

    // Forged duration exceeding wall-clock span
    const badDuration = await request(app)
      .post('/api/focus-sessions')
      .set('Origin', origin)
      .set('Cookie', cookieA)
      .send({
        startedAt: new Date(now - 60_000).toISOString(),
        completedAt: new Date(now).toISOString(),
        durationMinutes: 120,
      });
    expect(badDuration.status).toBe(400);
  });

  it('saves idempotently, updates objective actualMinutes without completing it, syncs Command Center & Performance, and isolates users', async () => {
    const now = Date.now();
    const today = new Date(now).toISOString().slice(0, 10);

    const skillRes = await request(app)
      .post('/api/skills')
      .set('Origin', origin)
      .set('Cookie', cookieA)
      .send({ name: 'System Design', category: 'Architecture' });
    const skillId = skillRes.body.data.skill.id;

    const objRes = await request(app)
      .post('/api/objectives')
      .set('Origin', origin)
      .set('Cookie', cookieA)
      .send({ title: 'Study consistent hashing', skillId, dueDate: today });
    const objectiveId = objRes.body.data.objective.id;

    const sessionId = randomUUID();
    const payload = {
      id: sessionId,
      objectiveId,
      startedAt: new Date(now - 45 * 60_000).toISOString(),
      completedAt: new Date(now).toISOString(),
      durationMinutes: 45,
    };

    // First save creates (201)
    const save1 = await request(app)
      .post('/api/focus-sessions')
      .set('Origin', origin)
      .set('Cookie', cookieA)
      .send(payload);
    expect(save1.status).toBe(201);
    expect(save1.body.data.duplicate).toBe(false);
    expect(save1.body.data.session).toMatchObject({
      id: sessionId,
      objectiveId,
      objectiveTitle: 'Study consistent hashing',
      skillId,
      skillName: 'System Design',
      durationMinutes: 45,
    });

    // Duplicate retry returns existing (200) without double counting
    const save2 = await request(app)
      .post('/api/focus-sessions')
      .set('Origin', origin)
      .set('Cookie', cookieA)
      .send(payload);
    expect(save2.status).toBe(200);
    expect(save2.body.data.duplicate).toBe(true);

    // Objective actualMinutes incremented ONCE and NOT auto-completed
    const objCheck = await request(app)
      .get(`/api/objectives/${objectiveId}`)
      .set('Cookie', cookieA);
    expect(objCheck.body.data.objective.actualMinutes).toBe(45);
    expect(objCheck.body.data.objective.status).toBe('NOT_STARTED');

    // Command Center syncs todayMinutes, totalMinutes, sessionCount, and streak
    const overview = await request(app)
      .get(`/api/dashboard/overview?today=${today}&tzOffsetMinutes=0`)
      .set('Cookie', cookieA);
    expect(overview.body.data.weeklyFocus).toEqual({
      totalMinutes: 45,
      todayMinutes: 45,
      sessionCount: 1,
      hasData: true,
    });
    expect(overview.body.data.consistency.currentStreakDays).toBe(1);
    expect(overview.body.data.consistency.activeToday).toBe(true);
    expect(overview.body.data.weeklyPerformance[6].focusMinutes).toBe(45);
    expect(overview.body.data.recentActivity.some((a: { type: string }) => a.type === 'focus_completed')).toBe(true);

    // Performance Intelligence syncs focus trends and history
    const perf = await request(app)
      .get(`/api/performance/analytics?today=${today}&tzOffsetMinutes=0&days=7`)
      .set('Cookie', cookieA);
    expect(perf.body.data.trends.totals.focusMinutesInRange).toBe(45);
    expect(perf.body.data.trends.weekly[3].focusMinutes).toBe(45);
    expect(perf.body.data.focusHistory).toHaveLength(1);
    expect(perf.body.data.activity.focusSessions).toHaveLength(1);

    // User B cannot see A's sessions, reuse A's session ID, or link A's objective
    const listB = await request(app).get('/api/focus-sessions').set('Cookie', cookieB);
    expect(listB.body.data.sessions).toEqual([]);

    const conflictB = await request(app)
      .post('/api/focus-sessions')
      .set('Origin', origin)
      .set('Cookie', cookieB)
      .send({
        id: sessionId,
        startedAt: new Date(now - 60_000).toISOString(),
        completedAt: new Date(now).toISOString(),
        durationMinutes: 1,
      });
    expect(conflictB.status).toBe(409);

    const hijackObjB = await request(app)
      .post('/api/focus-sessions')
      .set('Origin', origin)
      .set('Cookie', cookieB)
      .send({
        objectiveId,
        startedAt: new Date(now - 60_000).toISOString(),
        completedAt: new Date(now).toISOString(),
        durationMinutes: 1,
      });
    expect(hijackObjB.status).toBe(404);
  });
});
