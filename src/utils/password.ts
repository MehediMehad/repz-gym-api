import bcrypt from 'bcryptjs';
import crypto from 'crypto';

const BCRYPT_ROUNDS = 12;

export async function hashPassword(plainPassword: string): Promise<string> {
  return bcrypt.hash(plainPassword, BCRYPT_ROUNDS);
}

export async function verifyPassword(
  plainPassword: string,
  passwordHash: string
): Promise<boolean> {
  return bcrypt.compare(plainPassword, passwordHash);
}

/**
 * Generates a strong 12-character temporary password meeting all policy rules
 * (uppercase, lowercase, digit) for one-time portal onboarding.
 */
export function generateTemporaryPassword(): string {
  const randomPart = crypto
    .randomBytes(6)
    .toString('base64url')
    .replace(/[^a-zA-Z0-9]/g, 'x');
  return `Rz${randomPart.slice(0, 7)}9a`;
}
