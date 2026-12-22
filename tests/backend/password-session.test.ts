import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '../../src/server/lib/password.ts';
import { generateSessionToken, hashSessionToken } from '../../src/server/lib/session-crypto.ts';
import { loginSchema, registerSchema } from '../../src/server/schemas/auth.schema.ts';
import { parseCookieHeader } from '../../src/server/utils/cookies.ts';

describe('Argon2id password hashing', () => {
  it('hashes with Argon2id prefix and verifies matching passwords', async () => {
    const hash = await hashPassword('StrongPass123');
    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(await verifyPassword(hash, 'StrongPass123')).toBe(true);
    expect(await verifyPassword(hash, 'WrongPass123')).toBe(false);
    expect(await verifyPassword(null, 'StrongPass123')).toBe(false);
    expect(await verifyPassword('malformed-hash', 'StrongPass123')).toBe(false);
  });

  it('uses unique random salts per hash', async () => {
    const h1 = await hashPassword('StrongPass123');
    const h2 = await hashPassword('StrongPass123');
    expect(h1).not.toBe(h2);
  });
});

describe('Session crypto helpers', () => {
  it('generates distinct high-entropy tokens and deterministic SHA-256 hashes', () => {
    const t1 = generateSessionToken();
    const t2 = generateSessionToken();
    expect(t1.length).toBeGreaterThanOrEqual(40);
    expect(t1).not.toBe(t2);
    expect(hashSessionToken(t1)).toHaveLength(64);
    expect(hashSessionToken(t1)).toBe(hashSessionToken(t1));
    expect(hashSessionToken(t1)).not.toBe(hashSessionToken(t2));
  });
});

describe('Cookie header parsing', () => {
  it('parses multiple cookies and handles values containing =', () => {
    const parsed = parseCookieHeader('foo=bar; levelup_session=abc==def; other=hello%20world');
    expect(parsed).toEqual({
      foo: 'bar',
      levelup_session: 'abc==def',
      other: 'hello world',
    });
  });
});

describe('Auth Zod schemas', () => {
  it('validates registration rules and normalizes email', () => {
    const ok = registerSchema.safeParse({
      name: '  Aarav Mehta  ',
      email: '  AARAV@EXAMPLE.COM ',
      password: 'Password123',
    });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.name).toBe('Aarav Mehta');
      expect(ok.data.email).toBe('aarav@example.com');
    }

    const weak = registerSchema.safeParse({
      name: 'Aarav',
      email: 'aarav@example.com',
      password: 'alllowercasepassword',
    });
    expect(weak.success).toBe(false);
  });

  it('rejects empty login password and invalid email', () => {
    expect(loginSchema.safeParse({ email: 'bad', password: 'x' }).success).toBe(false);
    expect(loginSchema.safeParse({ email: 'a@b.com', password: '' }).success).toBe(false);
  });
});
