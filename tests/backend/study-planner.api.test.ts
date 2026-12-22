import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../../src/server/app.ts';
import type { ServerConfig } from '../../src/server/config/env.ts';
import { AppError } from '../../src/server/middleware/error-handler.ts';
import type { StudyPlanAiGenerator } from '../../src/server/lib/gemini.ts';
import type { PlannerUserSnapshot } from '../../src/server/lib/study-planner.ts';
import type {
  CreateSessionInput,
  SessionRecord,
  SessionRepository,
} from '../../src/server/repositories/session.repository.ts';
import type {
  StoredStudyPlanRecord,
  StudyPlannerRepository,
} from '../../src/server/repositories/study-planner.repository.ts';
import type {
  AuthUserRecord,
  CreateUserInput,
  UpsertFirebaseUserInput,
  UserRepository,
} from '../../src/server/repositories/user.repository.ts';
import { createAuthService } from '../../src/server/services/auth.service.ts';
import { createStudyPlannerService } from '../../src/server/services/study-planner.service.ts';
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

function extractCookie(headers: string | string[] | undefined): string {
  const list = Array.isArray(headers) ? headers : headers ? [headers] : [];
  const line = list.find((c) => c.startsWith('levelup_session='));
  expect(line).toBeDefined();
  return line!.split(';')[0]!;
}

describe('Study Planner API', () => {
  const origin = 'http://localhost:3000';
  let app: ReturnType<typeof createApiApp>;
  let cookieA: string;
  let cookieB: string;
  let userAId: string;
  let aiMock: ReturnType<typeof vi.fn<StudyPlanAiGenerator>>;

  const snapshots = new Map<string, PlannerUserSnapshot>();
  const plans = new Map<string, StoredStudyPlanRecord>();

  beforeEach(async () => {
    snapshots.clear();
    plans.clear();

    const usersById = new Map<string, AuthUserRecord>();
    const sessionsByHash = new Map<string, SessionRecord & { tokenHash: string }>();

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
        snapshots.set(row.id, {
          goals: [],
          missions: [],
          skills: [],
          objectives: [],
          focusSessions: [],
          unlockedAchievementsCount: 0,
        });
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

    const studyPlannerRepository: StudyPlannerRepository = {
      async getUserSnapshot(userId) {
        return (
          snapshots.get(userId) ?? {
            goals: [],
            missions: [],
            skills: [],
            objectives: [],
            focusSessions: [],
            unlockedAchievementsCount: 0,
          }
        );
      },
      async listByUser(userId, limit = 14) {
        return [...plans.values()]
          .filter((p) => p.userId === userId)
          .sort((a, b) => b.planDate.localeCompare(a.planDate))
          .slice(0, limit);
      },
      async findByDate(userId, planDate) {
        return [...plans.values()].find((p) => p.userId === userId && p.planDate === planDate) ?? null;
      },
      async findById(userId, id) {
        const row = plans.get(id);
        return row && row.userId === userId ? row : null;
      },
      async upsertDraftByDate(input) {
        const existing = [...plans.values()].find(
          (p) => p.userId === input.userId && p.planDate === input.planDate
        );
        const now = new Date();
        const record: StoredStudyPlanRecord = {
          id: existing?.id ?? randomUUID(),
          userId: input.userId,
          planDate: input.planDate,
          status: 'DRAFT',
          startTime: input.startTime,
          availableMinutes: input.availableMinutes,
          includeBreaks: input.includeBreaks,
          summary: input.summary,
          items: input.items,
          skillFocus: input.skillFocus,
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
          acceptedAt: null,
        };
        plans.set(record.id, record);
        return record;
      },
      async updateById(userId, id, patch) {
        const existing = plans.get(id);
        if (!existing || existing.userId !== userId) return null;
        const updated: StoredStudyPlanRecord = {
          ...existing,
          items: patch.items ?? existing.items,
          status: patch.status ?? existing.status,
          summary: patch.summary ?? existing.summary,
          acceptedAt: patch.acceptedAt !== undefined ? patch.acceptedAt : existing.acceptedAt,
          updatedAt: new Date(),
        };
        plans.set(id, updated);
        return updated;
      },
      async deleteById(userId, id) {
        const existing = plans.get(id);
        if (!existing || existing.userId !== userId) return false;
        plans.delete(id);
        return true;
      },
    };

    aiMock = vi.fn<StudyPlanAiGenerator>();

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

    app = createApiApp({
      config,
      authService: createAuthService({
        userRepository,
        sessionRepository,
        sessionTtlMs: config.sessionTtlMs,
      }),
      studyPlannerService: createStudyPlannerService(studyPlannerRepository, aiMock),
    });

    const regA = await request(app).post('/api/auth/register').set('Origin', origin).send({
      name: 'User A',
      email: 'plan-a@levelup.test',
      password: 'Password123!',
    });
    cookieA = extractCookie(regA.headers['set-cookie']);
    userAId = regA.body.data.user.id;

    const regB = await request(app).post('/api/auth/register').set('Origin', origin).send({
      name: 'User B',
      email: 'plan-b@levelup.test',
      password: 'Password123!',
    });
    cookieB = extractCookie(regB.headers['set-cookie']);
  });

  function seedUserAObjectives() {
    snapshots.set(userAId, {
      goals: [{ id: 'g1', title: 'Master Systems', status: 'IN_PROGRESS', priority: 'high', targetDate: null }],
      missions: [{ id: 'm1', goalId: 'g1', title: 'API Resilience', status: 'IN_PROGRESS', priority: 'critical', dueDate: '2026-12-20' }],
      skills: [{ id: 's1', name: 'TypeScript', category: 'Programming' }],
      objectives: [
        {
          id: 'obj-1',
          missionId: 'm1',
          skillId: 's1',
          title: 'Harden validation',
          status: 'IN_PROGRESS',
          priority: 'high',
          estimatedMinutes: 45,
          actualMinutes: 0,
          dueDate: '2026-12-19',
        },
        {
          id: 'obj-2',
          missionId: 'm1',
          skillId: 's1',
          title: 'Add timeout tests',
          status: 'NOT_STARTED',
          priority: 'medium',
          estimatedMinutes: 30,
          actualMinutes: 0,
          dueDate: null,
        },
      ],
      focusSessions: [],
      unlockedAchievementsCount: 0,
    });
  }

  it('requires authentication on all Study Planner routes', async () => {
    expect((await request(app).get('/api/study-plans')).status).toBe(401);
    expect((await request(app).get('/api/study-plans/current?date=2026-12-19')).status).toBe(401);
    expect(
      (
        await request(app)
          .post('/api/study-plans/generate')
          .set('Origin', origin)
          .send({ planDate: '2026-12-19', startTime: '09:00', availableMinutes: 90, includeBreaks: false })
      ).status
    ).toBe(401);
  });

  it('handles empty user data honestly without calling AI', async () => {
    const res = await request(app)
      .post('/api/study-plans/generate')
      .set('Origin', origin)
      .set('Cookie', cookieA)
      .send({ planDate: '2026-12-19', startTime: '09:00', availableMinutes: 90, includeBreaks: false });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('NO_PENDING_OBJECTIVES');
    expect(aiMock).not.toHaveBeenCalled();
  });

  it('surfaces unavailable AI service and invalid AI responses gracefully', async () => {
    seedUserAObjectives();

    aiMock.mockRejectedValueOnce(new AppError(503, 'AI_NOT_CONFIGURED', 'Missing key'));
    const unavailable = await request(app)
      .post('/api/study-plans/generate')
      .set('Origin', origin)
      .set('Cookie', cookieA)
      .send({ planDate: '2026-12-19', startTime: '09:00', availableMinutes: 90, includeBreaks: false });
    expect(unavailable.status).toBe(503);
    expect(unavailable.body.error.code).toBe('AI_NOT_CONFIGURED');

    // Hallucinated objective rejected with 502 and nothing saved
    aiMock.mockResolvedValueOnce({
      summary: 'Bad plan',
      items: [{ type: 'study', objectiveId: 'hallucinated', allocatedMinutes: 30 }],
    });
    const invalid = await request(app)
      .post('/api/study-plans/generate')
      .set('Origin', origin)
      .set('Cookie', cookieA)
      .send({ planDate: '2026-12-19', startTime: '09:00', availableMinutes: 90, includeBreaks: false });
    expect(invalid.status).toBe(502);
    expect(invalid.body.error.code).toBe('AI_INVALID_RESPONSE');
    expect(plans.size).toBe(0);
  });

  it('generates, prevents duplicate-date rows, edits, marks plan task done WITHOUT mutating objective status, accepts, isolates users, and deletes', async () => {
    seedUserAObjectives();
    aiMock.mockResolvedValue({
      summary: 'Prioritized API resilience objectives.',
      items: [
        { type: 'study', objectiveId: 'obj-1', allocatedMinutes: 45, reason: 'Due today' },
        { type: 'study', objectiveId: 'obj-2', allocatedMinutes: 30, reason: 'Builds TypeScript' },
      ],
    });

    const gen1 = await request(app)
      .post('/api/study-plans/generate')
      .set('Origin', origin)
      .set('Cookie', cookieA)
      .send({ planDate: '2026-12-19', startTime: '09:00', availableMinutes: 120, includeBreaks: false });
    expect(gen1.status).toBe(201);
    const planId = gen1.body.data.plan.id as string;
    expect(gen1.body.data.plan.status).toBe('DRAFT');
    expect(gen1.body.data.plan.totalPlannedMinutes).toBe(75);

    // Regenerating for the same date replaces the single row (no duplicates)
    const gen2 = await request(app)
      .post('/api/study-plans/generate')
      .set('Origin', origin)
      .set('Cookie', cookieA)
      .send({ planDate: '2026-12-19', startTime: '10:00', availableMinutes: 120, includeBreaks: false });
    expect(gen2.status).toBe(201);
    expect(gen2.body.data.plan.id).toBe(planId);
    expect(plans.size).toBe(1);

    const [item1, item2] = gen2.body.data.plan.items as Array<{ id: string }>;

    // Edit duration, remove item2, toggle item1 completed, and accept plan
    const patched = await request(app)
      .patch(`/api/study-plans/${planId}`)
      .set('Origin', origin)
      .set('Cookie', cookieA)
      .send({
        items: [{ id: item1!.id, allocatedMinutes: 60, completed: true }],
        status: 'ACCEPTED',
      });
    expect(patched.status).toBe(200);
    expect(patched.body.data.plan.status).toBe('ACCEPTED');
    expect(patched.body.data.plan.items).toHaveLength(1);
    expect(patched.body.data.plan.items[0].id).not.toBe(item2!.id);
    expect(patched.body.data.plan.items[0].completed).toBe(true);
    expect(patched.body.data.plan.items[0].startTime).toBe('10:00');
    expect(patched.body.data.plan.items[0].endTime).toBe('11:00');
    expect(patched.body.data.plan.summary).toBe(
      'Accepted 60m across 1 objective (1/1 done) covering TypeScript. 60m unallocated.'
    );

    // Edit duration again without changing status — summary must stay synchronized
    const reEdited = await request(app)
      .patch(`/api/study-plans/${planId}`)
      .set('Origin', origin)
      .set('Cookie', cookieA)
      .send({
        items: [{ id: item1!.id, allocatedMinutes: 90, completed: false }],
      });
    expect(reEdited.status).toBe(200);
    expect(reEdited.body.data.plan.summary).toBe(
      'Accepted 90m across 1 objective (0/1 done) covering TypeScript. 30m unallocated.'
    );

    // CRITICAL: Mission Control objective status was NOT auto-completed!
    const snapshotAfter = snapshots.get(userAId)!;
    expect(snapshotAfter.objectives.find((o) => o.id === 'obj-1')!.status).toBe('IN_PROGRESS');

    // Cross-user isolation: User B cannot read, update, or delete User A's plan
    const bList = await request(app).get('/api/study-plans').set('Cookie', cookieB);
    expect(bList.status).toBe(200);
    expect(bList.body.data.plans).toEqual([]);

    const bPatch = await request(app)
      .patch(`/api/study-plans/${planId}`)
      .set('Origin', origin)
      .set('Cookie', cookieB)
      .send({ status: 'ACCEPTED' });
    expect(bPatch.status).toBe(404);

    const bDelete = await request(app)
      .delete(`/api/study-plans/${planId}`)
      .set('Origin', origin)
      .set('Cookie', cookieB);
    expect(bDelete.status).toBe(404);

    // Owner deletes cleanly
    const del = await request(app)
      .delete(`/api/study-plans/${planId}`)
      .set('Origin', origin)
      .set('Cookie', cookieA);
    expect(del.status).toBe(200);
    expect(plans.size).toBe(0);
  });
});
