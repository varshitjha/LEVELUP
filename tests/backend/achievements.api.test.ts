import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApiApp } from '../../src/server/app.ts';
import type { ServerConfig } from '../../src/server/config/env.ts';
import type {
  AchievementRepository,
  AchievementUserSnapshot,
} from '../../src/server/repositories/achievement.repository.ts';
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
import { createAchievementService } from '../../src/server/services/achievement.service.ts';
import { createAuthService } from '../../src/server/services/auth.service.ts';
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

describe('Achievements API', () => {
  const origin = 'http://localhost:3000';
  let app: ReturnType<typeof createApiApp>;
  let cookieA: string;
  let cookieB: string;
  let userAId: string;
  const snapshots = new Map<string, AchievementUserSnapshot>();

  beforeEach(async () => {
    snapshots.clear();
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
        snapshots.set(row.id, {
          objectives: [],
          missions: [],
          skills: [],
          focusSessions: [],
          storedAchievements: [],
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
        return {
          id: rec.id,
          userId: rec.userId,
          expiresAt: rec.expiresAt,
          createdAt: rec.createdAt,
        };
      },
      async findValidByTokenHash(tokenHash, now = new Date()) {
        const rec = sessionsByHash.get(tokenHash);
        if (!rec || rec.expiresAt.getTime() <= now.getTime()) return null;
        return {
          id: rec.id,
          userId: rec.userId,
          expiresAt: rec.expiresAt,
          createdAt: rec.createdAt,
        };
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

    const achievementRepository: AchievementRepository = {
      async getUserSnapshot(userId) {
        return (
          snapshots.get(userId) ?? {
            objectives: [],
            missions: [],
            skills: [],
            focusSessions: [],
            storedAchievements: [],
          }
        );
      },
    };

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
      achievementService: createAchievementService(achievementRepository),
    });

    const regA = await request(app).post('/api/auth/register').set('Origin', origin).send({
      name: 'User A',
      email: 'ach-a@levelup.test',
      password: 'Password123!',
    });
    expect(regA.status).toBe(201);
    cookieA = extractCookie(regA.headers['set-cookie']);
    userAId = regA.body.data.user.id;

    const regB = await request(app).post('/api/auth/register').set('Origin', origin).send({
      name: 'User B',
      email: 'ach-b@levelup.test',
      password: 'Password123!',
    });
    expect(regB.status).toBe(201);
    cookieB = extractCookie(regB.headers['set-cookie']);
  });

  it('requires authentication and rejects invalid query params', async () => {
    const unauth = await request(app).get('/api/achievements');
    expect(unauth.status).toBe(401);

    const badCat = await request(app)
      .get('/api/achievements?category=invalid')
      .set('Cookie', cookieA);
    expect(badCat.status).toBe(400);
  });

  it('returns honest empty state for a new user', async () => {
    const res = await request(app).get('/api/achievements').set('Cookie', cookieA);
    expect(res.status).toBe(200);
    expect(res.body.data.summary).toMatchObject({
      total: 9,
      unlocked: 0,
      locked: 9,
      progressPercent: 0,
      pointsEarnedFromAchievements: 0,
      recentlyUnlocked: null,
    });
    expect(res.body.data.categories).toHaveLength(4);
    expect(res.body.data.history).toEqual([]);
  });

  it('filters by category and status and strictly isolates users', async () => {
    const unlockedAt = new Date('2026-12-18T10:00:00.000Z');
    snapshots.set(userAId, {
      objectives: [{ id: 'o1', skillId: 's1', status: 'COMPLETED', completedAt: unlockedAt }],
      missions: [],
      skills: [{ id: 's1' }],
      focusSessions: [{ id: 'f1', durationMinutes: 45, completedAt: unlockedAt }],
      storedAchievements: [
        { id: 'ach-1', achievementType: 'first_objective', unlockedAt },
      ],
    });

    const unlockedRes = await request(app)
      .get('/api/achievements?status=unlocked')
      .set('Cookie', cookieA);
    expect(unlockedRes.status).toBe(200);
    expect(unlockedRes.body.data.achievements).toHaveLength(1);
    expect(unlockedRes.body.data.achievements[0].key).toBe('first_objective');
    expect(unlockedRes.body.data.summary.pointsEarnedFromAchievements).toBe(25);
    expect(unlockedRes.body.data.history).toHaveLength(1);

    const focusRes = await request(app)
      .get('/api/achievements?category=focus')
      .set('Cookie', cookieA);
    expect(focusRes.status).toBe(200);
    expect(focusRes.body.data.achievements).toHaveLength(2);
    expect(
      focusRes.body.data.achievements.every((a: { category: string }) => a.category === 'focus')
    ).toBe(true);

    // User B sees zero unlocked achievements from User A
    const userBRes = await request(app).get('/api/achievements').set('Cookie', cookieB);
    expect(userBRes.status).toBe(200);
    expect(userBRes.body.data.summary.unlocked).toBe(0);
    expect(userBRes.body.data.history).toEqual([]);
  });
});
