import { applyDiscounts } from './discounts';
import { deliveryFeeForLeg } from './delivery';
import { platformFee } from './fees';
import { percentOf } from './money';
import { cheapestCombination } from './price-engine';
import { rentalDays } from './rental-days';
import type { AppliedDiscount, Quote, QuoteInput } from './types';

/**
 * Single source of truth for booking prices. Runs identically on client (preview) and server (authoritative).
 * Order: cheapest combo → discounts → tax on (subtotal - discount) → + delivery → fee.
 * With an accepted chat offer: customSubtotal replaces the computed subtotal and regular
 * store discounts are NOT applied (the offer is the final negotiated price); an offer discount is applied instead.
 */
export function computeQuote(input: QuoteInput): Quote {
  const days = rentalDays(input.start, input.end);
  const combo = cheapestCombination(days, input.prices);

  const customSubtotal = input.offer?.customSubtotalFils ?? null;
  const subtotal = customSubtotal ?? combo.total;

  let discountTotal = 0;
  let discountsApplied: AppliedDiscount[] = [];

  if (input.offer) {
    const od = input.offer.discount;
    if (od) {
      const amt = Math.min(subtotal, od.type === 'PERCENTAGE' ? percentOf(subtotal, od.value) : od.value);
      discountTotal = amt;
      discountsApplied = [{ discountId: 'OFFER', name: 'Special offer', amount: amt }];
    }
  } else {
    const r = applyDiscounts(input.discounts ?? [], combo.lines, subtotal, input.start, days, input.promoCode);
    discountTotal = r.total;
    discountsApplied = r.applied;
  }

  const netSubtotal = subtotal - discountTotal;
  const taxPercent = input.taxEnabled ? input.taxPercent : 0;
  const taxAmount = percentOf(netSubtotal, taxPercent);

  const deliveryFee = input.delivery
    ? input.delivery.distancesKm.reduce((sum, km) => sum + deliveryFeeForLeg(input.delivery!.config, km), 0)
    : 0;

  const deposit = input.depositFils ?? 0;
  const total = netSubtotal + taxAmount + deliveryFee;
  const fee = platformFee(netSubtotal, deliveryFee, input.platformFeePercent, input.platformFeeBase);

  return {
    days,
    lines: combo.lines,
    months: combo.months,
    weeks: combo.weeks,
    extraDays: combo.extraDays,
    subtotal,
    discountTotal,
    discountsApplied,
    netSubtotal,
    taxPercent,
    taxAmount,
    deliveryFee,
    deposit,
    total,
    platformFeePercent: input.platformFeePercent,
    platformFeeAmount: fee,
    storeNet: total - fee,
  };
}
