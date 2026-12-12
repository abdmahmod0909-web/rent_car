export type ProviderStatus = 'PENDING' | 'CAPTURED' | 'FAILED';

export interface CheckoutInput {
  /** Our Payment.id – used as the merchant reference so webhooks can be matched back. */
  paymentId: string;
  bookingRef: string;
  amountFils: number;
  currency: string;
  method: 'CARD' | 'APPLE_PAY' | 'GOOGLE_PAY';
  customer: { name: string; email?: string | null; phone?: string | null };
  returnUrl: string;
  webhookUrl: string;
  idempotencyKey: string;
  /** Gateways with native split payments (Stripe Connect) use this; others rely on the ledger. */
  split?: { platformFeeFils: number; storeAccountId?: string | null };
}

export interface CheckoutResult {
  providerRef: string;
  status: ProviderStatus;
  /** Hosted payment page (PayTabs) */
  redirectUrl?: string;
  /** Embedded widget (HyperPay): load `scriptUrl`, render a form with class="paymentWidgets" data-brands */
  widget?: { scriptUrl: string; checkoutId: string; brands: string };
  /** Stripe Payment Element */
  clientSecret?: string;
  raw?: unknown;
}

export interface StatusResult {
  status: ProviderStatus;
  /** The id to use for refunds, when different from the checkout id. */
  providerPaymentId?: string;
  raw?: unknown;
}

export interface ParsedWebhook {
  eventId: string;
  paymentId?: string; // our Payment.id (merchant reference)
  providerRef?: string;
  status: ProviderStatus;
}

export interface PaymentProvider {
  readonly name: string;
  /** Methods this gateway can serve through the same checkout (wallets are enabled in the gateway account). */
  readonly methods: ReadonlyArray<'CARD' | 'APPLE_PAY' | 'GOOGLE_PAY'>;
  checkout(input: CheckoutInput): Promise<CheckoutResult>;
  fetchStatus(providerRef: string): Promise<StatusResult>;
  refund(providerRef: string, amountFils: number, currency: string, reason?: string): Promise<{ providerRef: string }>;
  /** Verify the signature and parse. Return null for events we don't care about; throw on a bad signature. */
  parseWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): ParsedWebhook | null;
}

export type FetchLike = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<{ ok: boolean; status: number; json(): Promise<any> }>;

/** JOD/KWD/BHD/OMR use 3 decimals; most others 2. */
export const minorDigits = (currency: string) => (['JOD', 'KWD', 'BHD', 'OMR'].includes(currency) ? 3 : 2);
export const amountString = (fils: number, currency: string) => (fils / 1000).toFixed(minorDigits(currency));
