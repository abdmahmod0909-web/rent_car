/** Passwords (forgot, change, admin reset) and account deletion. */
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { MailService } from '../src/common/mail/mail.service';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { StorageService } from '../src/common/storage/storage.service';

const sfx = Date.now(), PW = 'password123', DAY = 86_400_000;
const mail = (k: string) => `${k}_${sfx}@users.local`;

describe('Passwords and account deletion (e2e)', () => {
  let app: INestApplication, prisma: PrismaService;
  const ids: string[] = [], storeIds: string[] = [], mails: { to: string; text: string }[] = [], removed: string[] = [];
  const http = () => request(app.getHttpServer());
  const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
  let admin = '', adminId = '';

  /** Created directly in the DB: the register and login endpoints are rate-limited. */
  const user = async (k: string, role: 'CUSTOMER' | 'RENTAL_OWNER' | 'PLATFORM_ADMIN' = 'CUSTOMER') => {
    const u = await prisma.user.create({ data: { email: mail(k), fullName: `User ${k}`, role, status: 'ACTIVE', passwordHash: await bcrypt.hash(PW, 4) } });
    ids.push(u.id);
    const s = (await http().post('/api/auth/login').send({ identifier: mail(k), password: PW }).expect(200)).body;
    return { id: u.id, access: s.accessToken as string, refresh: s.refreshToken as string };
  };
  const store = async (ownerId: string) => {
    const s = await prisma.store.create({ data: { ownerId, name: `Del ${sfx}`, phone: '+96265550000', city: 'Ajloun', address: 'A 1', lat: 32, lng: 35, commercialRegNumber: 'CR', status: 'APPROVED', logoKey: 'x/logo.png', documents: { create: { type: 'COMMERCIAL_REGISTRATION', fileKey: 'x/reg.pdf' } } } });
    storeIds.push(s.id);
    const car = await prisma.car.create({ data: { storeId: s.id, brand: 'Kia', model: 'Rio', year: 2022, color: 'Red', plateNumber: `D-${sfx % 10000}-${storeIds.length}`, transmission: 'AUTOMATIC', fuelType: 'PETROL', seats: 5, pricing: { create: { pricePerDay: 20 } }, images: { create: { fileKey: 'x/car.jpg', position: 0 } } } });
    return { id: s.id, carId: car.id };
  };
  const booking = (customerId: string, s: { id: string; carId: string }, status: 'ACTIVE' | 'COMPLETED') =>
    prisma.booking.create({ data: { reference: `DEL-${sfx}-${Math.random().toString(36).slice(2, 7)}`, customerId, storeId: s.id, carId: s.carId, status, startAt: new Date(Date.now() - 2 * DAY), endAt: new Date(Date.now() - DAY) } });
  const del = (id: string, as = admin) => http().delete(`/api/admin/users/${id}`).set(bearer(as));

  beforeAll(async () => {
    app = (await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(MailService)
      .useValue({ enabled: true, send: async (to: string, _s: string, text: string) => void mails.push({ to, text }) }).compile()).createNestApplication({ rawBody: true });
    app.setGlobalPrefix('api');
    await app.init();
    prisma = app.get(PrismaService);
    jest.spyOn(app.get(StorageService), 'delete').mockImplementation(async (k: string) => void removed.push(k));
    const a = await user('admin', 'PLATFORM_ADMIN'); admin = a.access; adminId = a.id;
  });
  beforeEach(() => { removed.length = 0; });
  afterAll(async () => {
    await prisma.booking.deleteMany({ where: { storeId: { in: storeIds } } });
    await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
    await prisma.auditLog.deleteMany({ where: { actorId: { in: ids } } });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
    await app.close();
  });

  it('forgot password: the emailed code sets a new password, verifies the email and ends old sessions', async () => {
    const u = await user('forgot');
    await http().post('/api/auth/password/forgot').send({ email: mail('nobody') }).expect(400);
    await http().post('/api/auth/password/forgot').send({ email: mail('forgot').toUpperCase() }).expect(200);
    const code = /(\d{6})/.exec(mails.at(-1)!.text)![1]!;
    const reset = (c: string, password = 'brand-new-pass') => http().post('/api/auth/password/reset').send({ email: mail('forgot'), code: c, password });
    await reset(code, 'short').expect(400);
    await reset(code === '000000' ? '111111' : '000000').expect(401);
    const r = await reset(code).expect(200);
    expect(r.body.user).toMatchObject({ emailVerified: true });
    expect(r.body.user.passwordHash).toBeUndefined();
    await reset(code).expect(401); // once only
    await http().post('/api/auth/refresh').send({ refreshToken: u.refresh }).expect(401);
    await http().post('/api/auth/login').send({ identifier: mail('forgot'), password: PW }).expect(401);
    await http().post('/api/auth/login').send({ identifier: mail('forgot'), password: 'brand-new-pass' }).expect(200);
  });

  it('change own password: needs the current one and keeps only this session', async () => {
    const u = await user('change');
    const change = (current: string) => http().post('/api/users/me/password').set(bearer(u.access)).send({ current, password: 'another-pass-1' });
    await change('wrong-password').expect(400);
    const r = await change(PW).expect(200);
    await http().post('/api/auth/refresh').send({ refreshToken: r.body.refreshToken }).expect(200);
    expect(await bcrypt.compare('another-pass-1', (await prisma.user.findUniqueOrThrow({ where: { id: u.id } })).passwordHash!)).toBe(true);
    expect(await prisma.refreshToken.count({ where: { userId: u.id, revokedAt: null } })).toBe(1);
  });

  it('admin reset: gives a one-time-shown password, never stored in the audit log, and not for admins', async () => {
    const u = await user('reset');
    const reset = (id: string, as = admin) => http().post(`/api/admin/users/${id}/reset-password`).set(bearer(as));
    await reset(u.id, u.access).expect(403);
    await reset(adminId).expect(400);
    const { password } = (await reset(u.id).expect(201)).body;
    expect(password).toMatch(/^[A-Za-z0-9]{12}$/);
    expect(await bcrypt.compare(password, (await prisma.user.findUniqueOrThrow({ where: { id: u.id } })).passwordHash!)).toBe(true);
    await http().post('/api/auth/refresh').send({ refreshToken: u.refresh }).expect(401);
    expect(JSON.stringify(await prisma.auditLog.findMany({ where: { entityId: u.id } }))).not.toContain(password);
  });

  it('a customer without history is removed completely, with their ID files', async () => {
    const u = await user('fresh');
    await prisma.customerProfile.create({ data: { userId: u.id, idDocumentKey: 'x/id.jpg', licenseDocumentKey: 'x/lic.jpg' } });
    await del(u.id, u.access).expect(403);
    await del(adminId).expect(400);
    expect((await del(u.id).expect(200)).body).toEqual({ deleted: true, recordsKept: false });
    expect(await prisma.user.findUnique({ where: { id: u.id } })).toBeNull();
    expect(removed.sort()).toEqual(['x/id.jpg', 'x/lic.jpg']);
    await http().get('/api/users/me').set(bearer(u.access)).expect(401);
    await del(u.id).expect(404);
  });

  it('an owner without history is removed with the store, cars and files', async () => {
    const u = await user('newowner', 'RENTAL_OWNER'), s = await store(u.id);
    await prisma.store.update({ where: { id: s.id }, data: { platformDebt: 3 } });
    await del(u.id).expect(409); // still owes fees
    await prisma.store.update({ where: { id: s.id }, data: { platformDebt: 0 } });
    await del(u.id).expect(200);
    expect(await prisma.store.count({ where: { id: s.id } })).toBe(0);
    expect(await prisma.car.count({ where: { id: s.carId } })).toBe(0);
    expect(removed.sort()).toEqual(['x/car.jpg', 'x/logo.png', 'x/reg.pdf']);
  });

  it('people with past bookings are anonymised; live bookings block deletion', async () => {
    const c = await user('cust'), o = await user('owner', 'RENTAL_OWNER'), s = await store(o.id);
    await prisma.customerProfile.create({ data: { userId: c.id, idDocumentKey: 'x/id2.jpg' } });
    const b = await booking(c.id, s, 'ACTIVE');
    for (const id of [c.id, o.id]) await del(id).expect(409);
    await prisma.booking.update({ where: { id: b.id }, data: { status: 'COMPLETED' } });

    expect((await del(c.id).expect(200)).body).toEqual({ deleted: true, recordsKept: true });
    expect(await prisma.user.findUniqueOrThrow({ where: { id: c.id }, include: { customerProfile: true } })).toMatchObject({ fullName: 'Deleted user', email: null, phone: null, passwordHash: null, status: 'BLOCKED', customerProfile: null });
    expect(removed).toEqual(['x/id2.jpg']);
    await http().get('/api/users/me').set(bearer(c.access)).expect(401);

    await del(o.id).expect(200);
    expect((await prisma.store.findUniqueOrThrow({ where: { id: s.id }, include: { documents: true } }))).toMatchObject({ status: 'SUSPENDED', documents: [] });
    await http().get(`/api/cars/${s.carId}`).expect(404);
    expect(await prisma.booking.count({ where: { id: b.id } })).toBe(1);
    const list = (await http().get('/api/admin/users?q=Deleted user&pageSize=100').set(bearer(admin)).expect(200)).body.items;
    expect(list.filter((x: any) => [c.id, o.id].includes(x.id))).toEqual([]);
  });
});
