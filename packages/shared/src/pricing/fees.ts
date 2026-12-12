import { percentOf } from './money';

/**
 * Platform fee.
 *  base 'total'    = (subtotal - discount) + delivery      (tax and deposit EXCLUDED)
 *  base 'subtotal' = (subtotal - discount)                 (delivery, tax, deposit EXCLUDED)
 */
export function platformFee(
  netSubtotal: number,
  deliveryFee: number,
  percent: number,
  base: 'total' | 'subtotal',
): number {
  const b = base === 'total' ? netSubtotal + deliveryFee : netSubtotal;
  return percentOf(b, percent);
}

export interface CancellationTier {
  hoursBefore: number;
  refundPercent: number;
}

export const DEFAULT_CANCELLATION_POLICY: CancellationTier[] = [
  { hoursBefore: 48, refundPercent: 100 },
  { hoursBefore: 24, refundPercent: 50 },
  { hoursBefore: 0, refundPercent: 0 },
];

/** Refund (fils) of the rental amount. Highest matching tier wins. Deposit is always fully released separately. */
export function cancellationRefund(
  paidFils: number,
  hoursUntilPickup: number,
  policy: CancellationTier[] = DEFAULT_CANCELLATION_POLICY,
): number {
  const tier = [...policy].sort((a, b) => b.hoursBefore - a.hoursBefore).find((t) => hoursUntilPickup >= t.hoursBefore);
  return tier ? percentOf(paidFils, tier.refundPercent) : 0;
}
