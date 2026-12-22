import { eq } from 'drizzle-orm';
import { db, type Database } from '../../db/index.ts';
import { users } from '../../db/schema.ts';
import type { PublicUser } from '../types/api.ts';

export interface AuthUserRecord extends PublicUser {
  passwordHash: string | null;
}

export interface CreateUserInput {
  name: string;
  email: string;
  passwordHash: string;
  track?: string;
}

export interface UpsertFirebaseUserInput {
  firebaseUid: string;
  email: string;
  name: string;
}

export interface UserRepository {
  findPublicById(id: string): Promise<PublicUser | null>;
  findPublicByEmail(email: string): Promise<PublicUser | null>;
  findAuthByEmail(email: string): Promise<AuthUserRecord | null>;
  create(input: CreateUserInput): Promise<PublicUser>;
  upsertFirebaseUser(input: UpsertFirebaseUserInput): Promise<PublicUser>;
}

const PUBLIC_USER_SELECT = {
  id: users.id,
  name: users.name,
  email: users.email,
  track: users.track,
  pointsBalance: users.pointsBalance,
  createdAt: users.createdAt,
  updatedAt: users.updatedAt,
};

function toPublicUser(row: {
  id: string;
  name: string;
  email: string;
  track: string;
  pointsBalance: number;
  createdAt: Date;
  updatedAt: Date;
}): PublicUser {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    track: row.track,
    pointsBalance: row.pointsBalance,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function isUniqueViolationError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { code?: unknown; cause?: unknown };
  if (candidate.code === '23505') return true;
  if (candidate.cause && typeof candidate.cause === 'object') {
    return (candidate.cause as { code?: unknown }).code === '23505';
  }
  return false;
}

export function createUserRepository(database: Database = db): UserRepository {
  return {
    async findPublicById(id: string): Promise<PublicUser | null> {
      try {
        const rows = await database
          .select(PUBLIC_USER_SELECT)
          .from(users)
          .where(eq(users.id, id))
          .limit(1);
        return rows[0] ? toPublicUser(rows[0]) : null;
      } catch (error) {
        console.error('Database query failed (user.findPublicById):', error);
        throw new Error('Database query failed. Please try again later.', { cause: error });
      }
    },

    async findPublicByEmail(email: string): Promise<PublicUser | null> {
      try {
        const rows = await database
          .select(PUBLIC_USER_SELECT)
          .from(users)
          .where(eq(users.email, email))
          .limit(1);
        return rows[0] ? toPublicUser(rows[0]) : null;
      } catch (error) {
        console.error('Database query failed (user.findPublicByEmail):', error);
        throw new Error('Database query failed. Please try again later.', { cause: error });
      }
    },

    async findAuthByEmail(email: string): Promise<AuthUserRecord | null> {
      try {
        const rows = await database
          .select({
            ...PUBLIC_USER_SELECT,
            passwordHash: users.passwordHash,
          })
          .from(users)
          .where(eq(users.email, email))
          .limit(1);
        const row = rows[0];
        if (!row) return null;
        return {
          ...toPublicUser(row),
          passwordHash: row.passwordHash,
        };
      } catch (error) {
        console.error('Database query failed (user.findAuthByEmail):', error);
        throw new Error('Database query failed. Please try again later.', { cause: error });
      }
    },

    async create(input: CreateUserInput): Promise<PublicUser> {
      try {
        const rows = await database
          .insert(users)
          .values({
            name: input.name,
            email: input.email,
            passwordHash: input.passwordHash,
            ...(input.track ? { track: input.track } : {}),
          })
          .returning(PUBLIC_USER_SELECT);
        if (!rows[0]) {
          throw new Error('Insert returned no row.');
        }
        return toPublicUser(rows[0]);
      } catch (error) {
        if (isUniqueViolationError(error)) {
          throw new Error('UNIQUE_EMAIL_CONFLICT', { cause: error });
        }
        console.error('Database query failed (user.create):', error);
        throw new Error('Database query failed. Please try again later.', { cause: error });
      }
    },

    async upsertFirebaseUser(input: UpsertFirebaseUserInput): Promise<PublicUser> {
      try {
        const rows = await database
          .insert(users)
          .values({
            firebaseUid: input.firebaseUid,
            email: input.email,
            name: input.name,
          })
          .onConflictDoUpdate({
            target: users.firebaseUid,
            set: {
              email: input.email,
              updatedAt: new Date(),
            },
          })
          .returning(PUBLIC_USER_SELECT);
        if (!rows[0]) {
          throw new Error('Upsert returned no row.');
        }
        return toPublicUser(rows[0]);
      } catch (error) {
        if (isUniqueViolationError(error)) {
          try {
            const existing = await database
              .select({
                ...PUBLIC_USER_SELECT,
                firebaseUid: users.firebaseUid,
              })
              .from(users)
              .where(eq(users.email, input.email))
              .limit(1);
            const match = existing[0];
            if (match) {
              if (!match.firebaseUid || match.firebaseUid === input.firebaseUid) {
                const updated = await database
                  .update(users)
                  .set({
                    firebaseUid: input.firebaseUid,
                    updatedAt: new Date(),
                  })
                  .where(eq(users.id, match.id))
                  .returning(PUBLIC_USER_SELECT);
                if (updated[0]) return toPublicUser(updated[0]);
              }
              throw new Error('FIREBASE_EMAIL_CONFLICT');
            }
          } catch (linkError) {
            if (linkError instanceof Error && linkError.message === 'FIREBASE_EMAIL_CONFLICT') {
              throw linkError;
            }
            console.error('Database query failed (user.upsertFirebaseUser link):', linkError);
            throw new Error('Database query failed. Please try again later.', { cause: linkError });
          }
        }
        console.error('Database query failed (user.upsertFirebaseUser):', error);
        throw new Error('Database query failed. Please try again later.', { cause: error });
      }
    },
  };
}
