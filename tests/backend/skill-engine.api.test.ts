import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApiApp } from '../../src/server/app.ts';
import type { ServerConfig } from '../../src/server/config/env.ts';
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

function createInMemoryWorkspace() {
  const usersById = new Map<string, AuthUserRecord>();
  const sessionsByHash = new Map<string, SessionRecord & { tokenHash: string }>();
  const goalsMap = new Map<string, GoalRow>();
  const missionsMap = new Map<string, MissionRow>();
  const skillsMap = new Map<string, SkillRow>();
  const objectivesMap = new Map<string, ObjectiveRow>();
  const awardedKeys = new Set<string>();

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
    async updateGoal(userId, id, patch) {
      const g = goalsMap.get(id);
      if (!g || g.userId !== userId) return null;
      const updated = { ...g, ...patch, updatedAt: new Date() };
      goalsMap.set(id, updated);
      return updated;
    },
    async deleteGoalIfNoMissions(userId, id) {
      const g = goalsMap.get(id);
      if (!g || g.userId !== userId) return { status: 'not_found' };
      goalsMap.delete(id);
      return { status: 'deleted' };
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
    async updateMission(userId, id, patch) {
      const m = missionsMap.get(id);
      if (!m || m.userId !== userId) return null;
      const updated = { ...m, ...patch, updatedAt: new Date() };
      missionsMap.set(id, updated);
      return updated;
    },
    async deleteMissionIfNoObjectives(userId, id) {
      const m = missionsMap.get(id);
      if (!m || m.userId !== userId) return { status: 'not_found' };
      missionsMap.delete(id);
      return { status: 'deleted' };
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
    async updateSkill(userId, id, patch) {
      const s = skillsMap.get(id);
      if (!s || s.userId !== userId) return null;
      const updated = { ...s, ...patch, updatedAt: new Date() };
      skillsMap.set(id, updated);
      return updated;
    },
    async deleteSkillAndUnlink(userId, id) {
      const s = skillsMap.get(id);
      if (!s || s.userId !== userId) return { status: 'not_found', unlinkedObjectives: 0 };
      let unlinked = 0;
      for (const [oid, obj] of objectivesMap) {
        if (obj.userId === userId && obj.skillId === id) {
          objectivesMap.set(oid, { ...obj, skillId: null, updatedAt: new Date() });
          unlinked++;
        }
      }
      skillsMap.delete(id);
      return { status: 'deleted', unlinkedObjectives: unlinked };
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
    async updateObjective(userId, id, patch) {
      const o = objectivesMap.get(id);
      if (!o || o.userId !== userId) return null;
      const updated = { ...o, ...patch, updatedAt: new Date() };
      objectivesMap.set(id, updated);
      return updated;
    },
    async completeObjectiveTx(userId, id) {
      const o = objectivesMap.get(id);
      if (!o || o.userId !== userId) return null;
      const now = new Date();
      const updated = { ...o, status: 'COMPLETED' as const, completedAt: o.completedAt ?? now, updatedAt: now };
      objectivesMap.set(id, updated);
      const user = usersById.get(userId)!;
      const key = `${userId}:${id}`;
      let pointsAwarded = 0;
      if (!awardedKeys.has(key)) {
        awardedKeys.add(key);
        pointsAwarded = OBJECTIVE_COMPLETION_POINTS[o.priority];
        user.pointsBalance += pointsAwarded;
      }
      return { objective: updated, pointsAwarded, pointsBalance: user.pointsBalance };
    },
    async reopenObjectiveTx(userId, id, nextStatus) {
      const o = objectivesMap.get(id);
      if (!o || o.userId !== userId) return null;
      const updated = { ...o, status: nextStatus, completedAt: null, updatedAt: new Date() };
      objectivesMap.set(id, updated);
      return updated;
    },
    async deleteObjectiveTx(userId, id) {
      const o = objectivesMap.get(id);
      if (!o || o.userId !== userId) return false;
      objectivesMap.delete(id);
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
        focusSessions: [],
        achievements: [],
        pointTransactions: [],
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

describe('Phase 3 Skill Engine API & consistency', () => {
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
    const ws = createInMemoryWorkspace();
    app = createApiApp({
      config,
      authService: createAuthService({
        userRepository: ws.userRepository,
        sessionRepository: ws.sessionRepository,
        sessionTtlMs: config.sessionTtlMs,
      }),
      missionControlService: createMissionControlService(ws.missionControlRepository),
      dashboardService: createDashboardService(ws.dashboardRepository),
    });

    const regA = await request(app).post('/api/auth/register').set('Origin', origin).send({
      name: 'Skill User A',
      email: 'skill-a@levelup.test',
      password: 'Password123!',
    });
    cookieA = extractCookie(regA.headers['set-cookie']);

    const regB = await request(app).post('/api/auth/register').set('Origin', origin).send({
      name: 'Skill User B',
      email: 'skill-b@levelup.test',
      password: 'Password123!',
    });
    cookieB = extractCookie(regB.headers['set-cookie']);
  });

  it('requires authentication and returns empty skill list for new user', async () => {
    const unauth = await request(app).get('/api/skills');
    expect(unauth.status).toBe(401);

    const list = await request(app).get('/api/skills').set('Cookie', cookieA);
    expect(list.status).toBe(200);
    expect(list.body.data.skills).toEqual([]);
  });

  it('supports create, edit, duplicate check, search/filter, and safe delete with objective unlinking', async () => {
    // Create
    const created = await request(app)
      .post('/api/skills')
      .set('Origin', origin)
      .set('Cookie', cookieA)
      .send({ name: 'Algorithms', category: 'Data Structures', description: 'Core problem solving' });
    expect(created.status).toBe(201);
    const skill = created.body.data.skill;
    expect(skill).toMatchObject({
      name: 'Algorithms',
      category: 'Data Structures',
      objectiveCount: 0,
      completedObjectiveCount: 0,
      pendingObjectiveCount: 0,
      progressPercent: null,
    });

    // Case-insensitive duplicate rejected
    const dup = await request(app)
      .post('/api/skills')
      .set('Origin', origin)
      .set('Cookie', cookieA)
      .send({ name: 'algorithms', category: 'Programming' });
    expect(dup.status).toBe(409);

    // Edit
    const edited = await request(app)
      .patch(`/api/skills/${skill.id}`)
      .set('Origin', origin)
      .set('Cookie', cookieA)
      .send({ name: 'Algorithms & Graphs', category: 'Data Structures', description: 'Graphs and DP' });
    expect(edited.status).toBe(200);
    expect(edited.body.data.skill.name).toBe('Algorithms & Graphs');
    expect(edited.body.data.skill.description).toBe('Graphs and DP');

    // Search & filter
    const filtered = await request(app)
      .get('/api/skills?search=Graphs&category=Data+Structures')
      .set('Cookie', cookieA);
    expect(filtered.status).toBe(200);
    expect(filtered.body.data.skills).toHaveLength(1);

    // Link objective then delete skill — objective stays intact & unlinked
    const objRes = await request(app)
      .post('/api/objectives')
      .set('Origin', origin)
      .set('Cookie', cookieA)
      .send({ title: 'Solve BFS shortest path', skillId: skill.id });
    expect(objRes.status).toBe(201);
    const objId = objRes.body.data.objective.id;

    const del = await request(app)
      .delete(`/api/skills/${skill.id}`)
      .set('Origin', origin)
      .set('Cookie', cookieA);
    expect(del.status).toBe(200);
    expect(del.body.data.unlinkedObjectives).toBe(1);

    const objAfter = await request(app).get(`/api/objectives/${objId}`).set('Cookie', cookieA);
    expect(objAfter.status).toBe(200);
    expect(objAfter.body.data.objective.skillId).toBeNull();
  });

  it('keeps skill progress identical between Skill Engine (/api/skills) and Command Center (/api/dashboard/overview) while excluding CANCELLED', async () => {
    const skillRes = await request(app)
      .post('/api/skills')
      .set('Origin', origin)
      .set('Cookie', cookieA)
      .send({ name: 'System Design', category: 'System Design' });
    const skillId = skillRes.body.data.skill.id;

    // 3 objectives: 1 pending, 1 to complete, 1 cancelled
    const o1 = await request(app)
      .post('/api/objectives')
      .set('Origin', origin)
      .set('Cookie', cookieA)
      .send({ title: 'Design rate limiter', skillId, status: 'IN_PROGRESS' });
    const o2 = await request(app)
      .post('/api/objectives')
      .set('Origin', origin)
      .set('Cookie', cookieA)
      .send({ title: 'Study consistent hashing', skillId, status: 'NOT_STARTED' });
    await request(app)
      .post('/api/objectives')
      .set('Origin', origin)
      .set('Cookie', cookieA)
      .send({ title: 'Abandoned RFC draft', skillId, status: 'CANCELLED' });

    const obj1Id = o1.body.data.objective.id;
    const obj2Id = o2.body.data.objective.id;

    // Complete obj1 -> 1/2 active = 50% (CANCELLED excluded)
    await request(app)
      .post(`/api/objectives/${obj1Id}/complete`)
      .set('Origin', origin)
      .set('Cookie', cookieA);

    const [skillsRes, dashRes, detailRes] = await Promise.all([
      request(app).get('/api/skills').set('Cookie', cookieA),
      request(app).get('/api/dashboard/overview?today=2026-12-18&tzOffsetMinutes=0').set('Cookie', cookieA),
      request(app).get(`/api/skills/${skillId}`).set('Cookie', cookieA),
    ]);

    expect(skillsRes.body.data.skills[0]).toMatchObject({
      objectiveCount: 2,
      completedObjectiveCount: 1,
      pendingObjectiveCount: 1,
      progressPercent: 50,
    });
    expect(dashRes.body.data.skillsProgress[0]).toMatchObject({
      id: skillId,
      totalObjectives: 2,
      completedObjectives: 1,
      progressPercent: 50,
    });
    expect(detailRes.body.data.skill.progressPercent).toBe(50);

    // Delete pending obj2 -> 1/1 active = 100%
    await request(app).delete(`/api/objectives/${obj2Id}`).set('Origin', origin).set('Cookie', cookieA);
    const afterDel = await request(app).get(`/api/skills/${skillId}`).set('Cookie', cookieA);
    expect(afterDel.body.data.skill).toMatchObject({
      objectiveCount: 1,
      completedObjectiveCount: 1,
      pendingObjectiveCount: 0,
      progressPercent: 100,
    });

    // Delete completed obj1 -> only CANCELLED remains -> progressPercent: null ("Not enough data")
    await request(app).delete(`/api/objectives/${obj1Id}`).set('Origin', origin).set('Cookie', cookieA);
    const onlyCancelled = await request(app).get(`/api/skills/${skillId}`).set('Cookie', cookieA);
    expect(onlyCancelled.body.data.skill).toMatchObject({
      objectiveCount: 0,
      completedObjectiveCount: 0,
      pendingObjectiveCount: 0,
      progressPercent: null,
    });
  });

  it('enforces strict cross-user isolation on skill read, edit, delete, and objective linking', async () => {
    const skillRes = await request(app)
      .post('/api/skills')
      .set('Origin', origin)
      .set('Cookie', cookieA)
      .send({ name: 'Private Skill A', category: 'Backend Development' });
    const skillId = skillRes.body.data.skill.id;

    // User B cannot list, read, edit, delete, or link objectives to User A's skill
    const listB = await request(app).get('/api/skills').set('Cookie', cookieB);
    expect(listB.body.data.skills).toEqual([]);

    const getB = await request(app).get(`/api/skills/${skillId}`).set('Cookie', cookieB);
    expect(getB.status).toBe(404);

    const patchB = await request(app)
      .patch(`/api/skills/${skillId}`)
      .set('Origin', origin)
      .set('Cookie', cookieB)
      .send({ name: 'Hijacked' });
    expect(patchB.status).toBe(404);

    const delB = await request(app)
      .delete(`/api/skills/${skillId}`)
      .set('Origin', origin)
      .set('Cookie', cookieB);
    expect(delB.status).toBe(404);

    const linkB = await request(app)
      .post('/api/objectives')
      .set('Origin', origin)
      .set('Cookie', cookieB)
      .send({ title: 'Cross-user link attempt', skillId });
    expect(linkB.status).toBe(404);
  });
});
