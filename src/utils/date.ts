/**
 * Returns the current calendar date in Asia/Dhaka (UTC+6) as a UTC midnight Date
 * suitable for storing in Postgres `@db.Date` columns.
 */
export function getDhakaDateOnly(date = new Date()): Date {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const dateString = formatter.format(date); // YYYY-MM-DD
  return new Date(`${dateString}T00:00:00.000Z`);
}

/**
 * Parses a YYYY-MM-DD string into a UTC midnight Date, falling back to today in Asia/Dhaka.
 */
export function parseDateOnly(dateString?: string): Date {
  if (dateString && /^\d{4}-\d{2}-\d{2}$/.test(dateString)) {
    const parsed = new Date(`${dateString}T00:00:00.000Z`);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }
  return getDhakaDateOnly();
}

export function formatDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}
