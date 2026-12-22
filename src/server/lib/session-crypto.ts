import { createHash, randomBytes } from 'node:crypto';

/**
 * Generates a cryptographically strong 256-bit opaque session identifier
 * encoded as URL-safe base64.
 */
export function generateSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * Stores only the SHA-256 hex digest in PostgreSQL so database read access
 * cannot be used to impersonate active browser sessions.
 */
export function hashSessionToken(rawToken: string): string {
  return createHash('sha256').update(rawToken, 'utf8').digest('hex');
}
