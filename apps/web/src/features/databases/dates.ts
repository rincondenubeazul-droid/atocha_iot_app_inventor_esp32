/** Calendar helpers on plain `YYYY-MM-DD` strings (no time zones involved). */

export function toISODate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function parseISODate(value: string): Date {
  const [y, m, d] = value.slice(0, 10).split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d));
}

export function addDays(value: string, days: number): string {
  const date = parseISODate(value);
  date.setUTCDate(date.getUTCDate() + days);
  return toISODate(date);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((parseISODate(to).getTime() - parseISODate(from).getTime()) / 86_400_000);
}

/** First day of the month of `value`. */
export function startOfMonth(value: string): string {
  return `${value.slice(0, 7)}-01`;
}

export function addMonths(value: string, months: number): string {
  const date = parseISODate(startOfMonth(value));
  date.setUTCMonth(date.getUTCMonth() + months);
  return toISODate(date);
}

/** 6 weeks × 7 days covering the month, weeks starting on Monday. */
export function monthGrid(month: string): string[] {
  const first = parseISODate(startOfMonth(month));
  const weekday = (first.getUTCDay() + 6) % 7; // Monday = 0
  const start = addDays(toISODate(first), -weekday);
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

/** Today in the user's local time zone. */
export function localToday(): string {
  const now = new Date();
  return toISODate(new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())));
}

/** Moves a date value so it starts on `day`, keeping its duration. */
export function moveDateValue(
  value: { start: string; end: string | null } | null,
  day: string,
): { start: string; end: string | null } {
  if (!value) return { start: day, end: null };
  const shift = daysBetween(value.start.slice(0, 10), day);
  const time = value.start.length > 10 ? value.start.slice(10) : "";
  return {
    start: day + time,
    end: value.end ? addDays(value.end.slice(0, 10), shift) + value.end.slice(10) : null,
  };
}
