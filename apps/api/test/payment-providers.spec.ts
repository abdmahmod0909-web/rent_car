/** Unit tests of the gateway adapters against faked HTTP and real signature algorithms. */
import { createCipheriv, createHmac, randomBytes } from 'crypto';
import Stripe from 'stripe';
import { HyperPayProvider } from '../src/modules/payments/providers/hyperpay.provider';
import { PayTabsProvider } from '../src/modules/payments/providers/paytabs.provider';
import { amountString, type CheckoutInput } from '../src/modules/payments/providers/provider.interface';
import { StripeProvider } from '../src/modules/payments/providers/stripe.provider';

const input: CheckoutInput = {
  paymentId: 'pay_1', bookingRef: 'RG-1', amountFils: 274_000, currency: 'JOD', method: 'CARD',
  customer: { name: 'Sami', email: 's@x.com' }, returnUrl: 'https://app/return', webhookUrl: 'https://api/hook', idempotencyKey: 'k',
};
const fakeHttp = (responses: any[]) => {
  const calls: { url: string; init?: any }[] = [];
  const fn = async (url: string, init?: any) => { calls.push({ url, init }); const r = responses.shift(); return { ok: r.ok ?? true, status: r.status ?? 200, json: async () => r.body }; };
  return { fn: fn as any, calls };
};

describe('amount formatting', () => {
  it('JOD uses 3 decimals, other currencies 2', () => {
    expect(amountString(274_000, 'JOD')).toBe('274.000');
    expect(amountString(274_000, 'USD')).toBe('274.00');
  });
});

describe('HyperPay', () => {
  const cfg = { baseUrl: 'https://eu-test.oppwa.com', entityId: 'ent', accessToken: 'tok', webhookSecretHex: randomBytes(32).toString('hex') };

  it('creates a checkout and returns the widget', async () => {
    const h = fakeHttp([{ body: { id: 'CHK1', result: { code: '000.200.100' } } }]);
    const r = await new HyperPayProvider(cfg, h.fn).checkout(input);
    expect(r).toMatchObject({ providerRef: 'CHK1', status: 'PENDING', widget: { checkoutId: 'CHK1', brands: 'VISA MASTER' } });
    expect(h.calls[0]!.url).toBe('https://eu-test.oppwa.com/v1/checkouts');
    expect(h.calls[0]!.init.headers.Authorization).toBe('Bearer tok');
    const body = new URLSearchParams(h.calls[0]!.init.body);
    expect(body.get('amount')).toBe('274.000');
    expect(body.get('paymentType')).toBe('DB');
    expect(body.get('merchantTransactionId')).toBe('pay_1');
  });

  it('shows Apple Pay / Google Pay brands', async () => {
    const h = fakeHttp([{ body: { id: 'C', result: { code: '000.200.100' } } }, { body: { id: 'C', result: { code: '000.200.100' } } }]);
    const p = new HyperPayProvider(cfg, h.fn);
    expect((await p.checkout({ ...input, method: 'APPLE_PAY' })).widget!.brands).toBe('APPLEPAY');
    expect((await p.checkout({ ...input, method: 'GOOGLE_PAY' })).widget!.brands).toBe('GOOGLEPAY');
  });

  it('maps result codes', async () => {
    const h = fakeHttp([{ body: { id: 'P1', result: { code: '000.100.110' } } }, { body: { result: { code: '000.200.000' } } }, { body: { result: { code: '800.100.151' } } }]);
    const p = new HyperPayProvider(cfg, h.fn);
    expect(await p.fetchStatus('CHK1')).toMatchObject({ status: 'CAPTURED', providerPaymentId: 'P1' });
    expect((await p.fetchStatus('CHK1')).status).toBe('PENDING');
    expect((await p.fetchStatus('CHK1')).status).toBe('FAILED');
  });

  it('refunds with paymentType RF', async () => {
    const h = fakeHttp([{ body: { id: 'R1', result: { code: '000.100.110' } } }]);
    expect(await new HyperPayProvider(cfg, h.fn).refund('P1', 50_000, 'JOD')).toEqual({ providerRef: 'R1' });
    expect(new URLSearchParams(h.calls[0]!.init.body).get('paymentType')).toBe('RF');
  });

  it('decrypts AES-GCM webhooks and rejects tampering', () => {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', Buffer.from(cfg.webhookSecretHex, 'hex'), iv);
    const enc = Buffer.concat([c.update(JSON.stringify({ type: 'PAYMENT', payload: { id: 'P9', paymentType: 'DB', merchantTransactionId: 'pay_1', result: { code: '000.100.110' } } })), c.final()]);
    const headers = { 'x-initialization-vector': iv.toString('hex'), 'x-authentication-tag': c.getAuthTag().toString('hex') };
    const p = new HyperPayProvider(cfg);
    expect(p.parseWebhook(Buffer.from(enc.toString('hex')), headers)).toMatchObject({ paymentId: 'pay_1', providerRef: 'P9', status: 'CAPTURED' });
    const bad = Buffer.from(enc); bad[0] = bad[0]! ^ 1;
    expect(() => p.parseWebhook(Buffer.from(bad.toString('hex')), headers)).toThrow();
  });
});

describe('PayTabs', () => {
  const cfg = { baseUrl: 'https://secure-jordan.paytabs.com', profileId: '123', serverKey: 'SERVERKEY' };
  const sign = (body: string) => createHmac('sha256', cfg.serverKey).update(body).digest('hex');

  it('creates a hosted payment page request', async () => {
    const h = fakeHttp([{ body: { tran_ref: 'TST1', redirect_url: 'https://pay/x' } }]);
    const r = await new PayTabsProvider(cfg, h.fn).checkout(input);
    expect(r).toMatchObject({ providerRef: 'TST1', redirectUrl: 'https://pay/x', status: 'PENDING' });
    const sent = JSON.parse(h.calls[0]!.init.body);
    expect(sent).toMatchObject({ profile_id: 123, tran_type: 'sale', cart_id: 'pay_1', cart_amount: 274, cart_currency: 'JOD' });
    expect(h.calls[0]!.init.headers.Authorization).toBe('SERVERKEY');
  });

  it('verifies the HMAC signature of webhooks', () => {
    const body = JSON.stringify({ tran_ref: 'TST1', cart_id: 'pay_1', tran_type: 'Sale', payment_result: { response_status: 'A' } });
    const p = new PayTabsProvider(cfg);
    expect(p.parseWebhook(Buffer.from(body), { signature: sign(body) })).toMatchObject({ paymentId: 'pay_1', status: 'CAPTURED' });
    expect(() => p.parseWebhook(Buffer.from(body), { signature: 'deadbeef' })).toThrow('Invalid webhook signature');
    expect(() => p.parseWebhook(Buffer.from(body + ' '), { signature: sign(body) })).toThrow(); // body altered
  });

  it('refund and status', async () => {
    const h = fakeHttp([{ body: { tran_ref: 'RF1', payment_result: { response_status: 'A' } } }, { body: { payment_result: { response_status: 'D' } } }]);
    const p = new PayTabsProvider(cfg, h.fn);
    expect(await p.refund('TST1', 10_000, 'JOD')).toEqual({ providerRef: 'RF1' });
    expect((await p.fetchStatus('TST1')).status).toBe('FAILED');
  });
});

describe('Stripe', () => {
  const secret = 'whsec_test';
  const fakeStripe = { paymentIntents: { create: jest.fn(async () => ({ id: 'pi_1', client_secret: 'cs_1' })) }, webhooks: new Stripe('sk_test_x').webhooks, refunds: { create: jest.fn(async () => ({ id: 're_1' })) } } as unknown as Stripe;

  it('creates a payment intent with a Connect application fee when the store has an account', async () => {
    const p = new StripeProvider('sk_test_x', secret, fakeStripe);
    const r = await p.checkout({ ...input, split: { platformFeeFils: 4_500, storeAccountId: 'acct_1' } });
    expect(r).toMatchObject({ providerRef: 'pi_1', clientSecret: 'cs_1' });
    expect((fakeStripe.paymentIntents.create as jest.Mock).mock.calls[0]![0]).toMatchObject({ amount: 274_000, currency: 'jod', application_fee_amount: 4_500, transfer_data: { destination: 'acct_1' }, metadata: { paymentId: 'pay_1' } });
  });

  it('verifies webhook signatures', () => {
    const payload = JSON.stringify({ id: 'evt_1', type: 'payment_intent.succeeded', data: { object: { id: 'pi_1', metadata: { paymentId: 'pay_1' } } } });
    const header = new Stripe('sk_test_x').webhooks.generateTestHeaderString({ payload, secret });
    const p = new StripeProvider('sk_test_x', secret, fakeStripe);
    expect(p.parseWebhook(Buffer.from(payload), { 'stripe-signature': header })).toMatchObject({ eventId: 'evt_1', paymentId: 'pay_1', status: 'CAPTURED' });
    expect(() => p.parseWebhook(Buffer.from(payload), { 'stripe-signature': 't=1,v1=bad' })).toThrow();
  });
});
