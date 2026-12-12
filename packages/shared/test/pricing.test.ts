import { describe, expect, it } from 'vitest';
import {
  applyDiscounts, cancellationRefund, discountedUnitPrice, cheapestCombination, computeQuote, deliveryFeeForLeg,
  DeliveryNotAvailableError, platformFee, rentalDays, toFils, type DiscountInput, type QuoteInput,
} from '../src';

const d = (o: Partial<DiscountInput> = {}): DiscountInput => ({
  id: 'd1', name: 'Disc', type: 'PERCENTAGE', value: 10,
  startsAt: new Date('2026-01-01'), endsAt: new Date('2026-12-31'),
  minDays: 1, appliesTo: 'ALL', active: true, promoCode: null, stackable: false, ...o,
});
const prices = { perDay: 100, perWeek: 500, perMonth: 1500 };

describe('rentalDays', () => {
  it('rounds up and has min 1', () => {
    expect(rentalDays(new Date('2026-06-01T10:00Z'), new Date('2026-06-01T12:00Z'))).toBe(1);
    expect(rentalDays(new Date('2026-06-01T10:00Z'), new Date('2026-06-02T11:00Z'))).toBe(2);
    expect(() => rentalDays(new Date('2026-06-02'), new Date('2026-06-01'))).toThrow();
  });
});

describe('cheapestCombination', () => {
  it('10 days = 1 week + 3 days', () => {
    const c = cheapestCombination(10, prices);
    expect(c).toMatchObject({ weeks: 1, extraDays: 3, months: 0, total: 800 });
  });
  it('overshoots when weekly is cheaper than 6 days', () => {
    const c = cheapestCombination(6, prices);
    expect(c).toMatchObject({ weeks: 1, extraDays: 0, total: 500 });
  });
  it('uses per-day when weekly is not cheaper', () => {
    const c = cheapestCombination(10, { perDay: 50, perWeek: 400 });
    expect(c).toMatchObject({ weeks: 0, extraDays: 10, total: 500 });
  });
  it('month + week + days', () => {
    const c = cheapestCombination(40, prices); // 30 + 7 + 3
    expect(c).toMatchObject({ months: 1, weeks: 1, extraDays: 3, total: 1500 + 500 + 300 });
  });
  it('28 days prefers 4 weeks (2000) vs month 1500 overshoot', () => {
    expect(cheapestCombination(28, prices).total).toBe(1500);
  });
  it('day only', () => {
    expect(cheapestCombination(3, { perDay: 100 }).total).toBe(300);
  });
});

describe('discounts', () => {
  const lines = cheapestCombination(10, prices).lines;
  const start = new Date('2026-06-01');
  it('best single non-stackable wins', () => {
    const r = applyDiscounts([d({ id: 'a', value: 10 }), d({ id: 'b', value: 20 })], lines, 800, start, 10);
    expect(r.applied).toEqual([{ discountId: 'b', name: 'Disc', amount: 160 }]);
  });
  it('stackable adds on top', () => {
    const r = applyDiscounts([d({ id: 'a', value: 10 }), d({ id: 'b', value: 5, stackable: true })], lines, 800, start, 10);
    expect(r.total).toBe(80 + 40);
  });
  it('respects min days, window, active and promo code', () => {
    expect(applyDiscounts([d({ minDays: 11 })], lines, 800, start, 10).total).toBe(0);
    expect(applyDiscounts([d({ active: false })], lines, 800, start, 10).total).toBe(0);
    expect(applyDiscounts([d({ endsAt: new Date('2026-05-01') })], lines, 800, start, 10).total).toBe(0);
    expect(applyDiscounts([d({ promoCode: 'SAVE' })], lines, 800, start, 10).total).toBe(0);
    expect(applyDiscounts([d({ promoCode: 'SAVE' })], lines, 800, start, 10, 'save').total).toBe(80);
  });
  it('appliesTo WEEK only discounts weekly portion', () => {
    const r = applyDiscounts([d({ appliesTo: 'WEEK', value: 10 })], lines, 800, start, 10);
    expect(r.total).toBe(50);
  });
  it('fixed discount capped at subtotal', () => {
    expect(applyDiscounts([d({ type: 'FIXED', value: 5000 })], lines, 800, start, 10).total).toBe(800);
  });
});

describe('delivery', () => {
  it('free / fixed / per km / radius', () => {
    expect(deliveryFeeForLeg({ enabled: true, feeType: 'FREE' }, 5)).toBe(0);
    expect(deliveryFeeForLeg({ enabled: true, feeType: 'FIXED', fixedFee: 3000 }, 5)).toBe(3000);
    expect(deliveryFeeForLeg({ enabled: true, feeType: 'PER_KM', perKmFee: 500, maxRadiusKm: 20 }, 7.5)).toBe(3750);
    expect(() => deliveryFeeForLeg({ enabled: true, feeType: 'PER_KM', perKmFee: 500, maxRadiusKm: 5 }, 7)).toThrow(DeliveryNotAvailableError);
    expect(() => deliveryFeeForLeg({ enabled: false, feeType: 'FREE' }, 1)).toThrow(DeliveryNotAvailableError);
  });
});

describe('platform fee & cancellation', () => {
  it('3% of total base excludes tax and deposit', () => {
    expect(platformFee(100_000, 10_000, 3, 'total')).toBe(3300);
    expect(platformFee(100_000, 10_000, 3, 'subtotal')).toBe(3000);
  });
  it('refund tiers', () => {
    expect(cancellationRefund(10_000, 72)).toBe(10_000);
    expect(cancellationRefund(10_000, 30)).toBe(5_000);
    expect(cancellationRefund(10_000, 2)).toBe(0);
  });
});

describe('computeQuote', () => {
  const base: QuoteInput = {
    start: new Date('2026-06-01T10:00:00Z'),
    end: new Date('2026-06-11T10:00:00Z'), // 10 days
    prices: { perDay: toFils(20), perWeek: toFils(120), perMonth: toFils(400) },
    discounts: [d({ value: 10 })],
    taxEnabled: true, taxPercent: 16,
    delivery: { config: { enabled: true, feeType: 'FIXED', fixedFee: toFils(5) }, distancesKm: [4, 4] },
    depositFils: toFils(100),
    platformFeePercent: 3, platformFeeBase: 'total',
  };
  it('full breakdown', () => {
    const q = computeQuote(base);
    expect(q.subtotal).toBe(toFils(180)); // 120 + 3*20
    expect(q.discountTotal).toBe(toFils(18));
    expect(q.netSubtotal).toBe(toFils(162));
    expect(q.taxAmount).toBe(toFils(25.92));
    expect(q.deliveryFee).toBe(toFils(10));
    expect(q.total).toBe(toFils(162 + 25.92 + 10));
    expect(q.platformFeeAmount).toBe(Math.round(toFils(172) * 0.03));
    expect(q.storeNet + q.platformFeeAmount).toBe(q.total);
    expect(q.deposit).toBe(toFils(100));
  });
  it('tax disabled', () => {
    expect(computeQuote({ ...base, taxEnabled: false }).taxAmount).toBe(0);
  });
  it('offer overrides subtotal and skips store discounts', () => {
    const q = computeQuote({ ...base, offer: { customSubtotalFils: toFils(150) } });
    expect(q.subtotal).toBe(toFils(150));
    expect(q.discountTotal).toBe(0);
  });
  it('offer discount', () => {
    const q = computeQuote({ ...base, offer: { discount: { type: 'PERCENTAGE', value: 50 } } });
    expect(q.discountTotal).toBe(toFils(90));
  });
});

describe('discountedUnitPrice (struck-through display prices)', () => {
  const now = new Date('2026-06-01');
  it('applies the best matching discount per unit; promo-code discounts are excluded', () => {
    const list = [d({ id: 'a', value: 10 }), d({ id: 'p', value: 50, promoCode: 'X' }), d({ id: 'w', appliesTo: 'WEEK', value: 20 })];
    expect(discountedUnitPrice('DAY', 100, list, now)).toBe(90);
    expect(discountedUnitPrice('WEEK', 500, list, now)).toBe(400);
  });
  it('min days: a 3-day minimum does not discount the daily price', () => {
    expect(discountedUnitPrice('DAY', 100, [d({ minDays: 3 })], now)).toBe(100);
    expect(discountedUnitPrice('WEEK', 500, [d({ minDays: 3 })], now)).toBe(450);
  });
});
