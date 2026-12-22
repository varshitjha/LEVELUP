import { and, eq, gt, lt } from 'drizzle-orm';
import { db, type Database } from '../../db/index.ts';
import { sessions } from '../../db/schema.ts';

export interface SessionRecord {
  id: string;
  userId: string;
  expiresAt: Date;
  createdAt: Date;
}

export interface CreateSessionInput {
  tokenHash: string;
  userId: string;
  expiresAt: Date;
}

export interface SessionRepository {
  create(input: CreateSessionInput): Promise<SessionRecord>;
  findValidByTokenHash(tokenHash: string, now?: Date): Promise<SessionRecord | null>;
  deleteByTokenHash(tokenHash: string): Promise<void>;
  deleteById(id: string): Promise<void>;
  deleteExpired(now?: Date): Promise<number>;
}

const SESSION_SELECT = {
  id: sessions.id,
  userId: sessions.userId,
  expiresAt: sessions.expiresAt,
  createdAt: sessions.createdAt,
};

export function createSessionRepository(database: Database = db): SessionRepository {
  return {
    async create(input: CreateSessionInput): Promise<SessionRecord> {
      try {
        const rows = await database
          .insert(sessions)
          .values({
            tokenHash: input.tokenHash,
            userId: input.userId,
            expiresAt: input.expiresAt,
          })
          .returning(SESSION_SELECT);
        if (!rows[0]) {
          throw new Error('Insert session returned no row.');
        }
        return rows[0];
      } catch (error) {
        console.error('Database query failed (session.create):', error);
        throw new Error('Database query failed. Please try again later.', { cause: error });
      }
    },

    async findValidByTokenHash(tokenHash: string, now = new Date()): Promise<SessionRecord | null> {
      try {
        const rows = await database
          .select(SESSION_SELECT)
          .from(sessions)
          .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)))
          .limit(1);
        return rows[0] ?? null;
      } catch (error) {
        console.error('Database query failed (session.findValidByTokenHash):', error);
        throw new Error('Database query failed. Please try again later.', { cause: error });
      }
    },

    async deleteByTokenHash(tokenHash: string): Promise<void> {
      try {
        await database.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
      } catch (error) {
        console.error('Database query failed (session.deleteByTokenHash):', error);
        throw new Error('Database query failed. Please try again later.', { cause: error });
      }
    },

    async deleteById(id: string): Promise<void> {
      try {
        await database.delete(sessions).where(eq(sessions.id, id));
      } catch (error) {
        console.error('Database query failed (session.deleteById):', error);
        throw new Error('Database query failed. Please try again later.', { cause: error });
      }
    },

    async deleteExpired(now = new Date()): Promise<number> {
      try {
        const deleted = await database
          .delete(sessions)
          .where(lt(sessions.expiresAt, now))
          .returning({ id: sessions.id });
        return deleted.length;
      } catch (error) {
        console.error('Database query failed (session.deleteExpired):', error);
        throw new Error('Database query failed. Please try again later.', { cause: error });
      }
    },
  };
}
