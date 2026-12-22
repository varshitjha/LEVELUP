import { hash, verify, type Options } from '@node-rs/argon2';

// OWASP-aligned Argon2id parameters (algorithm: 2 === Argon2id, 19 MiB memory, 2 iterations, 1 lane)
const ARGON2ID_OPTIONS: Options = {
  algorithm: 2,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
  outputLen: 32,
};

export async function hashPassword(plainPassword: string): Promise<string> {
  return hash(plainPassword, ARGON2ID_OPTIONS);
}

export async function verifyPassword(
  storedHash: string | null | undefined,
  candidatePassword: string
): Promise<boolean> {
  if (!storedHash || !candidatePassword) {
    return false;
  }
  try {
    return await verify(storedHash, candidatePassword, ARGON2ID_OPTIONS);
  } catch {
    return false;
  }
}
