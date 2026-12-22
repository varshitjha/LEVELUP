import type { Response } from 'express';

export function parseCookieHeader(header: string | undefined): Record<string, string> {
  if (!header) return {};
  const result: Record<string, string> = {};
  for (const part of header.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const rawValue = part.slice(eqIndex + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(rawValue);
    } catch {
      result[key] = rawValue;
    }
  }
  return result;
}

export interface SessionCookieOptions {
  name: string;
  token: string;
  maxAgeSeconds: number;
  partitioned?: boolean;
}

/**
 * Writes an HttpOnly session cookie using attributes compatible with both
 * HTTPS deployments and embedded cross-site preview frames.
 * We intentionally emit Set-Cookie directly (HttpOnly; Secure; SameSite=None; Partitioned)
 * rather than relying on SameSite=Lax or express-session's trust-proxy gate.
 */
export function setSessionCookie(res: Response, options: SessionCookieOptions): void {
  const maxAge = Math.max(0, Math.floor(options.maxAgeSeconds));
  const attrs = [
    `${options.name}=${encodeURIComponent(options.token)}`,
    'Path=/',
    'HttpOnly',
    'Secure',
    'SameSite=None',
    `Max-Age=${maxAge}`,
  ];
  if (options.partitioned !== false) {
    attrs.push('Partitioned');
  }
  res.append('Set-Cookie', attrs.join('; '));
}

export function clearSessionCookie(res: Response, name: string): void {
  const attrs = [
    `${name}=`,
    'Path=/',
    'HttpOnly',
    'Secure',
    'SameSite=None',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
    'Partitioned',
  ];
  res.append('Set-Cookie', attrs.join('; '));
}
