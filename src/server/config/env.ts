export interface ServerConfig {
  port: number;
  nodeEnv: string;
  isProduction: boolean;
  sessionCookieName: string;
  sessionTtlMs: number;
  corsAllowedOrigins: string[];
  loginRateLimitMax: number;
  loginRateLimitWindowMs: number;
}

function parsePositiveInt(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parseAllowedOrigins(raw: string | undefined): string[] {
  const defaults = ['http://localhost:3000', 'http://127.0.0.1:3000'];
  if (!raw) return defaults;
  const items = raw
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter((origin) => origin.length > 0 && origin !== '*');
  return items.length > 0 ? items : defaults;
}

export function loadServerConfig(): ServerConfig {
  const nodeEnv = process.env['NODE_ENV'] ?? 'development';
  const sessionTtlHours = parsePositiveInt(process.env['SESSION_TTL_HOURS'], 168);

  return {
    port: parsePositiveInt(process.env['PORT'], 3000),
    nodeEnv,
    isProduction: nodeEnv === 'production',
    sessionCookieName: process.env['SESSION_COOKIE_NAME']?.trim() || 'levelup_session',
    sessionTtlMs: sessionTtlHours * 60 * 60 * 1000,
    corsAllowedOrigins: parseAllowedOrigins(process.env['CORS_ALLOWED_ORIGINS']),
    loginRateLimitMax: parsePositiveInt(process.env['LOGIN_RATE_LIMIT_MAX'], 10),
    loginRateLimitWindowMs: parsePositiveInt(process.env['LOGIN_RATE_LIMIT_WINDOW_MS'], 15 * 60 * 1000),
  };
}

export interface RuntimeEnvValidationResult {
  missingRequired: string[];
  warnings: string[];
}

export function validateRuntimeEnv(
  env: NodeJS.ProcessEnv = process.env
): RuntimeEnvValidationResult {
  const requiredKeys = ['SQL_HOST', 'SQL_USER', 'SQL_PASSWORD', 'SQL_DB_NAME'] as const;
  const missingRequired = requiredKeys.filter((key) => !env[key]?.trim());
  const warnings: string[] = [];

  if (!env['GEMINI_API_KEY']?.trim()) {
    warnings.push(
      'GEMINI_API_KEY is not set. AI Study Planner generation will return 503 AI_NOT_CONFIGURED until configured.'
    );
  }

  if (env['NODE_ENV'] === 'production') {
    const corsRaw = env['CORS_ALLOWED_ORIGINS']?.trim();
    if (!corsRaw) {
      warnings.push(
        'CORS_ALLOWED_ORIGINS is not set in production; defaulting to localhost origins only.'
      );
    } else if (corsRaw.split(',').some((o) => o.trim() === '*')) {
      warnings.push('Wildcard (*) in CORS_ALLOWED_ORIGINS is ignored for credentialed requests.');
    }
  }

  return { missingRequired, warnings };
}

