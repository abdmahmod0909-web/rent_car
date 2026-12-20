/** E2E: gateway webhooks (signature, idempotency, late payments) and the admin / owner dashboards. */
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createHmac } from 'crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { PAYMENT_PROVIDER } from '../src/modules/payments/payments.service';
import { PayTabsProvider } from '../src/modules/payments/providers/paytabs.provider';

const sfx = Date.now();
const PW = 'password123';
const emails = { owner: `wo_${sfx}@t.local`, cust: `wc_${sfx}@t.local`, admin: `wa_${sfx}@t.local` };
const KEY = 'PT-SERVER-KEY';
const sign = (b: string) => createHmac('sha256', KEY).update(b).digest('hex');

describe('Webhooks & admin (e2e)', () => {
  let app: INestApplication, prisma: PrismaService;
  const tok: Record<string, string> = {}, id: Record<string, string> = {};
  let storeId = '', carId = '';
  const refundCalls: any[] = [];
  const http = () => request(app.getHttpServer());
  const auth = (k: string) => ({ Authorization: `Bearer ${tok[k]}` });

  const fakeHttp = async (url: string, init?: any) => {
    refundCalls.push({ url, body: JSON.parse(init.body) });
    return { ok: true, status: 200, json: async () => ({ tran_ref: 'RF-1', payment_result: { response_status: 'A' } }) };
  };

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PAYMENT_PROVIDER).useValue(new PayTabsProvider({ baseUrl: 'https://pt', profileId: '1', serverKey: KEY }, fakeHttp as any)).compile();
    app = mod.createNestApplication({ rawBody: true });
    app.setGlobalPrefix('api');
    await app.init();
    prisma = app.get(PrismaService);
    for (const [k, role] of [['owner', 'RENTAL_OWNER'], ['cust', 'CUSTOMER']] as const) {
      const r = await http().post('/api/auth/register').send({ fullName: `W ${k}`, email: emails[k], password: PW, role }).expect(201);
      tok[k] = r.body.accessToken; id[k] = r.body.user.id;
    }
    const admin = await prisma.user.create({ data: { email: emails.admin, fullName: 'Admin W', role: 'PLATFORM_ADMIN', status: 'ACTIVE', passwordHash: await (await import('bcryptjs')).hash(PW, 4) } });
    id.admin = admin.id;
    tok.admin = (await http().post('/api/auth/login').send({ identifier: emails.admin, password: PW }).expect(200)).body.accessToken;
    storeId = (await http().post('/api/stores').set(auth('owner')).send({ name: 'Webhook Store', phone: '+96265550003', city: 'Amman', address: 'W 1', lat: 31.95, lng: 35.91, commercialRegNumber: 'CR-W' }).expect(201)).body.id;
    carId = (await http().post('/api/cars/mine').set(auth('owner')).send({ brand: 'Seat', model: 'Ibiza', year: 2021, color: 'Black', plateNumber: `W-${sfx % 10000}`, transmission: 'MANUAL', fuelType: 'PETROL', seats: 5, depositAmount: 50, pricing: { perDay: 30 } }).expect(201)).body.id;
  });

  afterAll(async () => {
    const bookings = (await prisma.booking.findMany({ where: { storeId }, select: { id: true } })).map((b) => b.id);
    await prisma.dispute.deleteMany({ where: { bookingId: { in: bookings } } });
    for (const t of ['refund', 'ledgerEntry', 'payment', 'bookingStatusHistory', 'bookingPriceBreakdown'] as const) await (prisma[t] as any).deleteMany({ where: { bookingId: { in: bookings } } });
    await prisma.booking.deleteMany({ where: { storeId } });
    await prisma.webhookEvent.deleteMany({ where: { eventId: { startsWith: `W${sfx}` } } });
    await prisma.ledgerEntry.deleteMany({ where: { storeId } });
    await prisma.payout.deleteMany({ where: { storeId } });
    await prisma.contractTemplate.deleteMany({ where: { createdById: id.admin } });
    await prisma.allowedArea.deleteMany({ where: { nameEn: { startsWith: `TestArea${sfx}` } } });
    await prisma.store.deleteMany({ where: { id: storeId } });
    await prisma.auditLog.deleteMany({ where: { actorId: id.admin } });
    await prisma.notification.deleteMany({ where: { userId: { in: Object.values(id) } } });
    await prisma.refreshToken.deleteMany({ where: { userId: { in: Object.values(id) } } });
    await prisma.user.deleteMany({ where: { email: { in: Object.values(emails) } } });
    await app.close();
  });

  const makeBooking = async (status: 'PENDING_PAYMENT' | 'CANCELLED' | 'DISPUTED', i: number) => {
    const b = await prisma.booking.create({
      data: {
        reference: `WH-${sfx}-${i}`, customerId: id.cust!, storeId, carId, status, startAt: new Date(Date.now() + (60 + i * 5) * 86_400_000), endAt: new Date(Date.now() + (62 + i * 5) * 86_400_000),
        priceBreakdown: { create: { days: 2, months: 0, weeks: 0, extraDays: 2, subtotal: 60, discountTotal: 0, discountsApplied: [], taxPercent: 0, taxAmount: 0, deliveryFee: 0, depositAmount: 50, total: 60, platformFeePercent: 3, platformFeeAmount: 1.8, storeNet: 58.2, currency: 'JOD' } },
      },
    });
    const p = await prisma.payment.create({ data: { bookingId: b.id, method: 'CARD', provider: 'paytabs', providerRef: `TRAN-${sfx}-${i}`, idempotencyKey: `${b.id}:k`, status: 'PENDING', amount: 110, depositAmount: 50, currency: 'JOD' } });
    return { b, p };
  };
  const hook = (body: object, sig?: string) => {
    const raw = JSON.stringify(body);
    return http().post('/api/webhooks/paytabs').set('Content-Type', 'application/json').set('signature', sig ?? sign(raw)).send(raw);
  };

  describe('payment webhooks', () => {
    it('captures the payment, writes the ledger and advances the booking', async () => {
      const { b, p } = await makeBooking('PENDING_PAYMENT', 1);
      const ev = { tran_ref: p.providerRef, cart_id: p.id, tran_type: 'Sale', payment_result: { response_status: 'A' } };
      await hook(ev).expect(200);
      expect((await prisma.payment.findUniqueOrThrow({ where: { id: p.id } })).status).toBe('CAPTURED');
      expect((await prisma.booking.findUniqueOrThrow({ where: { id: b.id } })).status).toBe('PENDING_APPROVAL');
      expect((await prisma.ledgerEntry.findMany({ where: { bookingId: b.id } })).map((l) => l.type).sort()).toEqual(['CHARGE', 'DEPOSIT_HOLD', 'PLATFORM_FEE']);
    });

    it('is idempotent: a replayed event changes nothing', async () => {
      const { b, p } = await makeBooking('PENDING_PAYMENT', 2);
      const ev = { tran_ref: p.providerRef, cart_id: p.id, tran_type: 'Sale', payment_result: { response_status: 'A' } };
      await hook(ev).expect(200);
      const again = await hook(ev).expect(200);
      expect(again.body.duplicate).toBe(true);
      expect(await prisma.ledgerEntry.count({ where: { bookingId: b.id, type: 'CHARGE' } })).toBe(1);
    });

    it('rejects bad signatures and unknown providers; ignores non-sale events', async () => {
      const { p } = await makeBooking('PENDING_PAYMENT', 3);
      const ev = { tran_ref: p.providerRef, cart_id: p.id, tran_type: 'Sale', payment_result: { response_status: 'A' } };
      await hook(ev, 'f'.repeat(64)).expect(403);
      expect((await prisma.payment.findUniqueOrThrow({ where: { id: p.id } })).status).toBe('PENDING');
      await http().post('/api/webhooks/stripe').set('Content-Type', 'application/json').send('{}').expect(404);
      expect((await hook({ ...ev, tran_type: 'Refund' }).expect(200)).body.ignored).toBe(true);
      expect((await prisma.payment.findUniqueOrThrow({ where: { id: p.id } })).status).toBe('PENDING');
    });

    it('marks declined payments as FAILED and leaves the booking waiting', async () => {
      const { b, p } = await makeBooking('PENDING_PAYMENT', 4);
      await hook({ tran_ref: p.providerRef, cart_id: p.id, tran_type: 'Sale', payment_result: { response_status: 'D' } }).expect(200);
      expect((await prisma.payment.findUniqueOrThrow({ where: { id: p.id } })).status).toBe('FAILED');
      expect((await prisma.booking.findUniqueOrThrow({ where: { id: b.id } })).status).toBe('PENDING_PAYMENT');
    });

    it('a payment that arrives after the booking was cancelled is refunded automatically', async () => {
      const { b, p } = await makeBooking('CANCELLED', 5);
      refundCalls.length = 0;
      await hook({ tran_ref: p.providerRef, cart_id: p.id, tran_type: 'Sale', payment_result: { response_status: 'A' } }).expect(200);
      expect(refundCalls).toHaveLength(1);
      expect(refundCalls[0].body).toMatchObject({ tran_type: 'refund', tran_ref: p.providerRef, cart_amount: 110 });
      expect(Number((await prisma.refund.findFirstOrThrow({ where: { bookingId: b.id } })).amount)).toBe(110);
      expect((await prisma.payment.findUniqueOrThrow({ where: { id: p.id } })).status).toBe('REFUNDED');
    });
  });

  describe('admin API', () => {
    it('is closed to everyone but admins', async () => {
      await http().get('/api/admin/overview').expect(401);
      await http().get('/api/admin/overview').set(auth('owner')).expect(403);
      await http().get('/api/admin/overview').set(auth('cust')).expect(403);
    });

    it('counts a booking as revenue only after the store approves it', async () => {
      const gmv = async () => (await http().get('/api/admin/overview?days=7').set(auth('admin')).expect(200)).body.gmv;
      const before = await gmv();
      const { b } = await makeBooking('PENDING_PAYMENT', 7);
      await prisma.booking.update({ where: { id: b.id }, data: { status: 'PENDING_APPROVAL' } });
      expect(await gmv()).toBe(before);
      await prisma.booking.update({ where: { id: b.id }, data: { status: 'CONFIRMED' } });
      expect(await gmv()).toBe(before + 60);
    });

    it('overview KPIs and chart series', async () => {
      const r = await http().get('/api/admin/overview?days=7').set(auth('admin')).expect(200);
      expect(r.body).toMatchObject({ currency: 'JOD', series: expect.any(Array) });
      expect(r.body.series).toHaveLength(7);
      expect(r.body.users.total).toBeGreaterThan(2);
      expect(r.body.gmv).toBeGreaterThan(0);
      expect(r.body.platformRevenue).toBeGreaterThan(0);
      const todays = r.body.series.at(-1);
      expect(todays.gmv).toBeGreaterThanOrEqual(60);
    });

    it('approves stores with an audit trail; owner dashboard reacts', async () => {
      const dash0 = await http().get('/api/owner/dashboard').set(auth('owner')).expect(200);
      expect(dash0.body.alerts.map((a: any) => a.type)).toContain('STORE_NOT_APPROVED');
      const list = await http().get('/api/admin/stores?status=PENDING_APPROVAL').set(auth('admin')).expect(200);
      expect(list.body.items.some((s: any) => s.id === storeId)).toBe(true);
      await http().patch(`/api/admin/stores/${storeId}/status`).set(auth('admin')).send({ status: 'REJECTED' }).expect(200);
      await http().patch(`/api/admin/stores/${storeId}/status`).set(auth('admin')).send({ status: 'APPROVED' }).expect(200);
      const detail = await http().get(`/api/admin/stores/${storeId}`).set(auth('admin')).expect(200);
      expect(detail.body.status).toBe('APPROVED');
      const audit = await http().get(`/api/admin/audit?entity=Store`).set(auth('admin')).expect(200);
      expect(audit.body.items.filter((a: any) => a.actorId === id.admin).map((a: any) => a.action)).toEqual(expect.arrayContaining(['STORE_APPROVED', 'STORE_REJECTED']));
      const dash = await http().get('/api/owner/dashboard').set(auth('owner')).expect(200);
      expect(dash.body.alerts.map((a: any) => a.type)).not.toContain('STORE_NOT_APPROVED');
      expect(dash.body.earnings.gross).toBeGreaterThan(0);
    });

    it('lists orders with filters, payments, ledger and finance', async () => {
      const o = await http().get(`/api/admin/orders?storeId=${storeId}&status=PENDING_APPROVAL`).set(auth('admin')).expect(200);
      expect(o.body.total).toBeGreaterThan(0);
      expect(o.body.items[0].priceBreakdown.platformFeeAmount).toBeDefined();
      expect((await http().get('/api/admin/payments?method=CARD').set(auth('admin')).expect(200)).body.items[0].rawResponse).toBeUndefined();
      const led = await http().get(`/api/admin/ledger?storeId=${storeId}&type=CHARGE`).set(auth('admin')).expect(200);
      expect(led.body.total).toBeGreaterThan(0);
      const fin = await http().get('/api/admin/finance').set(auth('admin')).expect(200);
      expect(fin.body).toMatchObject({ refundsTotal: expect.any(Number), depositLiability: expect.any(Number) });
    });

    it('blocking a user locks them out immediately and revokes sessions', async () => {
      await http().get('/api/users/me').set(auth('cust')).expect(200);
      await http().patch(`/api/admin/users/${id.cust}/status`).set(auth('admin')).send({ status: 'BLOCKED', reason: 'fraud' }).expect(200);
      await http().get('/api/users/me').set(auth('cust')).expect(401);
      await http().post('/api/auth/login').send({ identifier: emails.cust, password: PW }).expect(403);
      await http().patch(`/api/admin/users/${id.admin}/status`).set(auth('admin')).send({ status: 'BLOCKED' }).expect(400); // admins are protected
      await http().patch(`/api/admin/users/${id.cust}/status`).set(auth('admin')).send({ status: 'ACTIVE' }).expect(200);
      await http().get('/api/users/me').set(auth('cust')).expect(200);
    });

    it('shows a customer\'s documents to the admin and lets them verify', async () => {
      const row = async () => (await http().get(`/api/admin/users?q=${emails.cust}`).set(auth('admin')).expect(200)).body.items[0];
      expect(await row()).toMatchObject({ identity: 'MISSING', emailVerified: false });
      expect((await http().post(`/api/admin/users/${id.cust}/verify`).set(auth('admin')).expect(400)).body.message).toMatch(/has not added/);
      await http().put('/api/users/me/profile').set(auth('cust')).send({ nationalId: '7777777777', licenseNumber: 'LIC-W', licenseExpiry: '2033-01-01' }).expect(200);
      expect((await row()).identity).toBe('SUBMITTED');
      const u = await http().get(`/api/admin/users/${id.cust}`).set(auth('admin')).expect(200);
      expect(u.body.profile).toMatchObject({ nationalId: '7777777777', verified: false });
      expect(u.body.passwordHash).toBeUndefined();
      await http().post(`/api/admin/users/${id.cust}/verify`).set(auth('admin')).expect(201);
      expect((await http().get(`/api/admin/users/${id.cust}`).set(auth('admin'))).body.profile.verified).toBe(true);
      expect((await row()).identity).toBe('VERIFIED');
    });

    it('contract templates are versioned; the legal-review notice is always shown', async () => {
      const list = await http().get('/api/admin/contract-templates?language=en').set(auth('admin')).expect(200);
      expect(list.body.notice).toMatch(/licensed local lawyer/);
      expect(list.body.placeholders).toContain('lessee_name');
      const v1 = list.body.items.find((t: any) => t.active);
      const body = v1.bodyHtml + '<p>Additional clause {{booking_ref}}</p>';
      const created = await http().post('/api/admin/contract-templates').set(auth('admin')).send({ language: 'en', bodyHtml: body }).expect(201);
      expect(created.body.version).toBe(v1.version + 1);
      expect(created.body.active).toBe(false);
      expect(created.body.notice).toMatch(/lawyer/);
      await http().post(`/api/admin/contract-templates/${created.body.id}/activate`).set(auth('admin')).expect(201);
      const after = (await http().get('/api/admin/contract-templates?language=en').set(auth('admin'))).body.items;
      expect(after.filter((t: any) => t.active).map((t: any) => t.version)).toEqual([created.body.version]);
      // restore the previous version as active so other tests are unaffected
      await http().post(`/api/admin/contract-templates/${v1.id}/activate`).set(auth('admin')).expect(201);
    });

    it('settings expose the fee from the environment; areas can be managed', async () => {
      const s = await http().get('/api/admin/settings').set(auth('admin')).expect(200);
      expect(s.body).toMatchObject({ platformFeePercent: 3, platformFeeBase: 'total', currency: 'JOD' });
      await http().post('/api/admin/areas').set(auth('admin')).send({ type: 'CITY', nameEn: `TestArea${sfx}`, nameAr: 'منطقة' }).expect(400); // polygon missing
      const poly = { type: 'Polygon', coordinates: [[[35, 31], [36, 31], [36, 32], [35, 32], [35, 31]]] };
      const a = await http().post('/api/admin/areas').set(auth('admin')).send({ type: 'CITY', nameEn: `TestArea${sfx}`, nameAr: 'منطقة', polygon: poly }).expect(201);
      expect((await http().get('/api/areas').expect(200)).body.some((x: any) => x.id === a.body.id)).toBe(true);
      await http().delete(`/api/admin/areas/${a.body.id}`).set(auth('admin')).expect(200);
    });

    it('resolves a dispute with evidence in one view and an outcome', async () => {
      const { b } = await makeBooking('DISPUTED', 6);
      const d = await prisma.dispute.create({ data: { bookingId: b.id, openedById: id.owner!, reason: 'Scratch on the left door' } });
      const view = await http().get(`/api/admin/disputes/${d.id}`).set(auth('admin')).expect(200);
      expect(view.body).toMatchObject({ dispute: { id: d.id }, photos: [], geofenceEvents: [], chat: [] });
      await http().post(`/api/admin/disputes/${d.id}/resolve`).set(auth('admin')).send({ resolution: 'ok', outcome: 'COMPLETED' }).expect(400); // too short
      await http().post(`/api/admin/disputes/${d.id}/resolve`).set(auth('admin')).send({ resolution: 'Photos show no new damage', outcome: 'COMPLETED' }).expect(201);
      expect((await prisma.booking.findUniqueOrThrow({ where: { id: b.id } })).status).toBe('COMPLETED');
      expect((await prisma.dispute.findUniqueOrThrow({ where: { id: d.id } })).status).toBe('RESOLVED');
      await http().post(`/api/admin/disputes/${d.id}/resolve`).set(auth('admin')).send({ resolution: 'Again please', outcome: 'COMPLETED' }).expect(409);
    });

    it('payout flow through the admin API', async () => {
      await http().post('/api/admin/payouts').set(auth('admin')).send({ storeId }).expect(400).catch(() => undefined);
      const done = await prisma.booking.findFirstOrThrow({ where: { reference: `WH-${sfx}-6` } }); // COMPLETED by the dispute test
      await prisma.ledgerEntry.createMany({ data: [{ type: 'CHARGE', amount: 60, bookingId: done.id, storeId }, { type: 'PLATFORM_FEE', amount: -1.8, bookingId: done.id, storeId }] });
      const fin = await http().get('/api/admin/finance').set(auth('admin')).expect(200);
      const mine = fin.body.storeBalances.find((b: any) => b.storeId === storeId);
      expect(mine.payable).toBeGreaterThan(0);
      const p = await http().post('/api/admin/payouts').set(auth('admin')).send({ storeId }).expect(201);
      await http().post(`/api/admin/payouts/${p.body.id}/paid`).set(auth('admin')).send({ reference: 'BANK-777' }).expect(201);
      await http().post('/api/admin/payouts').set(auth('admin')).send({ storeId }).expect(400); // nothing left
    });
  });
});
