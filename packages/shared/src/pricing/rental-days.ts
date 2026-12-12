const DAY_MS = 24 * 60 * 60 * 1000;

/** Rental days = ceil(duration / 24h), minimum 1. A 25h rental bills as 2 days. */
export function rentalDays(start: Date, end: Date): number {
  const ms = end.getTime() - start.getTime();
  if (!(ms > 0)) throw new Error('End must be after start');
  return Math.max(1, Math.ceil(ms / DAY_MS));
}
