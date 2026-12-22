import { hashPassword, verifyPassword } from '../lib/password.ts';
import { generateSessionToken, hashSessionToken } from '../lib/session-crypto.ts';
import { AppError } from '../middleware/error-handler.ts';
import type { SessionRepository } from '../repositories/session.repository.ts';
import type { UserRepository } from '../repositories/user.repository.ts';
import type { LoginInput, RegisterInput } from '../schemas/auth.schema.ts';
import type { PublicUser } from '../types/api.ts';

export interface AuthSessionResult {
  user: PublicUser;
  sessionToken: string;
  expiresAt: Date;
}

export interface AuthService {
  register(input: RegisterInput): Promise<AuthSessionResult>;
  login(input: LoginInput, existingRawToken?: string): Promise<AuthSessionResult>;
  logout(rawSessionToken?: string): Promise<void>;
  getMe(userId: string): Promise<PublicUser>;
  verifySessionToken(rawSessionToken: string): Promise<{ sessionId: string; userId: string } | null>;
  syncFirebaseUser(firebaseUid: string, email: string, name?: string): Promise<PublicUser>;
}

// Lazily initialized dummy hash so unknown-email login attempts still run Argon2id verification.
let dummyHashPromise: Promise<string> | null = null;
function getDummyPasswordHash(): Promise<string> {
  if (!dummyHashPromise) {
    dummyHashPromise = hashPassword('levelup-timing-guard-not-a-real-password-1!');
  }
  return dummyHashPromise;
}

export function createAuthService(deps: {
  userRepository: UserRepository;
  sessionRepository: SessionRepository;
  sessionTtlMs: number;
}): AuthService {
  const { userRepository, sessionRepository, sessionTtlMs } = deps;

  async function issueSession(userId: string): Promise<{ sessionToken: string; expiresAt: Date }> {
    const sessionToken = generateSessionToken();
    const tokenHash = hashSessionToken(sessionToken);
    const expiresAt = new Date(Date.now() + sessionTtlMs);
    await sessionRepository.create({ tokenHash, userId, expiresAt });
    return { sessionToken, expiresAt };
  }

  return {
    async register(input: RegisterInput): Promise<AuthSessionResult> {
      const normalizedEmail = input.email.trim().toLowerCase();
      const existing = await userRepository.findPublicByEmail(normalizedEmail);
      if (existing) {
        throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists.');
      }

      const passwordHash = await hashPassword(input.password);
      let user: PublicUser;
      try {
        user = await userRepository.create({
          name: input.name.trim(),
          email: normalizedEmail,
          passwordHash,
          track: input.track?.trim(),
        });
      } catch (error) {
        if (error instanceof Error && error.message === 'UNIQUE_EMAIL_CONFLICT') {
          throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists.');
        }
        throw error;
      }

      const session = await issueSession(user.id);
      return { user, ...session };
    },

    async login(input: LoginInput, existingRawToken?: string): Promise<AuthSessionResult> {
      const normalizedEmail = input.email.trim().toLowerCase();
      const account = await userRepository.findAuthByEmail(normalizedEmail);

      if (!account || !account.passwordHash) {
        const fallbackHash = await getDummyPasswordHash();
        await verifyPassword(fallbackHash, input.password);
        throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
      }

      const valid = await verifyPassword(account.passwordHash, input.password);
      if (!valid) {
        throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
      }

      // Prevent session fixation: invalidate any prior session token supplied on login
      if (existingRawToken) {
        await sessionRepository.deleteByTokenHash(hashSessionToken(existingRawToken));
      }

      const session = await issueSession(account.id);
      const publicUser: PublicUser = {
        id: account.id,
        name: account.name,
        email: account.email,
        track: account.track,
        pointsBalance: account.pointsBalance,
        createdAt: account.createdAt,
        updatedAt: account.updatedAt,
      };

      return { user: publicUser, ...session };
    },

    async logout(rawSessionToken?: string): Promise<void> {
      if (!rawSessionToken) return;
      await sessionRepository.deleteByTokenHash(hashSessionToken(rawSessionToken));
    },

    async getMe(userId: string): Promise<PublicUser> {
      const user = await userRepository.findPublicById(userId);
      if (!user) {
        throw new AppError(401, 'UNAUTHORIZED', 'Authentication required.');
      }
      return user;
    },

    async verifySessionToken(
      rawSessionToken: string
    ): Promise<{ sessionId: string; userId: string } | null> {
      if (!rawSessionToken || rawSessionToken.length < 20) return null;
      const tokenHash = hashSessionToken(rawSessionToken);
      const session = await sessionRepository.findValidByTokenHash(tokenHash, new Date());
      if (!session) return null;
      return { sessionId: session.id, userId: session.userId };
    },

    async syncFirebaseUser(firebaseUid: string, email: string, name?: string): Promise<PublicUser> {
      const normalizedEmail = email.trim().toLowerCase();
      const displayName = name?.trim() || normalizedEmail.split('@')[0] || 'LEVELUP Member';
      try {
        return await userRepository.upsertFirebaseUser({
          firebaseUid,
          email: normalizedEmail,
          name: displayName,
        });
      } catch (error) {
        if (error instanceof Error && error.message === 'FIREBASE_EMAIL_CONFLICT') {
          throw new AppError(
            409,
            'ACCOUNT_CONFLICT',
            'This email is already linked to a different sign-in provider.'
          );
        }
        throw error;
      }
    },
  };
}
