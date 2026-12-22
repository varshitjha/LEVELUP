import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApiApp } from '../../src/server/app.ts';
import type { ServerConfig } from '../../src/server/config/env.ts';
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

function createInMemoryRepos() {
  const usersById = new Map<string, AuthUserRecord>();
  const usersByFirebaseUid = new Map<string, string>();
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
        track: input.track ?? 'SDE & AI Engineering',
        pointsBalance: 0,
        createdAt: now,
        updatedAt: now,
      };
      usersById.set(row.id, row);
      return toPublicUser(row);
    },
    async upsertFirebaseUser(input: UpsertFirebaseUserInput) {
      const existingId = usersByFirebaseUid.get(input.firebaseUid);
      const now = new Date().toISOString();
      if (existingId && usersById.has(existingId)) {
        const existing = usersById.get(existingId)!;
        const updated: AuthUserRecord = { ...existing, email: input.email, updatedAt: now };
        usersById.set(existingId, updated);
        return toPublicUser(updated);
      }
      const row: AuthUserRecord = {
        id: randomUUID(),
        name: input.name,
        email: input.email,
        passwordHash: null,
        track: 'SDE & AI Engineering',
        pointsBalance: 0,
        createdAt: now,
        updatedAt: now,
      };
      usersById.set(row.id, row);
      usersByFirebaseUid.set(input.firebaseUid, row.id);
      return toPublicUser(row);
    },
  };

  const sessionRepository: SessionRepository = {
    async create(input: CreateSessionInput) {
      const record = {
        id: randomUUID(),
        tokenHash: input.tokenHash,
        userId: input.userId,
        expiresAt: input.expiresAt,
        createdAt: new Date(),
      };
      sessionsByHash.set(input.tokenHash, record);
      return {
        id: record.id,
        userId: record.userId,
        expiresAt: record.expiresAt,
        createdAt: record.createdAt,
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
      for (const [hash, rec] of sessionsByHash) {
        if (rec.id === id) sessionsByHash.delete(hash);
      }
    },
    async deleteExpired(now = new Date()) {
      let count = 0;
      for (const [hash, rec] of sessionsByHash) {
        if (rec.expiresAt.getTime() < now.getTime()) {
          sessionsByHash.delete(hash);
          count++;
        }
      }
      return count;
    },
  };

  return { userRepository, sessionRepository, sessionsByHash };
}

function extractSessionCookie(setCookieHeaders: string | string[] | undefined): string {
  const list = Array.isArray(setCookieHeaders)
    ? setCookieHeaders
    : setCookieHeaders
      ? [setCookieHeaders]
      : [];
  const cookieLine = list.find((c) => c.startsWith('levelup_session='));
  expect(cookieLine).toBeDefined();
  return cookieLine!.split(';')[0]!;
}

describe('Phase 2A Backend API Foundation', () => {
  const trustedOrigin = 'http://localhost:3000';
  let config: ServerConfig;
  let repos: ReturnType<typeof createInMemoryRepos>;
  let app: ReturnType<typeof createApiApp>;

  beforeEach(() => {
    config = {
      port: 3000,
      nodeEnv: 'test',
      isProduction: false,
      sessionCookieName: 'levelup_session',
      sessionTtlMs: 60 * 60 * 1000,
      corsAllowedOrigins: [trustedOrigin],
      loginRateLimitMax: 3,
      loginRateLimitWindowMs: 60 * 1000,
    };
    repos = createInMemoryRepos();
    const authService = createAuthService({
      userRepository: repos.userRepository,
      sessionRepository: repos.sessionRepository,
      sessionTtlMs: config.sessionTtlMs,
    });
    app = createApiApp({
      config,
      authService,
      verifyFirebaseToken: async (token) => {
        if (token === 'valid-firebase-token') {
          return {
            uid: 'fb-uid-123',
            email: 'firebase.user@example.com',
            name: 'Firebase Member',
          };
        }
        throw new Error('Invalid token');
      },
    });
  });

  it('serves GET /api/health with security headers and consistent envelope', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-request-id']).toBeTruthy();
    expect(res.headers['x-frame-options']).toBeUndefined();
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('serves OpenAPI 3.1 JSON and HTML docs', async () => {
    const specRes = await request(app).get('/api/openapi.json');
    expect(specRes.status).toBe(200);
    expect(specRes.body.openapi).toBe('3.1.0');
    expect(specRes.body.paths['/auth/register']).toBeDefined();

    const docsRes = await request(app).get('/api/docs');
    expect(docsRes.status).toBe(200);
    expect(docsRes.text).toContain('LEVELUP API');
  });

  it('registers, issues secure HttpOnly cookie, hides passwordHash, and authenticates /me', async () => {
    const reg = await request(app)
      .post('/api/auth/register')
      .set('Origin', trustedOrigin)
      .send({
        name: 'Aarav Mehta',
        email: 'aarav@example.com',
        password: 'StrongPassword123',
      });

    expect(reg.status).toBe(201);
    expect(reg.body.success).toBe(true);
    expect(reg.body.data.user.email).toBe('aarav@example.com');
    expect(reg.body.data.user.passwordHash).toBeUndefined();

    const rawSetCookie = reg.headers['set-cookie']?.[0] ?? '';
    expect(rawSetCookie).toContain('HttpOnly');
    expect(rawSetCookie).toContain('Secure');
    expect(rawSetCookie).toContain('SameSite=None');
    expect(rawSetCookie).toContain('Partitioned');

    // Stored session token in DB must be hashed (never equal to raw cookie value)
    const cookiePair = extractSessionCookie(reg.headers['set-cookie']);
    const rawToken = decodeURIComponent(cookiePair.split('=')[1] ?? '');
    expect(repos.sessionsByHash.has(rawToken)).toBe(false);
    expect(repos.sessionsByHash.size).toBe(1);

    const me = await request(app).get('/api/auth/me').set('Cookie', [cookiePair]);
    expect(me.status).toBe(200);
    expect(me.body.data.user.email).toBe('aarav@example.com');
    expect(me.body.data.authMethod).toBe('session_cookie');
  });

  it('prevents duplicate email registration and validates weak passwords', async () => {
    const weak = await request(app)
      .post('/api/auth/register')
      .set('Origin', trustedOrigin)
      .send({ name: 'Aarav', email: 'a@example.com', password: 'short' });
    expect(weak.status).toBe(400);
    expect(weak.body.error.code).toBe('VALIDATION_ERROR');

    await request(app)
      .post('/api/auth/register')
      .set('Origin', trustedOrigin)
      .send({ name: 'Aarav', email: 'dup@example.com', password: 'StrongPassword123' });

    const dup = await request(app)
      .post('/api/auth/register')
      .set('Origin', trustedOrigin)
      .send({ name: 'Second', email: 'DUP@example.com', password: 'StrongPassword123' });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('EMAIL_EXISTS');
  });

  it('rotates session on login (fixation prevention) and invalidates session on logout', async () => {
    const reg = await request(app)
      .post('/api/auth/register')
      .set('Origin', trustedOrigin)
      .send({ name: 'Aarav', email: 'rotate@example.com', password: 'StrongPassword123' });
    const oldCookie = extractSessionCookie(reg.headers['set-cookie']);

    const login = await request(app)
      .post('/api/auth/login')
      .set('Origin', trustedOrigin)
      .set('Cookie', oldCookie)
      .send({ email: 'rotate@example.com', password: 'StrongPassword123' });
    expect(login.status).toBe(200);
    const newCookie = extractSessionCookie(login.headers['set-cookie']);
    expect(newCookie).not.toBe(oldCookie);

    const oldMe = await request(app).get('/api/auth/me').set('Cookie', [oldCookie]);
    expect(oldMe.status).toBe(401);

    const logout = await request(app)
      .post('/api/auth/logout')
      .set('Origin', trustedOrigin)
      .set('Cookie', [newCookie]);
    expect(logout.status).toBe(200);
    expect(logout.headers['set-cookie']?.[0]).toContain('Max-Age=0');

    const afterLogoutMe = await request(app).get('/api/auth/me').set('Cookie', [newCookie]);
    expect(afterLogoutMe.status).toBe(401);
  });

  it('rejects expired sessions', async () => {
    const reg = await request(app)
      .post('/api/auth/register')
      .set('Origin', trustedOrigin)
      .send({ name: 'Aarav', email: 'exp@example.com', password: 'StrongPassword123' });
    const cookie = extractSessionCookie(reg.headers['set-cookie']);

    // Force expiration in repository
    for (const rec of repos.sessionsByHash.values()) {
      rec.expiresAt = new Date(Date.now() - 1000);
    }

    const me = await request(app).get('/api/auth/me').set('Cookie', [cookie]);
    expect(me.status).toBe(401);
    expect(me.body.error.code).toBe('SESSION_EXPIRED');
  });

  it('authenticates via Firebase Bearer ID token and syncs user record', async () => {
    const bad = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer bad-token');
    expect(bad.status).toBe(401);

    const good = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer valid-firebase-token');
    expect(good.status).toBe(200);
    expect(good.body.data.authMethod).toBe('firebase_bearer');
    expect(good.body.data.user.email).toBe('firebase.user@example.com');
  });

  it('enforces CSRF protection on cookie-authenticated mutations and CORS allowlist', async () => {
    const reg = await request(app)
      .post('/api/auth/register')
      .set('Origin', trustedOrigin)
      .send({ name: 'Aarav', email: 'csrf@example.com', password: 'StrongPassword123' });
    const cookie = extractSessionCookie(reg.headers['set-cookie']);

    // Cross-origin Origin rejected
    const badOrigin = await request(app)
      .post('/api/auth/logout')
      .set('Origin', 'https://evil.example')
      .set('Cookie', [cookie]);
    expect(badOrigin.status).toBe(403);
    expect(badOrigin.body.error.code).toBe('CSRF_REJECTED');

    // Missing Origin and missing X-Requested-With on cookie mutation rejected
    const missingHeader = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', [cookie]);
    expect(missingHeader.status).toBe(403);

    // Custom header allowed when Origin is absent
    const withHeader = await request(app)
      .post('/api/auth/logout')
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('Cookie', [cookie]);
    expect(withHeader.status).toBe(200);

    // CORS never echoes untrusted origin or wildcard *
    const untrustedCors = await request(app)
      .get('/api/health')
      .set('Origin', 'https://untrusted.example');
    expect(untrustedCors.headers['access-control-allow-origin']).toBeUndefined();

    const trustedCors = await request(app)
      .get('/api/health')
      .set('Origin', trustedOrigin);
    expect(trustedCors.headers['access-control-allow-origin']).toBe(trustedOrigin);
    expect(trustedCors.headers['access-control-allow-credentials']).toBe('true');
  });

  it('rate-limits repeated login attempts and returns structured 404/invalid JSON errors', async () => {
    for (let i = 0; i < 3; i++) {
      const attempt = await request(app)
        .post('/api/auth/login')
        .set('Origin', trustedOrigin)
        .send({ email: 'nobody@example.com', password: 'WrongPassword1' });
      expect(attempt.status).toBe(401);
    }

    const limited = await request(app)
      .post('/api/auth/login')
      .set('Origin', trustedOrigin)
      .send({ email: 'nobody@example.com', password: 'WrongPassword1' });
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe('TOO_MANY_REQUESTS');
    expect(limited.headers['retry-after']).toBeDefined();

    const notFound = await request(app).get('/api/does-not-exist');
    expect(notFound.status).toBe(404);
    expect(notFound.body.error.code).toBe('NOT_FOUND');

    const badJson = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .set('Origin', trustedOrigin)
      .send('{invalid-json');
    expect(badJson.status).toBe(400);
    expect(badJson.body.error.code).toBe('INVALID_JSON');
  });
});
