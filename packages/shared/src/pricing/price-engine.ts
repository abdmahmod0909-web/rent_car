import type { CarPrices, PriceLine, PriceUnit } from './types';

const UNIT_DAYS: Record<PriceUnit, number> = { DAY: 1, WEEK: 7, MONTH: 30 };

export interface Combination {
  months: number;
  weeks: number;
  extraDays: number;
  total: number;
  lines: PriceLine[];
}

/**
 * Cheapest way to cover `days` days using day/week/month prices.
 * Overshoot is allowed: 6 days may be billed as 1 week if the weekly price is lower.
 * Examples (day=100, week=500): 10 days → 1 week + 3 days = 800 ; 6 days → 1 week = 500.
 * Ties prefer larger units (fewer line items).
 */
export function cheapestCombination(days: number, prices: CarPrices): Combination {
  if (!Number.isInteger(days) || days < 1) throw new Error('days must be a positive integer');
  const options = ([
    { unit: 'MONTH', span: UNIT_DAYS.MONTH, price: prices.perMonth ?? Infinity },
    { unit: 'WEEK', span: UNIT_DAYS.WEEK, price: prices.perWeek ?? Infinity },
    { unit: 'DAY', span: 1, price: prices.perDay },
  ] as { unit: PriceUnit; span: number; price: number }[]).filter((o) => Number.isFinite(o.price));

  // f[n] = min cost to cover n days; negative n costs 0 (overshoot).
  const f: number[] = new Array(days + 1).fill(Infinity);
  const choice: PriceUnit[] = new Array(days + 1);
  f[0] = 0;
  for (let n = 1; n <= days; n++) {
    for (const o of options) {
      const prev = f[Math.max(0, n - o.span)] as number;
      const cost = prev + o.price;
      if (cost < (f[n] as number)) {
        f[n] = cost;
        choice[n] = o.unit;
      }
    }
  }

  const counts: Record<PriceUnit, number> = { DAY: 0, WEEK: 0, MONTH: 0 };
  let n = days;
  while (n > 0) {
    const u = choice[n] as PriceUnit;
    counts[u]++;
    n -= UNIT_DAYS[u];
  }

  const unitPrice: Record<PriceUnit, number> = {
    DAY: prices.perDay,
    WEEK: prices.perWeek ?? 0,
    MONTH: prices.perMonth ?? 0,
  };
  const lines: PriceLine[] = (['MONTH', 'WEEK', 'DAY'] as PriceUnit[])
    .filter((u) => counts[u] > 0)
    .map((u) => ({ unit: u, count: counts[u], unitPrice: unitPrice[u], amount: counts[u] * unitPrice[u] }));

  return {
    months: counts.MONTH,
    weeks: counts.WEEK,
    extraDays: counts.DAY,
    total: f[days] as number,
    lines,
  };
}
