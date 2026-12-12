import { createHmac, timingSafeEqual } from 'crypto';
import { amountString, type CheckoutInput, type CheckoutResult, type FetchLike, type ParsedWebhook, type PaymentProvider, type StatusResult } from './provider.interface';

export interface PayTabsConfig { baseUrl: string; profileId: string; serverKey: string }

/** PayTabs (hosted payment page) adapter. Verify with your PayTabs test profile before going live. */
export class PayTabsProvider implements PaymentProvider {
  readonly name = 'paytabs';
  readonly methods = ['CARD', 'APPLE_PAY', 'GOOGLE_PAY'] as const; // wallets show on the hosted page when enabled on the profile
  constructor(private readonly cfg: PayTabsConfig, private readonly http: FetchLike = fetch as never) {}

  private async post(path: string, body: object) {
    const res = await this.http(`${this.cfg.baseUrl}${path}`, {
      method: 'POST', headers: { Authorization: this.cfg.serverKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ profile_id: Number(this.cfg.profileId), ...body }),
    });
    return { ok: res.ok, status: res.status, json: await res.json() };
  }

  async checkout(i: CheckoutInput): Promise<CheckoutResult> {
    const r = await this.post('/payment/request', {
      tran_type: 'sale', tran_class: 'ecom', cart_id: i.paymentId, cart_description: `Booking ${i.bookingRef}`, cart_currency: i.currency,
      cart_amount: Number(amountString(i.amountFils, i.currency)), callback: i.webhookUrl, return: i.returnUrl, hide_shipping: true,
      customer_details: { name: i.customer.name, email: i.customer.email ?? undefined, phone: i.customer.phone ?? undefined },
    });
    if (!r.ok || !r.json.redirect_url) throw new Error(`PayTabs checkout failed: ${r.json.message ?? r.status}`);
    return { providerRef: r.json.tran_ref, status: 'PENDING', redirectUrl: r.json.redirect_url, raw: r.json };
  }

  async fetchStatus(tranRef: string): Promise<StatusResult> {
    const r = await this.post('/payment/query', { tran_ref: tranRef });
    const code = r.json.payment_result?.response_status as string | undefined;
    return { status: code === 'A' ? 'CAPTURED' : code === 'P' || !code ? 'PENDING' : 'FAILED', providerPaymentId: tranRef, raw: r.json };
  }

  async refund(tranRef: string, amountFils: number, currency: string, reason = 'Refund'): Promise<{ providerRef: string }> {
    const r = await this.post('/payment/request', {
      tran_type: 'refund', tran_class: 'ecom', tran_ref: tranRef, cart_id: `refund-${tranRef}-${amountFils}`, cart_currency: currency,
      cart_amount: Number(amountString(amountFils, currency)), cart_description: reason,
    });
    if (r.json.payment_result?.response_status !== 'A') throw new Error(`PayTabs refund failed: ${r.json.payment_result?.response_message ?? r.status}`);
    return { providerRef: r.json.tran_ref };
  }

  /** `signature` header = HMAC-SHA256(serverKey, raw body), hex. */
  parseWebhook(raw: Buffer, headers: Record<string, string | string[] | undefined>): ParsedWebhook | null {
    const sig = String(headers['signature'] ?? '');
    const expected = createHmac('sha256', this.cfg.serverKey).update(raw).digest('hex');
    const a = Buffer.from(sig), b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) throw new Error('Invalid webhook signature');
    const j = JSON.parse(raw.toString('utf8'));
    if (j.tran_type && j.tran_type !== 'Sale') return null; // ignore refunds etc.
    const code = j.payment_result?.response_status;
    return { eventId: `${j.tran_ref}:${code}`, paymentId: j.cart_id, providerRef: j.tran_ref, status: code === 'A' ? 'CAPTURED' : code === 'P' ? 'PENDING' : 'FAILED' };
  }
}
