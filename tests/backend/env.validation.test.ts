import { describe, expect, it } from 'vitest';
import { validateRuntimeEnv } from '../../src/server/config/env.ts';

describe('Runtime environment validation', () => {
  it('flags missing required PostgreSQL credentials', () => {
    const res = validateRuntimeEnv({ NODE_ENV: 'production' });
    expect(res.missingRequired).toEqual([
      'SQL_HOST',
      'SQL_USER',
      'SQL_PASSWORD',
      'SQL_DB_NAME',
    ]);
    expect(res.warnings.length).toBeGreaterThanOrEqual(2);
  });

  it('passes cleanly when all required database, AI, and CORS vars are configured', () => {
    const res = validateRuntimeEnv({
      NODE_ENV: 'production',
      SQL_HOST: '/cloudsql/example',
      SQL_USER: 'app_user',
      SQL_PASSWORD: 'configured',
      SQL_DB_NAME: 'levelup',
      GEMINI_API_KEY: 'configured',
      CORS_ALLOWED_ORIGINS: 'https://levelup.example.com',
    });
    expect(res.missingRequired).toEqual([]);
    expect(res.warnings).toEqual([]);
  });

  it('warns when wildcard CORS origin is supplied in production', () => {
    const res = validateRuntimeEnv({
      NODE_ENV: 'production',
      SQL_HOST: '/cloudsql/example',
      SQL_USER: 'app_user',
      SQL_PASSWORD: 'configured',
      SQL_DB_NAME: 'levelup',
      GEMINI_API_KEY: 'configured',
      CORS_ALLOWED_ORIGINS: '*',
    });
    expect(res.missingRequired).toEqual([]);
    expect(res.warnings.some((w) => w.includes('Wildcard'))).toBe(true);
  });
});
