const MS_PER_DAY = 86_400_000;

/**
 * Parses a YYYY-MM-DD string (or Date) into a UTC-midnight Date so calendar-day
 * math is immune to local timezone offsets and DST transitions.
 */
export function parseDateOnlyUtc(value?: string | Date | null): Date | null {
  if (!value) return null;

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
  }

  const trimmed = String(value).trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const dt = new Date(Date.UTC(year, month - 1, day));
    if (
      dt.getUTCFullYear() !== year ||
      dt.getUTCMonth() !== month - 1 ||
      dt.getUTCDate() !== day
    ) {
      return null;
    }
    return dt;
  }

  const fallback = new Date(trimmed);
  if (Number.isNaN(fallback.getTime())) return null;
  return new Date(
    Date.UTC(fallback.getUTCFullYear(), fallback.getUTCMonth(), fallback.getUTCDate())
  );
}

/**
 * Calculates inclusive rental duration in calendar days:
 * - 30 Dec to 30 Dec = 1 day
 * - 30 Dec to 31 Dec = 2 days
 * - 30 Dec to 1 Jan  = 3 days
 * Returns 0 if either date is invalid or endDate is earlier than startDate.
 */
export function calculateInclusiveRentalDays(
  startDate?: string | Date | null,
  endDate?: string | Date | null
): number {
  const start = parseDateOnlyUtc(startDate);
  const end = parseDateOnlyUtc(endDate);
  if (!start || !end) return 0;

  const diffMs = end.getTime() - start.getTime();
  if (diffMs < 0) return 0;

  return Math.round(diffMs / MS_PER_DAY) + 1;
}

/**
 * Formats a UTC date-only offset relative to "today" in YYYY-MM-DD format.
 */
export function addDaysToDateString(dateStr: string, days: number): string {
  const base = parseDateOnlyUtc(dateStr);
  if (!base) return dateStr;
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

/**
 * Returns today's calendar date (YYYY-MM-DD) in the given business timezone.
 */
export function getTodayDateString(timeZone = "Asia/Kolkata"): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}
