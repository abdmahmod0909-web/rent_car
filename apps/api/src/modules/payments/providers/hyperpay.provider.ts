import { createDecipheriv } from 'crypto';
import { amountString, type CheckoutInput, type CheckoutResult, type FetchLike, type ParsedWebhook, type PaymentProvider, type StatusResult } from './provider.interface';

export interface HyperPayConfig { baseUrl: string; entityId: string; accessToken: string; webhookSecretHex?: string }

const SUCCESS = /^(000\.000\.|000\.100\.1|000\.[36])/;
const PENDING = /^(000\.200|800\.400\.5|100\.400\.500)/;
const form = (o: Record<string, string | undefined>) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined) as [string, string][]).toString();

/**
 * HyperPay / OPPWA COPYandPAY adapter. Written against the public OPPWA docs (v1 REST); verify it end-to-end with
 * your test entity before going live. Apple Pay / Google Pay appear in the same widget when enabled for the entity.
 */
export class HyperPayProvider implements PaymentProvider {
  readonly name = 'hyperpay';
  readonly methods = ['CARD', 'APPLE_PAY', 'GOOGLE_PAY'] as const;
  constructor(private readonly cfg: HyperPayConfig, private readonly http: FetchLike = fetch as never) {}

  private headers() {
    return { Authorization: `Bearer ${this.cfg.accessToken}`, 'Content-Type': 'application/x-www-form-urlencoded' };
  }

  async checkout(i: CheckoutInput): Promise<CheckoutResult> {
    const res = await this.http(`${this.cfg.baseUrl}/v1/checkouts`, {
      method: 'POST', headers: this.headers(),
      body: form({
        entityId: this.cfg.entityId, amount: amountString(i.amountFils, i.currency), currency: i.currency, paymentType: 'DB',
        merchantTransactionId: i.paymentId, 'customer.email': i.customer.email ?? undefined, 'customer.givenName': i.customer.name,
        notificationUrl: i.webhookUrl, 'customParameters[bookingRef]': i.bookingRef,
      }),
    });
    const j = await res.json();
    if (!res.ok || !j.id || !/^000\.200/.test(j.result?.code ?? '')) throw new Error(`HyperPay checkout failed: ${j.result?.description ?? res.status}`);
    const brands = i.method === 'APPLE_PAY' ? 'APPLEPAY' : i.method === 'GOOGLE_PAY' ? 'GOOGLEPAY' : 'VISA MASTER';
    return { providerRef: j.id, status: 'PENDING', widget: { scriptUrl: `${this.cfg.baseUrl}/v1/paymentWidgets.js?checkoutId=${j.id}`, checkoutId: j.id, brands }, raw: j };
  }

  async fetchStatus(checkoutId: string): Promise<StatusResult> {
    const res = await this.http(`${this.cfg.baseUrl}/v1/checkouts/${encodeURIComponent(checkoutId)}/payment?entityId=${encodeURIComponent(this.cfg.entityId)}`, { headers: this.headers() });
    const j = await res.json();
    return { ...this.map(j.result?.code), providerPaymentId: j.id, raw: j };
  }

  private map(code?: string): { status: StatusResult['status'] } {
    if (!code) return { status: 'PENDING' };
    if (SUCCESS.test(code)) return { status: 'CAPTURED' };
    if (PENDING.test(code)) return { status: 'PENDING' };
    return { status: 'FAILED' };
  }

  async refund(paymentId: string, amountFils: number, currency: string): Promise<{ providerRef: string }> {
    const res = await this.http(`${this.cfg.baseUrl}/v1/payments/${encodeURIComponent(paymentId)}`, {
      method: 'POST', headers: this.headers(),
      body: form({ entityId: this.cfg.entityId, amount: amountString(amountFils, currency), currency, paymentType: 'RF' }),
    });
    const j = await res.json();
    if (!res.ok || !SUCCESS.test(j.result?.code ?? '')) throw new Error(`HyperPay refund failed: ${j.result?.description ?? res.status}`);
    return { providerRef: j.id };
  }

  /** HyperPay webhooks are AES-256-GCM encrypted: key = hex secret, IV and auth tag in headers, body = hex ciphertext. */
  parseWebhook(raw: Buffer, headers: Record<string, string | string[] | undefined>): ParsedWebhook | null {
    if (!this.cfg.webhookSecretHex) throw new Error('HYPERPAY_WEBHOOK_SECRET is not configured');
    const iv = String(headers['x-initialization-vector'] ?? '');
    const tag = String(headers['x-authentication-tag'] ?? '');
    if (!iv || !tag) throw new Error('Missing webhook encryption headers');
    const d = createDecipheriv('aes-256-gcm', Buffer.from(this.cfg.webhookSecretHex, 'hex'), Buffer.from(iv, 'hex'));
    d.setAuthTag(Buffer.from(tag, 'hex')); // throws on tampering
    const body = JSON.parse(Buffer.concat([d.update(Buffer.from(raw.toString('utf8').trim(), 'hex')), d.final()]).toString('utf8'));
    if (body.type !== 'PAYMENT' && body.type !== 'REGISTRATION') return null;
    const p = body.payload ?? {};
    if (p.paymentType && !['DB', 'CP'].includes(p.paymentType)) return null; // ignore refunds etc.
    return { eventId: `${p.id}:${p.result?.code}`, paymentId: p.merchantTransactionId, providerRef: p.id, ...this.map(p.result?.code) };
  }
}
