// The daily calendar. A day is a Pacific-time calendar date; puzzle #1 is EPOCH. Every game in the
// shell shares this numbering so the four daily posts agree on the day.

export const EPOCH = '2026-12-08';
export const TIME_ZONE = 'America/Los_Angeles';
const DAY_MS = 86_400_000;

const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });

/** The Pacific calendar date of a moment, as "YYYY-MM-DD". */
export function pacificDate(now: Date): string {
  return fmt.format(now);
}

function epochDay(date: string): number {
  return Math.round(Date.parse(`${date}T00:00:00Z`) / DAY_MS);
}

/** Puzzle number of a calendar date. Dates before EPOCH count as puzzle 1 (pre-launch test posts). */
export function dayOfDate(date: string): number {
  return Math.max(1, epochDay(date) - epochDay(EPOCH) + 1);
}

/** Today's puzzle number. */
export function todayDay(now: Date): number {
  return dayOfDate(pacificDate(now));
}

export function isDayNumber(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n < 100_000;
}
