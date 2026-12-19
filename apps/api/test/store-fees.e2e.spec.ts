/**
 * Default mode: no payment in the app. Customer signs → store accepts → the store owes the platform fee. Cars are hidden
 * while 5 JOD or more has been unpaid for over 3 days, and come back as soon as the admin records the store's payment.
 */
process.env.ONLINE_PAYMENTS = 'false';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { PrismaService } from '../src/common/prisma/prisma.service';

const sfx = Date.now();
const PW = 'password123';
const emails = { owner: `fo_${sfx}@t.local`, cust: `fc_${sfx}@t.local`, admin: `fa_${sfx}@t.local` };
const DAY = 86_400_000;
const at = (d: number) => new Date(Date.now() + d * DAY).toISOString();
const SIG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

describe('Pay the store directly, store owes the fee (e2e)', () => {
  let app: INestApplication, prisma: PrismaService;
  const tok: Record<string, string> = {}, id: Record<string, string> = {};
  let storeId = '', carId = '', areaId = '';
  let small = '', big = '';
  const http = () => request(app.getHttpServer());
  const auth = (k: string) => ({ Authorization: `Bearer ${tok[k]}` });
  const setStatus = (bid: string, as: string, to: string, extra: object = {}) => http().post(`/api/bookings/${bid}/status`).set(auth(as)).send({ to, ...extra });
  const fees = async () => (await http().get('/api/owner/dashboard').set(auth('owner')).expect(200)).body.fees;
  const listed = async () => (await http().get('/api/cars?pageSize=50&city=Irbid').expect(200)).body.items.some((c: any) => c.id === carId);
  const age = (bid: string, d: number) => prisma.ledgerEntry.updateMany({ where: { bookingId: bid, type: 'STORE_FEE_DEBT' }, data: { createdAt: new Date(Date.now() - d * DAY) } });

  /** Book, sign and send the request to the store. 100 JOD a day, 3% fee. */
  const order = async (from: number, days: number) => {
    const b = await http().post('/api/bookings').set(auth('cust')).send({ carId, start: at(from), end: at(from + days), allowedArea: { areaId }, trackingConsent: true }).expect(201);
    const bid = b.body.id as string;
    const c = await http().get(`/api/bookings/${bid}/contract`).set(auth('cust')).expect(200);
    await http().post(`/api/bookings/${bid}/contract/sign`).set(auth('cust')).send({ typedName: 'Fee cust', signatureImage: SIG, readToEnd: true, agreed: true, contentHash: c.body.contentHash }).expect(201);
    expect((await http().get(`/api/payments/methods/${bid}`).set(auth('cust')).expect(200)).body.map((m: any) => m.method)).toEqual(['CASH_ON_PICKUP']);
    for (const method of ['CARD', 'CLIQ']) await http().post('/api/payments/checkout').set(auth('cust')).send({ bookingId: bid, method }).expect(400);
    await http().post('/api/payments/checkout').set(auth('cust')).send({ bookingId: bid, method: 'CASH_ON_PICKUP' }).expect(201);
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: bid } })).status).toBe('PENDING_APPROVAL');
    return bid;
  };

  beforeAll(async () => {
    // Loaded here, not imported: the module reads ONLINE_PAYMENTS while it is being loaded.
    const { AppModule } = require('../src/app.module');
    app = (await Test.createTestingModule({ imports: [AppModule] }).compile()).createNestApplication({ rawBody: true });
    app.setGlobalPrefix('api');
    await app.init();
    prisma = app.get(PrismaService);
    areaId = (await prisma.allowedArea.findFirstOrThrow({ where: { nameEn: 'Amman' } })).id;
    for (const [k, role] of [['owner', 'RENTAL_OWNER'], ['cust', 'CUSTOMER']] as const) {
      const r = await http().post('/api/auth/register').send({ fullName: `Fee ${k}`, email: emails[k], password: PW, role }).expect(201);
      tok[k] = r.body.accessToken; id[k] = r.body.user.id;
    }
    id.admin = (await prisma.user.create({ data: { email: emails.admin, fullName: 'Fee Admin', role: 'PLATFORM_ADMIN', status: 'ACTIVE', passwordHash: await (await import('bcryptjs')).hash(PW, 4) } })).id;
    tok.admin = (await http().post('/api/auth/login').send({ identifier: emails.admin, password: PW }).expect(200)).body.accessToken;
    // An email confirmed by code is enough to book; the phone number only has to be there.
    const book = () => http().post('/api/bookings').set(auth('cust')).send({ carId: 'none', start: at(1), end: at(2), allowedArea: { areaId }, trackingConsent: true }).expect(400);
    expect((await book()).body.code).toBe('PHONE_REQUIRED');
    await http().patch('/api/users/me').set(auth('cust')).send({ phone: `+962 77 ${String(sfx).slice(-7)}` }).expect(200);
    expect((await book()).body.code).toBe('CONTACT_NOT_VERIFIED');
    await prisma.user.update({ where: { id: id.cust! }, data: { emailVerified: true } });
    await http().put('/api/users/me/profile').set(auth('cust')).send({ nationalId: '2222222222', licenseNumber: 'LIC-F', licenseExpiry: '2033-01-01' }).expect(200);
    await prisma.customerProfile.update({ where: { userId: id.cust! }, data: { idDocumentKey: 'test/id.jpg', licenseDocumentKey: 'test/lic.jpg' } });
    // allowCashOnPickup stays off: it must not matter in this mode
    storeId = (await http().post('/api/stores').set(auth('owner')).send({ name: 'Fee Store', phone: '+96265550009', city: 'Irbid', address: 'F 1', lat: 32.55, lng: 35.85, commercialRegNumber: 'CR-F' }).expect(201)).body.id;
    await prisma.store.update({ where: { id: storeId }, data: { status: 'APPROVED' } });
    carId = (await http().post('/api/cars/mine').set(auth('owner')).send({ brand: 'Kia', model: 'Rio', year: 2022, color: 'Red', plateNumber: `F-${sfx % 10000}`, transmission: 'AUTOMATIC', fuelType: 'PETROL', seats: 5, depositAmount: 50, pricing: { perDay: 100 } }).expect(201)).body.id;
  });

  afterAll(async () => {
    const b = { bookingId: { in: (await prisma.booking.findMany({ where: { storeId }, select: { id: true } })).map((x) => x.id) } };
    await prisma.ledgerEntry.deleteMany({ where: { storeId } });
    for (const t of ['refund', 'payment', 'bookingStatusHistory', 'bookingPriceBreakdown'] as const) await (prisma[t] as any).deleteMany({ where: b });
    await prisma.contractSignature.deleteMany({ where: { contract: b } });
    await prisma.contract.deleteMany({ where: b });
    await prisma.booking.deleteMany({ where: { storeId } });
    await prisma.car.deleteMany({ where: { storeId } });
    await prisma.store.deleteMany({ where: { id: storeId } });
    const users = { in: Object.values(id) };
    await prisma.auditLog.deleteMany({ where: { actorId: users } });
    await prisma.notification.deleteMany({ where: { userId: users } });
    await prisma.refreshToken.deleteMany({ where: { userId: users } });
    await prisma.customerProfile.deleteMany({ where: { userId: users } });
    await prisma.user.deleteMany({ where: { id: users } });
    await app.close();
  });

  it('nothing is owed until the store accepts; accepting adds the fee and tells the store', async () => {
    small = await order(5, 1);
    expect((await fees()).owed).toBe(0);
    await setStatus(small, 'owner', 'CONFIRMED').expect(201);
    expect(await fees()).toMatchObject({ owed: 3, limit: 5, graceDays: 3, payBy: null, hidden: false });
    expect(await prisma.notification.count({ where: { userId: id.owner!, type: 'STORE_FEE' } })).toBe(1);
  });

  it('a debt under 5 JOD never hides the store, even when it is old, but the warning stays', async () => {
    await age(small, 30);
    expect(await fees()).toMatchObject({ owed: 3, hidden: false });
    expect((await http().get('/api/owner/dashboard').set(auth('owner'))).body.alerts.map((a: any) => a.type)).toContain('PLATFORM_DEBT');
    expect(await listed()).toBe(true);
  });

  it('5 JOD or more gets 3 days before anything is hidden', async () => {
    big = await order(10, 2);
    await setStatus(big, 'owner', 'CONFIRMED').expect(201);
    const f = await fees();
    expect(f).toMatchObject({ owed: 9, hidden: false });
    expect(Math.abs(new Date(f.payBy).getTime() - (Date.now() + 3 * DAY))).toBeLessThan(60_000);
    await age(big, 2.9);
    expect((await fees()).hidden).toBe(false);
    expect(await listed()).toBe(true);
  });

  it('after 3 days the cars disappear and cannot be booked, but existing bookings keep working', async () => {
    await age(big, 3.1);
    expect((await fees()).hidden).toBe(true);
    expect(await listed()).toBe(false);
    await http().get(`/api/cars/${carId}`).expect(404);
    await http().get(`/api/stores/${storeId}`).expect(404);
    await http().post('/api/pricing/quote').send({ carId, start: at(20), end: at(21) }).expect(404);
    await http().post('/api/bookings').set(auth('cust')).send({ carId, start: at(20), end: at(21), allowedArea: { areaId }, trackingConsent: true }).expect(404);
    await http().get(`/api/bookings/${big}`).set(auth('cust')).expect(200);
    expect((await http().get('/api/cars/mine').set(auth('owner')).expect(200)).body).toHaveLength(1);
    const row = (await http().get('/api/admin/stores?q=Fee Store').set(auth('admin')).expect(200)).body.items.find((s: any) => s.id === storeId);
    expect(row).toMatchObject({ hiddenForFees: true, platformDebt: '9' });
  });

  it('only an admin can record a payment, never more than is owed, and the cars come back', async () => {
    const pay = (as: string, amount: number) => http().post(`/api/admin/stores/${storeId}/fee-payment`).set(auth(as)).send({ amount, reference: 'CLIQ-1' });
    await pay('owner', 9).expect(403);
    await pay('admin', 9.5).expect(400);
    await pay('admin', -1).expect(400);
    await pay('admin', 3).expect(201); // settles the old small fee; 6 JOD is still overdue
    expect(await listed()).toBe(false);
    const both = await Promise.all([pay('admin', 6), pay('admin', 6)]); // double click
    expect(both.map((r) => r.status).sort()).toEqual([201, 400]);
    expect(await fees()).toMatchObject({ owed: 0, hidden: false, payBy: null });
    expect(await listed()).toBe(true);
    expect(await prisma.auditLog.count({ where: { actorId: id.admin, action: 'STORE_FEE_PAID' } })).toBe(2);
  });

  it('cancelling an accepted booking takes the fee back and refunds nothing', async () => {
    const bid = await order(30, 2);
    await setStatus(bid, 'owner', 'CONFIRMED').expect(201);
    expect((await fees()).owed).toBe(6);
    await setStatus(bid, 'cust', 'CANCELLED').expect(201);
    expect((await fees()).owed).toBe(0);
    expect(await prisma.refund.count({ where: { bookingId: bid } })).toBe(0);
    expect((await prisma.payment.findFirstOrThrow({ where: { bookingId: bid } })).status).toBe('CANCELLED');
  });

  it('rejecting a request costs the store nothing', async () => {
    const bid = await order(40, 2);
    await setStatus(bid, 'owner', 'REJECTED').expect(201);
    expect((await fees()).owed).toBe(0);
  });

  it('completing a rental moves no money through the platform', async () => {
    await prisma.booking.update({ where: { id: small }, data: { status: 'RETURNED' } });
    await prisma.payment.updateMany({ where: { bookingId: small }, data: { status: 'CAPTURED', depositStatus: 'HELD_BY_STORE' } });
    await setStatus(small, 'owner', 'COMPLETED', { depositDeduction: 20 }).expect(201);
    expect(await prisma.refund.count({ where: { bookingId: small } })).toBe(0);
    expect((await prisma.ledgerEntry.findMany({ where: { bookingId: small } })).map((l) => l.type)).toEqual(['STORE_FEE_DEBT']);
    expect((await fees()).owed).toBe(0);
    await http().post('/api/admin/payouts').set(auth('admin')).send({ storeId }).expect(400); // nothing to pay out
  });
});
