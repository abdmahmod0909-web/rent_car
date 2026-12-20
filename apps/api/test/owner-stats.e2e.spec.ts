/** E2E: owner statistics endpoint shape and access control. */
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/common/prisma/prisma.service';

const sfx = Date.now();
const PW = 'password123';
const emails = { owner: `os_o_${sfx}@t.local`, cust: `os_c_${sfx}@t.local` };

describe('Owner stats (e2e)', () => {
  let app: INestApplication, prisma: PrismaService;
  const tok: Record<string, string> = {};
  let storeId = '';
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication({ rawBody: true });
    app.setGlobalPrefix('api');
    await app.init();
    prisma = app.get(PrismaService);
    for (const [k, role] of [['owner', 'RENTAL_OWNER'], ['cust', 'CUSTOMER']] as const) {
      tok[k] = (await http().post('/api/auth/register').send({ fullName: `OS ${k}`, email: emails[k], password: PW, role }).expect(201)).body.accessToken;
    }
    storeId = (await http().post('/api/stores').set({ Authorization: `Bearer ${tok.owner}` }).send({ name: 'Stats Store', phone: '+96265550009', city: 'Amman', address: 'S 1', lat: 31.95, lng: 35.91, commercialRegNumber: 'CR-S' }).expect(201)).body.id;
  });
  afterAll(async () => {
    await prisma.booking.deleteMany({ where: { storeId } });
    await prisma.store.deleteMany({ where: { id: storeId } });
    await prisma.refreshToken.deleteMany({ where: { user: { email: { in: Object.values(emails) } } } });
    await prisma.user.deleteMany({ where: { email: { in: Object.values(emails) } } });
    await app.close();
  });

  it('returns a zero-filled series and empty aggregates for a new store', async () => {
    const r = await http().get('/api/owner/stats?days=7').set({ Authorization: `Bearer ${tok.owner}` }).expect(200);
    expect(r.body.series).toHaveLength(7);
    expect(r.body.totals).toMatchObject({ bookings: 0, net: 0, cancellationRate: 0 });
    expect(r.body.topCars).toEqual([]);
    expect(r.body.previous.netChange).toBeNull();
  });
  it('clamps the period', async () => {
    const r = await http().get('/api/owner/stats?days=99999').set({ Authorization: `Bearer ${tok.owner}` }).expect(200);
    expect(r.body.days).toBe(365);
  });
  it('counts income on approval, and usage by booked days even when the car comes back early', async () => {
    const me = { Authorization: `Bearer ${tok.owner}` };
    const customerId = (await prisma.user.findUniqueOrThrow({ where: { email: emails.cust } })).id;
    const car = await prisma.car.create({ data: { storeId, brand: 'Tesla', model: 'Model 3', year: 2023, color: 'Black', plateNumber: `OS-${sfx % 10000}`, transmission: 'AUTOMATIC', fuelType: 'ELECTRIC', seats: 5 } });
    const b = await prisma.booking.create({ data: {
      reference: `OS-${sfx}`, customerId, storeId, carId: car.id, status: 'PENDING_APPROVAL', startAt: new Date(Date.now() - 600_000), endAt: new Date(Date.now() - 600_000 + 3 * 86_400_000),
      priceBreakdown: { create: { days: 3, months: 0, weeks: 0, extraDays: 3, subtotal: 210, discountTotal: 0, discountsApplied: [], taxPercent: 16, taxAmount: 33.6, deliveryFee: 0, depositAmount: 100, total: 243.6, platformFeePercent: 3, platformFeeAmount: 6.3, storeNet: 237.3, currency: 'JOD' } },
    } });
    const look = async (status: 'PENDING_APPROVAL' | 'CONFIRMED' | 'COMPLETED') => {
      await prisma.booking.update({ where: { id: b.id }, data: { status } });
      const [s, d] = await Promise.all([http().get('/api/owner/stats?days=7').set(me).expect(200), http().get('/api/owner/dashboard').set(me).expect(200)]);
      const u = d.body.utilization.find((x: any) => x.carId === car.id);
      return { net: s.body.totals.net, gross: d.body.earnings.gross, days: u.days, rate: Math.round(u.rate * 100) };
    };
    expect(await look('PENDING_APPROVAL')).toEqual({ net: 0, gross: 0, days: 0, rate: 0 });
    expect(await look('CONFIRMED')).toEqual({ net: 237.3, gross: 243.6, days: 0, rate: 0 });
    expect(await look('COMPLETED')).toEqual({ net: 237.3, gross: 243.6, days: 3, rate: 10 });
  });
  it('is owner-only', async () => {
    await http().get('/api/owner/stats').set({ Authorization: `Bearer ${tok.cust}` }).expect(403);
    await http().get('/api/owner/stats').expect(401);
  });
});
