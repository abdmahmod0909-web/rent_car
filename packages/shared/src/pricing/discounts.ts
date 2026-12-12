import type { AppliedDiscount, DiscountInput, PriceLine, PriceUnit } from './types';

export function isDiscountEligible(d: DiscountInput, start: Date, days: number, promoCode?: string | null): boolean {
  if (!d.active) return false;
  if (start < d.startsAt || start > d.endsAt) return false;
  if (days < d.minDays) return false;
  if (d.promoCode && d.promoCode.toLowerCase() !== (promoCode ?? '').trim().toLowerCase()) return false;
  return true;
}

function eligibleBase(d: DiscountInput, lines: PriceLine[], subtotal: number): number {
  if (d.appliesTo === 'ALL') return subtotal;
  return lines.filter((l) => l.unit === d.appliesTo).reduce((s, l) => s + l.amount, 0);
}

function rawAmount(d: DiscountInput, base: number): number {
  if (base <= 0) return 0;
  return d.type === 'PERCENTAGE' ? Math.round((base * d.value) / 100) : Math.min(d.value, base);
}

/**
 * RULE: the single best NON-stackable discount applies (largest amount).
 * Discounts flagged `stackable` always apply on top of it (sorted largest first).
 * Total discount is capped at the subtotal, so the price never goes negative.
 */
export function applyDiscounts(
  discounts: DiscountInput[],
  lines: PriceLine[],
  subtotal: number,
  start: Date,
  days: number,
  promoCode?: string | null,
): { total: number; applied: AppliedDiscount[] } {
  const scored = discounts
    .filter((d) => isDiscountEligible(d, start, days, promoCode))
    .map((d) => ({ d, amount: rawAmount(d, eligibleBase(d, lines, subtotal)) }))
    .filter((x) => x.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  const best = scored.find((x) => !x.d.stackable);
  const picked = [...(best ? [best] : []), ...scored.filter((x) => x.d.stackable)];

  let remaining = subtotal;
  const applied: AppliedDiscount[] = [];
  for (const { d, amount } of picked) {
    const a = Math.min(amount, remaining);
    if (a <= 0) continue;
    remaining -= a;
    applied.push({ discountId: d.id, name: d.name, amount: a });
  }
  return { total: subtotal - remaining, applied };
}

const UNIT_SPAN: Record<PriceUnit, number> = { DAY: 1, WEEK: 7, MONTH: 30 };

/** Display price for one unit (a day, a week or a month) after the best public discount. Promo-code discounts are never shown. */
export function discountedUnitPrice(unit: PriceUnit, price: number, discounts: DiscountInput[], now: Date): number {
  const lines: PriceLine[] = [{ unit, count: 1, unitPrice: price, amount: price }];
  return price - applyDiscounts(discounts, lines, price, now, UNIT_SPAN[unit], null).total;
}
