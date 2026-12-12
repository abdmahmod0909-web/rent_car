import Stripe from 'stripe';
import type { CheckoutInput, CheckoutResult, ParsedWebhook, PaymentProvider, StatusResult } from './provider.interface';

/**
 * Stripe adapter (alternative gateway). Supports Stripe Connect: when the store has a connected account the platform
 * fee is taken as application_fee_amount. NOTE: Stripe does not support every currency/account country (e.g. JOD);
 * check your Stripe account before using it, or set DEFAULT_CURRENCY accordingly.
 */
export class StripeProvider implements PaymentProvider {
  readonly name = 'stripe';
  readonly methods = ['CARD', 'APPLE_PAY', 'GOOGLE_PAY'] as const; // wallets via the Payment Element
  private readonly stripe: Stripe;
  constructor(secretKey: string, private readonly webhookSecret?: string, client?: Stripe) {
    this.stripe = client ?? new Stripe(secretKey);
  }

  async checkout(i: CheckoutInput): Promise<CheckoutResult> {
    const pi = await this.stripe.paymentIntents.create(
      {
        amount: i.amountFils, // Stripe minor units: JOD = 1/1000, matching our fils
        currency: i.currency.toLowerCase(),
        automatic_payment_methods: { enabled: true },
        metadata: { paymentId: i.paymentId, bookingRef: i.bookingRef },
        receipt_email: i.customer.email ?? undefined,
        ...(i.split?.storeAccountId && { application_fee_amount: i.split.platformFeeFils, transfer_data: { destination: i.split.storeAccountId } }),
      },
      { idempotencyKey: i.idempotencyKey },
    );
    return { providerRef: pi.id, status: 'PENDING', clientSecret: pi.client_secret ?? undefined, raw: { id: pi.id } };
  }

  async fetchStatus(id: string): Promise<StatusResult> {
    const pi = await this.stripe.paymentIntents.retrieve(id);
    const status = pi.status === 'succeeded' ? 'CAPTURED' : pi.status === 'canceled' ? 'FAILED' : 'PENDING';
    return { status, providerPaymentId: pi.id };
  }

  async refund(id: string, amountFils: number): Promise<{ providerRef: string }> {
    const r = await this.stripe.refunds.create({ payment_intent: id, amount: amountFils });
    return { providerRef: r.id };
  }

  parseWebhook(raw: Buffer, headers: Record<string, string | string[] | undefined>): ParsedWebhook | null {
    if (!this.webhookSecret) throw new Error('STRIPE_WEBHOOK_SECRET is not configured');
    const ev = this.stripe.webhooks.constructEvent(raw, String(headers['stripe-signature'] ?? ''), this.webhookSecret); // throws if invalid
    if (ev.type !== 'payment_intent.succeeded' && ev.type !== 'payment_intent.payment_failed') return null;
    const pi = ev.data.object as Stripe.PaymentIntent;
    return { eventId: ev.id, paymentId: pi.metadata?.paymentId, providerRef: pi.id, status: ev.type === 'payment_intent.succeeded' ? 'CAPTURED' : 'FAILED' };
  }
}
