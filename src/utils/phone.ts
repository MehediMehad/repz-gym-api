export const BD_PHONE_REGEX = /^(?:\+?88)?(01[3-9]\d{8})$/;

/**
 * Normalizes Bangladeshi mobile numbers into consistent 11-digit local format (01XXXXXXXXX).
 * Returns null if invalid.
 */
export function normalizeBdPhone(raw: string): string | null {
  const cleaned = raw.replace(/[\s\-()]/g, '');
  const match = BD_PHONE_REGEX.exec(cleaned);
  return match ? match[1] : null;
}

export function normalizeTrxId(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}
