/** E2E: store onboarding → admin approval → car CRUD → uploads/signed URLs → availability search. Uses the real DB. */
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/common/prisma/prisma.service';

// 1x1 PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const sfx = Date.now();
const owner1 = `own1_${sfx}@test.local`;
const owner2 = `own2_${sfx}@test.local`;
const adminEmail = `adm_${sfx}@test.local`;
const cust = `cus_${sfx}@test.local`;
const PW = 'password123';

describe('Stores & cars (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok: Record<string, string> = {};
  let storeId = '';
  let carId = '';
  let ammanId = '';

  const http = () => request(app.getHttpServer());
  const auth = (k: string) => ({ Authorization: `Bearer ${tok[k]}` });
  const reg = async (k: string, email: string, role: string) => {
    const r = await http().post('/api/auth/register').send({ fullName: `User ${k}`, email, password: PW, role }).expect(201);
    tok[k] = r.body.accessToken;
  };

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
    prisma = app.get(PrismaService);
    await reg('o1', owner1, 'RENTAL_OWNER');
    await reg('o2', owner2, 'RENTAL_OWNER');
    await reg('c', cust, 'CUSTOMER');
    await prisma.user.create({ data: { email: adminEmail, fullName: 'Admin', role: 'PLATFORM_ADMIN', status: 'ACTIVE', passwordHash: await bcrypt.hash(PW, 4) } });
    const l = await http().post('/api/auth/login').send({ identifier: adminEmail, password: PW }).expect(200);
    tok.a = l.body.accessToken;
    ammanId = (await prisma.allowedArea.findFirst({ where: { nameEn: 'Amman' } }))!.id;
  });

  afterAll(async () => {
    await prisma.store.deleteMany({ where: { owner: { email: { in: [owner1, owner2] } } } });
    await prisma.auditLog.deleteMany({ where: { actor: { email: adminEmail } } });
    await prisma.user.deleteMany({ where: { email: { in: [owner1, owner2, adminEmail, cust] } } });
    await app.close();
  });

  const storeBody = { name: 'Fast Cars', phone: '+96265551234', city: 'Amman', address: 'Abdali Blvd', lat: 31.95, lng: 35.91, commercialRegNumber: 'CR-1001', taxEnabled: true, taxPercent: 16 };
  const carBody = () => ({
    brand: 'Toyota', model: 'Corolla', year: 2023, color: 'White', plateNumber: `20-${sfx % 100000}`, transmission: 'AUTOMATIC', fuelType: 'PETROL', seats: 5,
    features: ['AC', 'Bluetooth'], depositAmount: 100, allowedAreaIds: [ammanId], pricing: { perDay: 25, perWeek: 150, perMonth: 500 },
  });

  it('only owners can create stores; customers get 403', async () => {
    await http().post('/api/stores').set(auth('c')).send(storeBody).expect(403);
    await http().post('/api/stores').send(storeBody).expect(401);
  });

  it('owner creates a store (pending) and cannot create a second', async () => {
    const r = await http().post('/api/stores').set(auth('o1')).send(storeBody).expect(201);
    storeId = r.body.id;
    expect(r.body.status).toBe('PENDING_APPROVAL');
    expect(r.body.delivery.enabled).toBe(false);
    await http().post('/api/stores').set(auth('o1')).send(storeBody).expect(409);
  });

  it('validates uploads by content, not by name', async () => {
    await http().post('/api/stores/me/documents').set(auth('o1')).field('type', 'COMMERCIAL_REGISTRATION').attach('file', Buffer.from('<script>alert(1)</script>'), 'x.png').expect(400);
    const r = await http().post('/api/stores/me/documents').set(auth('o1')).field('type', 'COMMERCIAL_REGISTRATION').attach('file', PNG, 'cr.png').expect(201);
    expect(r.body.documents).toHaveLength(1);
    const url = new URL(r.body.documents[0].url);
    await http().get(url.pathname + url.search).expect(200).expect('Content-Type', /image\/png/);
    await http().get(url.pathname + '?exp=1&sig=bad').expect(403); // forged/expired link
  });

  it('owner creates a car with pricing, deposit and areas', async () => {
    const r = await http().post('/api/stores/me/logo').set(auth('o1')).attach('file', PNG, 'l.png').expect(201);
    expect(r.body.logoUrl).toContain('/api/files/');
    const c = await http().post('/api/cars/mine').set(auth('o1')).send(carBody()).expect(201);
    carId = c.body.id;
    expect(Number(c.body.pricing.pricePerDay)).toBe(25);
    expect(c.body.allowedAreaIds).toEqual([ammanId]);
    await http().post('/api/cars/mine').set(auth('o1')).send(carBody()).expect(409); // duplicate plate
    await http().post('/api/cars/mine').set(auth('o1')).send({ ...carBody(), plateNumber: 'X1', pricing: { perDay: 0 } }).expect(400);
  });

  it('images: upload, reorder, delete', async () => {
    await http().post(`/api/cars/mine/${carId}/images`).set(auth('o1')).attach('file', PNG, 'a.png').expect(201);
    const r = await http().post(`/api/cars/mine/${carId}/images`).set(auth('o1')).attach('file', PNG, 'b.png').expect(201);
    const ids = r.body.images.map((i: any) => i.id);
    const re = await http().put(`/api/cars/mine/${carId}/images/order`).set(auth('o1')).send({ ids: [...ids].reverse() }).expect(200);
    expect(re.body.images[0].id).toBe(ids[1]);
    const del = await http().delete(`/api/cars/mine/${carId}/images/${ids[0]}`).set(auth('o1')).expect(200);
    expect(del.body.images).toHaveLength(1);
  });

  it("another store cannot see or edit this car (404)", async () => {
    await http().post('/api/stores').set(auth('o2')).send({ ...storeBody, name: 'Other', commercialRegNumber: 'CR-2' }).expect(201);
    await http().patch(`/api/cars/mine/${carId}`).set(auth('o2')).send({ color: 'Black' }).expect(404);
    await http().delete(`/api/cars/mine/${carId}`).set(auth('o2')).expect(404);
  });

  it('unapproved store is invisible to the public', async () => {
    await http().get(`/api/stores/${storeId}`).expect(404);
    await http().get(`/api/cars/${carId}`).expect(404);
    const r = await http().get('/api/cars?city=Amman').expect(200);
    expect(r.body.items.find((c: any) => c.id === carId)).toBeUndefined();
  });

  it('only admins approve; approval is audit-logged', async () => {
    await http().patch(`/api/admin/stores/${storeId}/status`).set(auth('o1')).send({ status: 'APPROVED' }).expect(403);
    await http().patch(`/api/admin/stores/${storeId}/status`).set(auth('a')).send({ status: 'APPROVED' }).expect(200);
    expect(await prisma.auditLog.count({ where: { entity: 'Store', entityId: storeId, action: 'STORE_APPROVED' } })).toBe(1);
  });

  it('public sees the car; plate number and registration number stay hidden', async () => {
    const c = await http().get(`/api/cars/${carId}`).expect(200);
    expect(c.body.plateNumber).toBeUndefined();
    expect(c.body.store.commercialRegNumber).toBeUndefined();
    expect(c.body.images).toHaveLength(1);
    const s = await http().get(`/api/stores/${storeId}`).expect(200);
    expect(s.body.documents).toBeUndefined();
  });

  it('search filters and availability', async () => {
    const q = (p: string) => http().get(`/api/cars?${p}`).expect(200);
    const has = (r: any) => r.body.items.some((c: any) => c.id === carId);
    expect(has(await q('city=Amman&transmission=AUTOMATIC'))).toBe(true);
    expect(has(await q('city=Zarqa'))).toBe(false);
    expect(has(await q('maxPrice=10'))).toBe(false);
    expect(has(await q('minPrice=20&maxPrice=30'))).toBe(true);
    expect(has(await q('delivery=true'))).toBe(false); // store has delivery disabled

    // owner blocks a date range → car disappears for overlapping searches only
    await http().post(`/api/cars/mine/${carId}/blocked`).set(auth('o1')).send({ from: '2030-06-10T00:00:00Z', to: '2030-06-15T00:00:00Z' }).expect(201);
    expect(has(await q('from=2030-06-12T00:00:00Z&to=2030-06-14T00:00:00Z'))).toBe(false);
    expect(has(await q('from=2030-06-20T00:00:00Z&to=2030-06-22T00:00:00Z'))).toBe(true);

    // an overlapping CONFIRMED booking also blocks the car
    const b = await prisma.booking.create({
      data: {
        reference: `T-${sfx}`, customerId: (await prisma.user.findUnique({ where: { email: cust } }))!.id, storeId, carId, status: 'CONFIRMED',
        startAt: new Date('2030-07-01T10:00:00Z'), endAt: new Date('2030-07-05T10:00:00Z'),
      },
    });
    expect(has(await q('from=2030-07-03T00:00:00Z&to=2030-07-04T00:00:00Z'))).toBe(false);
    await http().delete(`/api/cars/mine/${carId}`).set(auth('o1')).expect(409); // has bookings
    await prisma.booking.delete({ where: { id: b.id } });
  });

  it('maintenance cars are hidden; delete is a soft delete', async () => {
    await http().patch(`/api/cars/mine/${carId}`).set(auth('o1')).send({ status: 'MAINTENANCE', pricing: { perDay: 30 } }).expect(200);
    const r = await http().get('/api/cars?city=Amman').expect(200);
    expect(r.body.items.some((c: any) => c.id === carId)).toBe(false);
    await http().delete(`/api/cars/mine/${carId}`).set(auth('o1')).expect(200);
    await http().get(`/api/cars/${carId}`).expect(404);
    expect(await prisma.car.count({ where: { id: carId } })).toBe(1);
  });
});
