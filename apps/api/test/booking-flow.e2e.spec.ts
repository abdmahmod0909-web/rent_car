/**
 * Full lifecycle against the real DB: profile → booking → contract → payment → approval → handover photos → ACTIVE →
 * tracking & geofence → return → completion → deposit/ledger → payout → review; plus cancellation, concurrency and expiry.
 */
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import sharp from 'sharp';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { BookingsService } from '../src/modules/bookings/bookings.service';
import { PaymentsService } from '../src/modules/payments/payments.service';
import { TrackingService } from '../src/modules/tracking/tracking.service';

const sfx = Date.now();
const PW = 'password123';
const emails = { owner: `bo_${sfx}@t.local`, cust: `bc_${sfx}@t.local`, other: `bx_${sfx}@t.local`, admin: `ba_${sfx}@t.local` };
const phone = `+96279${String(sfx).slice(-7)}`;
const days = (n: number, h = 0) => new Date(Date.now() + n * 86_400_000 + h * 3_600_000);
const SIG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

describe('Booking lifecycle (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok: Record<string, string> = {};
  const id: Record<string, string> = {};
  let storeId = '', carId = '', ammanId = '', jpeg: Buffer, bookingId = '';

  const http = () => request(app.getHttpServer());
  const auth = (k: string) => ({ Authorization: `Bearer ${tok[k]}` });

  const bookBody = (over: object = {}) => ({
    carId, start: days(3).toISOString(), end: days(8).toISOString(), allowedArea: { areaId: ammanId }, trackingConsent: true, ...over,
  });

  beforeAll(async () => {
    app = (await Test.createTestingModule({ imports: [AppModule] }).compile()).createNestApplication({ rawBody: true });
    app.setGlobalPrefix('api');
    await app.init();
    prisma = app.get(PrismaService);
    jpeg = await sharp({ create: { width: 800, height: 600, channels: 3, background: '#7799bb' } }).jpeg().toBuffer();
    ammanId = (await prisma.allowedArea.findFirst({ where: { nameEn: 'Amman' } }))!.id;

    const reg = async (k: string, email: string, role: string, extra: object = {}) => {
      const r = await http().post('/api/auth/register').send({ fullName: `Test ${k}`, email, password: PW, role, ...extra }).expect(201);
      tok[k] = r.body.accessToken; id[k] = r.body.user.id;
    };
    await reg('owner', emails.owner, 'RENTAL_OWNER');
    await reg('cust', emails.cust, 'CUSTOMER', { phone });
    await reg('other', emails.other, 'CUSTOMER');
    await prisma.user.update({ where: { id: id.cust! }, data: { phoneVerified: true, status: 'ACTIVE' } });
    await prisma.user.create({ data: { email: emails.admin, fullName: 'Adm', role: 'PLATFORM_ADMIN', status: 'ACTIVE' } });

    const s = await http().post('/api/stores').set(auth('owner')).send({
      name: 'Flow Rentals', phone: '+96265550001', city: 'Amman', address: 'Main St 1', lat: 31.95, lng: 35.91, commercialRegNumber: 'CR-FLOW',
      taxEnabled: true, taxPercent: 16, allowCashOnPickup: true,
    }).expect(201);
    storeId = s.body.id;
    await prisma.store.update({ where: { id: storeId }, data: { status: 'APPROVED' } });
    const c = await http().post('/api/cars/mine').set(auth('owner')).send({
      brand: 'Hyundai', model: 'Elantra', year: 2023, color: 'Blue', plateNumber: `FL-${sfx % 10000}`, transmission: 'AUTOMATIC', fuelType: 'PETROL', seats: 5,
      depositAmount: 100, pricing: { perDay: 30, perWeek: 180, perMonth: 600 },
    }).expect(201);
    carId = c.body.id;
  });

  afterAll(async () => {
    const stores = { storeId };
    const bookings = (await prisma.booking.findMany({ where: stores, select: { id: true } })).map((b) => b.id);
    await prisma.dispute.deleteMany({ where: { bookingId: { in: bookings } } });
    for (const t of ['review', 'refund', 'ledgerEntry', 'payment', 'locationPoint', 'geofenceEvent', 'conditionPhoto', 'bookingStatusHistory', 'bookingPriceBreakdown'] as const) {
      await (prisma[t] as any).deleteMany({ where: { bookingId: { in: bookings } } });
    }
    await prisma.contractSignature.deleteMany({ where: { contract: { bookingId: { in: bookings } } } });
    await prisma.contract.deleteMany({ where: { bookingId: { in: bookings } } });
    await prisma.booking.deleteMany({ where: stores });
    await prisma.payout.deleteMany({ where: stores });
    await prisma.ledgerEntry.deleteMany({ where: stores });
    await prisma.store.deleteMany({ where: { id: storeId } });
    await prisma.notification.deleteMany({ where: { userId: { in: Object.values(id) } } });
    await prisma.user.deleteMany({ where: { email: { in: Object.values(emails) } } });
    await app.close();
  });

  // ─────────────── profile & creation ───────────────
  it('refuses to book until the profile and phone are complete', async () => {
    const r = await http().post('/api/bookings').set(auth('other')).send(bookBody()).expect(400);
    expect(r.body.code).toBe('PHONE_NOT_VERIFIED');
    const r2 = await http().post('/api/bookings').set(auth('cust')).send(bookBody()).expect(400);
    expect(r2.body.code).toBe('PROFILE_INCOMPLETE');
  });

  it('customer completes the profile (encrypted ID/license + document photos)', async () => {
    await http().put('/api/users/me/profile').set(auth('cust')).send({ nationalId: '9876543210', licenseNumber: 'LIC-778899', licenseExpiry: '2032-01-01' }).expect(200);
    await http().post('/api/users/me/profile/id-document').set(auth('cust')).attach('file', jpeg, 'id.jpg').expect(201);
    const r = await http().post('/api/users/me/profile/license-document').set(auth('cust')).attach('file', jpeg, 'l.jpg').expect(201);
    expect(r.body.profile).toMatchObject({ hasIdDocument: true, hasLicenseDocument: true });
  });

  it('requires explicit tracking consent and a valid area', async () => {
    await http().post('/api/bookings').set(auth('cust')).send(bookBody({ trackingConsent: false })).expect(400);
    await http().post('/api/bookings').set(auth('cust')).send(bookBody({ allowedArea: { areaId: 'nope' } })).expect(400);
  });

  it('creates a booking with a server-computed price snapshot and a frozen contract', async () => {
    const r = await http().post('/api/bookings').set(auth('cust')).send(bookBody()).expect(201);
    bookingId = r.body.id;
    expect(r.body.status).toBe('PENDING_PAYMENT');
    expect(r.body.reference).toMatch(/^RG-\d{8}-[A-Z0-9]{4}$/);
    // 5 days @30 = 150 ; tax 16% = 24 ; total 174 ; deposit 100 ; fee 3% of 150 = 4.5
    expect(Number(r.body.priceBreakdown.subtotal)).toBe(150);
    expect(Number(r.body.priceBreakdown.total)).toBe(174);
    expect(Number(r.body.priceBreakdown.platformFeeAmount)).toBe(4.5);
    expect(r.body.contract.customerSigned).toBe(false);
    expect(r.body.area).toBe('Amman');
  });

  it("hides the booking from other customers, shows it to the store", async () => {
    await http().get(`/api/bookings/${bookingId}`).set(auth('other')).expect(404);
    const r = await http().get(`/api/bookings/${bookingId}`).set(auth('owner')).expect(200);
    expect(r.body.viewerRole).toBe('OWNER');
    expect(r.body.customer.fullName).toBe('Test cust');
  });

  // ─────────────── contract ───────────────
  let hash = '';
  it('contract contains the parties, car, area and tracking clause', async () => {
    const r = await http().get(`/api/bookings/${bookingId}/contract`).set(auth('cust')).expect(200);
    hash = r.body.contentHash;
    for (const s of ['Test cust', '9876543210', 'LIC-778899', 'Elantra', 'Amman', 'Location tracking and consent', 'Jordan', 'Flow Rentals']) expect(r.body.html).toContain(s);
    expect(r.body.html).not.toMatch(/\{\{/);
    expect(r.body.customerSigned).toBe(false);
    await http().get(`/api/bookings/${bookingId}/contract`).set(auth('other')).expect(404);
  });

  it('cannot pay before signing', async () => {
    const r = await http().post('/api/payments/checkout').set(auth('cust')).send({ bookingId, method: 'CARD' }).expect(400);
    expect(r.body.code).toBe('CONTRACT_NOT_SIGNED');
  });

  it('signing needs the exact hash, the registered name, and records evidence', async () => {
    const body = { typedName: 'Test cust', signatureImage: SIG, readToEnd: true, agreed: true, contentHash: hash };
    await http().post(`/api/bookings/${bookingId}/contract/sign`).set(auth('cust')).send({ ...body, contentHash: 'a'.repeat(64) }).expect(409);
    await http().post(`/api/bookings/${bookingId}/contract/sign`).set(auth('cust')).send({ ...body, typedName: 'Someone Else' }).expect(400);
    await http().post(`/api/bookings/${bookingId}/contract/sign`).set(auth('cust')).send({ ...body, agreed: false }).expect(400);
    await http().post(`/api/bookings/${bookingId}/contract/sign`).set(auth('other')).send(body).expect(404);
    const r = await http().post(`/api/bookings/${bookingId}/contract/sign`).set(auth('cust')).set('User-Agent', 'jest-agent').send(body).expect(201);
    expect(r.body.customerSigned).toBe(true);
    await http().post(`/api/bookings/${bookingId}/contract/sign`).set(auth('cust')).send(body).expect(409); // only once
    const sig = await prisma.contractSignature.findFirstOrThrow({ where: { contract: { bookingId }, signerRole: 'CUSTOMER' } });
    expect(sig).toMatchObject({ contentHash: hash, readToEnd: true, userAgent: 'jest-agent' });
    expect(sig.ip).toBeTruthy();
    const pdf = await http().get(`/api/bookings/${bookingId}/contract/pdf`).set(auth('cust')).expect(200);
    const file = await http().get(new URL(pdf.body.url).pathname + new URL(pdf.body.url).search).expect(200);
    expect(file.body.subarray(0, 5).toString()).toBe('%PDF-');
  });

  // ─────────────── payment ───────────────
  it('pays by card (idempotent), writes the ledger and moves to PENDING_APPROVAL', async () => {
    const a = await http().post('/api/payments/checkout').set(auth('cust')).set('Idempotency-Key', 'k1').send({ bookingId, method: 'CARD' }).expect(201);
    expect(a.body.status).toBe('CAPTURED');
    expect(Number(a.body.amount)).toBe(274); // 174 + 100 deposit
    const again = await http().post('/api/payments/checkout').set(auth('cust')).set('Idempotency-Key', 'k1').send({ bookingId, method: 'CARD' });
    expect(again.body.id).toBe(a.body.id);
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: bookingId } })).status).toBe('PENDING_APPROVAL');
    const led = await prisma.ledgerEntry.findMany({ where: { bookingId }, orderBy: { createdAt: 'asc' } });
    expect(led.map((l) => [l.type, Number(l.amount)])).toEqual([['CHARGE', 174], ['PLATFORM_FEE', -4.5], ['TAX', 24], ['DEPOSIT_HOLD', 100]]);
    expect(await prisma.notification.count({ where: { userId: id.owner!, type: 'BOOKING_STATUS' } })).toBeGreaterThan(0);
  });

  // ─────────────── approval & handover ───────────────
  it('only the store can accept; accepting counter-signs the contract', async () => {
    await http().post(`/api/bookings/${bookingId}/status`).set(auth('cust')).send({ to: 'CONFIRMED' }).expect(400);
    await http().post(`/api/bookings/${bookingId}/status`).set(auth('other')).send({ to: 'CONFIRMED' }).expect(404);
    const r = await http().post(`/api/bookings/${bookingId}/status`).set(auth('owner')).send({ to: 'CONFIRMED' }).expect(201);
    expect(r.body.status).toBe('CONFIRMED');
    expect(r.body.contract.ownerSigned).toBe(true);
  });

  it('cannot start the rental without the 5 handover photos', async () => {
    const r = await http().post(`/api/bookings/${bookingId}/status`).set(auth('owner')).send({ to: 'ACTIVE' }).expect(400);
    expect(r.body.code).toBe('PHOTOS_REQUIRED');
  });

  const upload = async (as: string, angle: string, phase: string, over: { token?: string; capturedAt?: Date; buf?: Buffer } = {}) => {
    const token = over.token ?? (await http().get(`/api/bookings/${bookingId}/photos/capture-token`).set(auth(as)).expect(200)).body.token;
    return http().post(`/api/bookings/${bookingId}/photos`).set(auth(as))
      .field('angle', angle).field('phase', phase).field('captureToken', token).field('capturedAt', (over.capturedAt ?? new Date()).toISOString())
      .field('lat', '31.95').field('lng', '35.91').attach('file', over.buf ?? jpeg, 'p.jpg');
  };

  it('photo rules: live capture token, fresh timestamp, real images, right status', async () => {
    await upload('cust', 'FRONT', 'HANDOVER', { token: '1.' + 'a'.repeat(30) }).then((r) => expect(r.status).toBe(403));
    await upload('cust', 'FRONT', 'HANDOVER', { capturedAt: new Date(Date.now() - 3_600_000) }).then((r) => expect(r.status).toBe(400)); // old photo
    await upload('cust', 'FRONT', 'HANDOVER', { buf: Buffer.from('not an image') }).then((r) => expect(r.status).toBe(400));
    await upload('cust', 'FRONT', 'HANDOVER', { buf: await sharp({ create: { width: 50, height: 50, channels: 3, background: '#000' } }).jpeg().toBuffer() }).then((r) => expect(r.status).toBe(400)); // too small
    await upload('cust', 'FRONT', 'RETURN').then((r) => expect(r.status).toBe(409)); // wrong phase for CONFIRMED
    await upload('other', 'FRONT', 'HANDOVER', { token: '9999999999.' + 'a'.repeat(64) }).then((r) => expect(r.status).toBe(404));
  });

  it('customer takes the 5 handover photos; they are stamped, hashed and visible to both sides', async () => {
    for (const a of ['FRONT', 'BACK', 'LEFT', 'RIGHT', 'INTERIOR']) await upload('cust', a, 'HANDOVER').then((r) => expect(r.status).toBe(201));
    await upload('cust', 'FRONT', 'HANDOVER').then((r) => expect(r.status).toBe(201)); // retake replaces
    const rows = await prisma.conditionPhoto.findMany({ where: { bookingId, phase: 'HANDOVER', takenBy: 'CUSTOMER' } });
    expect(rows).toHaveLength(5);
    expect(rows[0]!.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(rows[0]!.sha256).not.toBe(rows[0]!.originalSha256); // stamped file differs from the raw upload
    const st = await http().get(`/api/bookings/${bookingId}/photos`).set(auth('owner')).expect(200);
    expect(st.body.complete).toMatchObject({ handoverCustomer: true, handoverStore: false });
    const url = new URL(st.body.photos.HANDOVER.CUSTOMER.FRONT.url);
    const img = await http().get(url.pathname + url.search).expect(200);
    const meta = await sharp(img.body).metadata();
    expect(meta.format).toBe('jpeg');
    // the store may add its own set
    await upload('owner', 'FRONT', 'HANDOVER').then((r) => expect(r.status).toBe(201));
  });

  it('now the store can start the rental; the car becomes RENTED', async () => {
    const r = await http().post(`/api/bookings/${bookingId}/status`).set(auth('owner')).send({ to: 'ACTIVE' }).expect(201);
    expect(r.body.status).toBe('ACTIVE');
    expect((await prisma.car.findUniqueOrThrow({ where: { id: carId } })).status).toBe('RENTED');
    await upload('cust', 'BACK', 'HANDOVER').then((r2) => expect(r2.status).toBe(409)); // handover photos are frozen
  });

  // ─────────────── tracking ───────────────
  const post = (points: { lat: number; lng: number; at?: Date }[], as = 'cust', bid = bookingId) =>
    http().post(`/api/tracking/${bid}/points`).set(auth(as)).send({ points: points.map((p) => ({ lat: p.lat, lng: p.lng, recordedAt: (p.at ?? new Date()).toISOString() })) });

  it('points inside Amman raise no alert', async () => {
    const r = await post([{ lat: 31.95, lng: 35.91 }]).expect(201);
    expect(r.body).toMatchObject({ accepted: 1, state: 'INSIDE', intervalSeconds: 120 });
    expect(await prisma.geofenceEvent.count({ where: { bookingId } })).toBe(0);
  });

  it('leaving for Zarqa alerts the store and the customer with the location; returning logs re-entry', async () => {
    const before = await prisma.notification.count({ where: { userId: id.owner!, type: 'GEOFENCE_EXIT' } });
    const r = await post([{ lat: 32.07, lng: 36.1, at: new Date(Date.now() + 1000) }]).expect(201);
    expect(r.body.state).toBe('OUTSIDE');
    const n = await prisma.notification.findFirstOrThrow({ where: { userId: id.owner!, type: 'GEOFENCE_EXIT' }, orderBy: { createdAt: 'desc' } });
    expect(await prisma.notification.count({ where: { userId: id.owner!, type: 'GEOFENCE_EXIT' } })).toBe(before + 1);
    expect(n.body).toContain('32.07000, 36.10000');
    expect(await prisma.notification.count({ where: { userId: id.cust!, type: 'GEOFENCE_EXIT_CUSTOMER' } })).toBe(1);
    await post([{ lat: 32.08, lng: 36.11, at: new Date(Date.now() + 2000) }]).expect(201); // still outside → no duplicate alert
    expect(await prisma.geofenceEvent.count({ where: { bookingId, type: 'EXIT' } })).toBe(1);
    await post([{ lat: 31.95, lng: 35.92, at: new Date(Date.now() + 3000) }]).expect(201);
    expect(await prisma.geofenceEvent.count({ where: { bookingId, type: 'REENTRY' } })).toBe(1);
    expect((await prisma.geofenceEvent.findFirstOrThrow({ where: { bookingId, type: 'EXIT' } })).resolvedAt).not.toBeNull();
  });

  it('store sees the trail, the events and the live map; strangers cannot', async () => {
    const t = await http().get(`/api/tracking/${bookingId}`).set(auth('owner')).expect(200);
    expect(t.body.trail.length).toBe(4);
    expect(t.body.events.map((e: any) => e.type)).toEqual(['EXIT', 'REENTRY']);
    const live = await http().get('/api/tracking/live').set(auth('owner')).expect(200);
    expect(live.body[0]).toMatchObject({ id: bookingId, geofenceState: 'INSIDE', area: 'Amman' });
    await http().get(`/api/tracking/${bookingId}`).set(auth('other')).expect(404);
    await post([{ lat: 31.9, lng: 35.9 }], 'other').expect(404);
    await http().post(`/api/tracking/${bookingId}/points`).set(auth('owner')).send({ points: [{ lat: 1, lng: 1, recordedAt: new Date().toISOString() }] }).expect(403);
  });

  it('rejects stale, future and duplicate-order points gracefully', async () => {
    const r = await post([{ lat: 31.9, lng: 35.9, at: new Date(Date.now() - 86_400_000 * 10) }, { lat: 31.9, lng: 35.9, at: new Date(Date.now() + 3_600_000) }]).expect(201);
    expect(r.body.accepted).toBe(0);
  });

  it('detects when location sharing stops and when it resumes', async () => {
    await prisma.booking.update({ where: { id: bookingId }, data: { lastPointAt: new Date(Date.now() - 10 * 60_000) } });
    await app.get(TrackingService).detectLostTracking();
    expect(await prisma.geofenceEvent.count({ where: { bookingId, type: 'TRACKING_LOST' } })).toBe(1);
    expect(await prisma.notification.count({ where: { userId: id.owner!, type: 'TRACKING_LOST' } })).toBe(1);
    await app.get(TrackingService).detectLostTracking(); // no duplicate alert
    expect(await prisma.geofenceEvent.count({ where: { bookingId, type: 'TRACKING_LOST' } })).toBe(1);
    await post([{ lat: 31.95, lng: 35.92, at: new Date(Date.now() + 5000) }]).expect(201);
    expect(await prisma.geofenceEvent.count({ where: { bookingId, type: 'TRACKING_RESUMED' } })).toBe(1);
  });

  it('hardware trackers use the same pipeline with their own key', async () => {
    const body = { carId, deviceId: 'GPS-1', points: [{ lat: 32.5, lng: 36.5, recordedAt: new Date(Date.now() + 8000).toISOString() }] };
    await http().post('/api/tracking/device/points').set('x-tracker-key', 'wrong').send(body).expect(403);
    const r = await http().post('/api/tracking/device/points').set('x-tracker-key', 'test-tracker-key').send(body).expect(201);
    expect(r.body.state).toBe('OUTSIDE');
    await post([{ lat: 31.95, lng: 35.92, at: new Date(Date.now() + 9000) }]).expect(201);
  });

  // ─────────────── return & completion ───────────────
  it('return needs the 5 return photos', async () => {
    const r = await http().post(`/api/bookings/${bookingId}/status`).set(auth('owner')).send({ to: 'RETURNED' }).expect(400);
    expect(r.body.code).toBe('PHOTOS_REQUIRED');
    for (const a of ['FRONT', 'BACK', 'LEFT', 'RIGHT', 'INTERIOR']) await upload('cust', a, 'RETURN').then((x) => expect(x.status).toBe(201));
    const ok = await http().post(`/api/bookings/${bookingId}/status`).set(auth('owner')).send({ to: 'RETURNED' }).expect(201);
    expect(ok.body.status).toBe('RETURNED');
    expect((await prisma.car.findUniqueOrThrow({ where: { id: carId } })).status).toBe('AVAILABLE');
  });

  it('tracking stops automatically once the rental is returned', async () => {
    const r = await post([{ lat: 31.95, lng: 35.92 }]).expect(409);
    expect(r.body.code).toBe('TRACKING_NOT_ACTIVE');
  });

  it('completing releases the deposit minus the documented deduction and updates the ledger', async () => {
    await http().post(`/api/bookings/${bookingId}/status`).set(auth('owner')).send({ to: 'COMPLETED', depositDeduction: 150 }).expect(400); // > deposit
    await http().post(`/api/bookings/${bookingId}/status`).set(auth('owner')).send({ to: 'COMPLETED', depositDeduction: 20 }).expect(201);
    const led = await prisma.ledgerEntry.findMany({ where: { bookingId, type: { in: ['DEPOSIT_RELEASE', 'DEPOSIT_CAPTURE'] } } });
    expect(led.map((l) => [l.type, Number(l.amount)]).sort()).toEqual([['DEPOSIT_CAPTURE', 20], ['DEPOSIT_RELEASE', -80]]);
    expect(Number((await prisma.refund.findFirstOrThrow({ where: { bookingId } })).amount)).toBe(80);
    expect((await prisma.payment.findFirstOrThrow({ where: { bookingId } })).depositStatus).toBe('CAPTURED');
  });

  it('store balance = revenue − platform fee + kept deposit; payout empties it', async () => {
    const pay = app.get(PaymentsService);
    expect(await pay.storeBalance(storeId)).toBe(174_000 - 4_500 + 20_000);
    const p = await pay.createPayout(storeId);
    expect(Number(p.amount)).toBe(189.5);
    expect(await pay.storeBalance(storeId)).toBe(0);
    await expect(pay.createPayout(storeId)).rejects.toThrow('Nothing to pay out');
    expect((await pay.markPayoutPaid(p.id, 'BANK-123')).status).toBe('PAID');
  });

  it('receipts for customer and store are PDFs', async () => {
    for (const as of ['cust', 'owner']) {
      const r = await http().get(`/api/bookings/${bookingId}/receipt`).set(auth(as)).expect(200);
      const f = await http().get(new URL(r.body.url).pathname + new URL(r.body.url).search).expect(200);
      expect(f.body.subarray(0, 5).toString()).toBe('%PDF-');
    }
    await http().get(`/api/bookings/${bookingId}/receipt`).set(auth('other')).expect(404);
  });

  it('both sides can rate each other once after completion', async () => {
    await http().post(`/api/bookings/${bookingId}/reviews`).set(auth('cust')).send({ rating: 5, comment: 'Great' }).expect(201);
    await http().post(`/api/bookings/${bookingId}/reviews`).set(auth('cust')).send({ rating: 4 }).expect(409);
    await http().post(`/api/bookings/${bookingId}/reviews`).set(auth('owner')).send({ rating: 4 }).expect(201);
    const s = await prisma.store.findUniqueOrThrow({ where: { id: storeId } });
    expect(s).toMatchObject({ ratingAvg: 5, ratingCount: 1 });
  });

  // ─────────────── cancellation, concurrency, expiry, cash ───────────────
  it('customer cancellation refunds by the policy (≥48h → 100%, deposit always) and frees the car', async () => {
    const b = await http().post('/api/bookings').set(auth('cust')).send(bookBody({ start: days(10).toISOString(), end: days(12).toISOString() })).expect(201);
    const bid = b.body.id as string;
    const c = await http().get(`/api/bookings/${bid}/contract`).set(auth('cust'));
    await http().post(`/api/bookings/${bid}/contract/sign`).set(auth('cust')).send({ typedName: 'Test cust', signatureImage: SIG, readToEnd: true, agreed: true, contentHash: c.body.contentHash }).expect(201);
    await http().post('/api/payments/checkout').set(auth('cust')).send({ bookingId: bid, method: 'CARD' }).expect(201);
    const total = Number(b.body.priceBreakdown.total), dep = Number(b.body.priceBreakdown.depositAmount);
    await http().post(`/api/bookings/${bid}/status`).set(auth('cust')).send({ to: 'CANCELLED', note: 'Changed plans' }).expect(201);
    const refunds = await prisma.refund.findMany({ where: { bookingId: bid } });
    expect(refunds.reduce((s, r) => s + Number(r.amount), 0)).toBe(total + dep);
    const led = await prisma.ledgerEntry.findMany({ where: { bookingId: bid } });
    const sum = (t: string) => led.filter((l) => l.type === t).reduce((s, l) => s + Number(l.amount), 0);
    expect(sum('CHARGE') + sum('REFUND')).toBe(0);
    expect(sum('PLATFORM_FEE')).toBe(0); // fee fully reversed
    expect(sum('DEPOSIT_HOLD') + sum('DEPOSIT_RELEASE')).toBe(0);
    const q = await http().post('/api/pricing/quote').send({ carId, start: days(10).toISOString(), end: days(12).toISOString() }).expect(201);
    expect(q.body.available).toBe(true);
  });

  it('a late cancellation (<24h) refunds none of the rental but still releases the deposit', async () => {
    const b = await http().post('/api/bookings').set(auth('cust')).send(bookBody({ start: days(0, 5).toISOString(), end: days(2).toISOString() })).expect(201);
    const bid = b.body.id as string;
    const c = await http().get(`/api/bookings/${bid}/contract`).set(auth('cust'));
    await http().post(`/api/bookings/${bid}/contract/sign`).set(auth('cust')).send({ typedName: 'Test cust', signatureImage: SIG, readToEnd: true, agreed: true, contentHash: c.body.contentHash }).expect(201);
    await http().post('/api/payments/checkout').set(auth('cust')).send({ bookingId: bid, method: 'CARD' }).expect(201);
    await http().post(`/api/bookings/${bid}/status`).set(auth('cust')).send({ to: 'CANCELLED' }).expect(201);
    const refunds = await prisma.refund.findMany({ where: { bookingId: bid } });
    expect(refunds.reduce((s, r) => s + Number(r.amount), 0)).toBe(Number(b.body.priceBreakdown.depositAmount));
  });

  it('rejecting a paid booking refunds everything', async () => {
    const b = await http().post('/api/bookings').set(auth('cust')).send(bookBody({ start: days(20).toISOString(), end: days(22).toISOString() })).expect(201);
    const bid = b.body.id as string;
    const c = await http().get(`/api/bookings/${bid}/contract`).set(auth('cust'));
    await http().post(`/api/bookings/${bid}/contract/sign`).set(auth('cust')).send({ typedName: 'Test cust', signatureImage: SIG, readToEnd: true, agreed: true, contentHash: c.body.contentHash }).expect(201);
    await http().post('/api/payments/checkout').set(auth('cust')).send({ bookingId: bid, method: 'GOOGLE_PAY' }).expect(201);
    await http().post(`/api/bookings/${bid}/status`).set(auth('owner')).send({ to: 'REJECTED', note: 'Car in workshop' }).expect(201);
    const refunds = await prisma.refund.findMany({ where: { bookingId: bid } });
    expect(refunds.reduce((s, r) => s + Number(r.amount), 0)).toBe(Number(b.body.priceBreakdown.total) + Number(b.body.priceBreakdown.depositAmount));
  });

  it('two people racing for the same dates: exactly one wins', async () => {
    await prisma.user.update({ where: { id: id.other! }, data: { phoneVerified: true, phone: `+96278${String(sfx).slice(-7)}`, status: 'ACTIVE' } });
    await http().put('/api/users/me/profile').set(auth('other')).send({ nationalId: '1111111111', licenseNumber: 'LIC-2', licenseExpiry: '2032-01-01' }).expect(200);
    await http().post('/api/users/me/profile/id-document').set(auth('other')).attach('file', jpeg, 'i.jpg').expect(201);
    await http().post('/api/users/me/profile/license-document').set(auth('other')).attach('file', jpeg, 'l.jpg').expect(201);
    const body = bookBody({ start: days(30).toISOString(), end: days(33).toISOString() });
    const res = await Promise.all([http().post('/api/bookings').set(auth('cust')).send(body), http().post('/api/bookings').set(auth('other')).send(body)]);
    expect(res.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(res.find((r) => r.status === 409)!.body.code).toBe('UNAVAILABLE');
  });

  it('unpaid bookings expire and release the car', async () => {
    const start = days(40).toISOString(), end = days(42).toISOString();
    const b = await http().post('/api/bookings').set(auth('cust')).send(bookBody({ start, end })).expect(201);
    expect((await http().post('/api/pricing/quote').send({ carId, start, end })).body.available).toBe(false);
    await prisma.booking.update({ where: { id: b.body.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await app.get(BookingsService).expireUnpaid();
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: b.body.id } })).status).toBe('CANCELLED');
    expect((await http().post('/api/pricing/quote').send({ carId, start, end })).body.available).toBe(true);
  });

  it('cash on pickup: store collects the money, owes the platform fee, deposit handled in cash', async () => {
    const b = await http().post('/api/bookings').set(auth('cust')).send(bookBody({ start: days(50).toISOString(), end: days(52).toISOString() })).expect(201);
    const bid = b.body.id as string;
    const c = await http().get(`/api/bookings/${bid}/contract`).set(auth('cust'));
    await http().post(`/api/bookings/${bid}/contract/sign`).set(auth('cust')).send({ typedName: 'Test cust', signatureImage: SIG, readToEnd: true, agreed: true, contentHash: c.body.contentHash }).expect(201);
    const methods = await http().get(`/api/payments/methods/${bid}`).set(auth('cust')).expect(200);
    expect(methods.body.map((m: any) => m.method)).toEqual(expect.arrayContaining(['CARD', 'CLIQ', 'CASH_ON_PICKUP']));
    await http().post('/api/payments/checkout').set(auth('cust')).send({ bookingId: bid, method: 'CASH_ON_PICKUP' }).expect(201);
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: bid } })).status).toBe('PENDING_APPROVAL');
    await http().post(`/api/bookings/${bid}/status`).set(auth('owner')).send({ to: 'CONFIRMED' }).expect(201);
    bookingId = bid; // reuse the photo helper for this booking
    for (const a of ['FRONT', 'BACK', 'LEFT', 'RIGHT', 'INTERIOR']) await upload('cust', a, 'HANDOVER').then((x) => expect(x.status).toBe(201));
    await http().post(`/api/bookings/${bid}/status`).set(auth('owner')).send({ to: 'ACTIVE' }).expect(201);
    const debt = await prisma.ledgerEntry.findFirstOrThrow({ where: { bookingId: bid, type: 'STORE_FEE_DEBT' } });
    expect(Number(debt.amount)).toBe(-Number(b.body.priceBreakdown.platformFeeAmount));
    expect(Number((await prisma.store.findUniqueOrThrow({ where: { id: storeId } })).platformDebt)).toBeGreaterThan(0);
  });
});
