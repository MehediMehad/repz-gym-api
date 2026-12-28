import crypto from 'crypto';

/**
 * Generates a human-friendly unique member code, e.g. RG-2026-4821A9.
 */
export function generateMemberCode(): string {
  const year = new Date().getUTCFullYear();
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `RG-${year}-${suffix}`;
}

/**
 * Generates a unique digital receipt number, e.g. RCP-2026-4821A9.
 */
export function generateReceiptNumber(): string {
  const year = new Date().getUTCFullYear();
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `RCP-${year}-${suffix}`;
}

/**
 * Generates a cryptographically strong, URL-safe unique QR attendance token.
 */
export function generateQrToken(): string {
  return crypto.randomBytes(24).toString('base64url');
}
