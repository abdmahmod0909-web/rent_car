export type DiscountType = 'PERCENTAGE' | 'FIXED';
export type DiscountAppliesTo = 'ALL' | 'DAY' | 'WEEK' | 'MONTH';
export type PriceUnit = 'DAY' | 'WEEK' | 'MONTH';

export interface CarPrices {
  /** all in fils */
  perDay: number;
  perWeek?: number | null;
  perMonth?: number | null;
}

export interface DiscountInput {
  id: string;
  name: string;
  type: DiscountType;
  /** PERCENTAGE: 0-100 ; FIXED: fils */
  value: number;
  startsAt: Date;
  endsAt: Date;
  minDays: number;
  appliesTo: DiscountAppliesTo;
  active: boolean;
  promoCode?: string | null;
  stackable: boolean;
}

export interface DeliveryConfig {
  enabled: boolean;
  feeType: 'FREE' | 'FIXED' | 'PER_KM';
  fixedFee?: number | null; // fils
  perKmFee?: number | null; // fils per km
  maxRadiusKm?: number | null;
}

export interface QuoteInput {
  start: Date;
  end: Date;
  prices: CarPrices;
  discounts?: DiscountInput[];
  promoCode?: string | null;
  taxEnabled: boolean;
  taxPercent: number;
  /** distance in km store→customer location; only for delivery. Used for return too if separate. */
  delivery?: { config: DeliveryConfig; distanceKm: number; legs: 1 | 2 } | null;
  depositFils?: number | null;
  /** Accepted chat offer: replaces computed subtotal and/or adds a discount. */
  offer?: { customSubtotalFils?: number | null; discount?: { type: DiscountType; value: number } | null } | null;
  platformFeePercent: number;
  platformFeeBase: 'total' | 'subtotal';
}

export interface PriceLine {
  unit: PriceUnit;
  count: number;
  unitPrice: number;
  amount: number;
}

export interface AppliedDiscount {
  discountId: string;
  name: string;
  amount: number;
}

export interface Quote {
  days: number;
  lines: PriceLine[];
  months: number;
  weeks: number;
  extraDays: number;
  subtotal: number;
  discountTotal: number;
  discountsApplied: AppliedDiscount[];
  netSubtotal: number; // subtotal - discount
  taxPercent: number;
  taxAmount: number;
  deliveryFee: number;
  deposit: number;
  /** Amount payable for the rental (net + tax + delivery). Deposit is held separately. */
  total: number;
  platformFeePercent: number;
  platformFeeAmount: number;
  storeNet: number;
}
