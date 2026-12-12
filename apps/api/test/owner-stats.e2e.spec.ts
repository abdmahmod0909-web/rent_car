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
  it('is owner-only', async () => {
    await http().get('/api/owner/stats').set({ Authorization: `Bearer ${tok.cust}` }).expect(403);
    await http().get('/api/owner/stats').expect(401);
  });
});
