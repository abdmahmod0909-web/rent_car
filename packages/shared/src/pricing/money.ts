import { CURRENCY_MINOR_UNITS } from '../constants';

/** Convert a decimal amount (number or string like "12.500") to integer minor units (fils). */
export function toFils(amount: number | string): number {
  const n = typeof amount === 'string' ? Number(amount) : amount;
  if (!Number.isFinite(n)) throw new Error(`Invalid amount: ${amount}`);
  return Math.round(n * CURRENCY_MINOR_UNITS);
}

export function fromFils(fils: number): number {
  return fils / CURRENCY_MINOR_UNITS;
}

/** "12.500" – string suitable for Prisma Decimal. */
export function filsToDecimalString(fils: number): string {
  return (fils / CURRENCY_MINOR_UNITS).toFixed(3);
}

/** percent may have 2 decimals (e.g. 16 or 2.5). Rounds half up. */
export function percentOf(fils: number, percent: number): number {
  return Math.round((fils * percent) / 100);
}
