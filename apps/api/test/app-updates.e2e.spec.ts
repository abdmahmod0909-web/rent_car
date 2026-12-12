/** E2E: OTA bundle publishing (admin only), compatibility filtering and rollback by deactivation. */
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createHash } from 'crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { cmpVer } from '../src/modules/app-updates/app-updates.module';

const sfx = Date.now() % 100000;
const PW = 'password123';
const emails = { admin: `ota_a_${sfx}@t.local`, cust: `ota_c_${sfx}@t.local` };
// a minimal but zip-shaped buffer: local-file-header magic + a stored "index.html" entry name
const fakeZip = (extra = '') => Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('index.html' + 'x'.repeat(120) + extra)]);

describe('OTA updates (e2e)', () => {
  let app: INestApplication, prisma: PrismaService;
  const tok: Record<string, string> = {};
  const ids: string[] = [];
  const http = () => request(app.getHttpServer());
  const auth = (k: string) => ({ Authorization: `Bearer ${tok[k]}` });
  const V = (n: number) => `9${sfx % 10}.${n}.0`; // unlikely to collide with anything real

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication({ rawBody: true });
    app.setGlobalPrefix('api');
    await app.init();
    prisma = app.get(PrismaService);
    const c = await http().post('/api/auth/register').send({ fullName: 'OTA C', email: emails.cust, password: PW }).expect(201);
    tok.cust = c.body.accessToken; ids.push(c.body.user.id);
    const admin = await prisma.user.create({ data: { email: emails.admin, fullName: 'OTA A', role: 'PLATFORM_ADMIN', status: 'ACTIVE', passwordHash: await (await import('bcryptjs')).hash(PW, 4) } });
    ids.push(admin.id);
    tok.admin = (await http().post('/api/auth/login').send({ identifier: emails.admin, password: PW }).expect(200)).body.accessToken;
  });

  afterAll(async () => {
    await prisma.appBundle.deleteMany({ where: { version: { startsWith: `9${sfx % 10}.` } } });
    await prisma.auditLog.deleteMany({ where: { actorId: { in: ids } } });
    await prisma.refreshToken.deleteMany({ where: { userId: { in: ids } } });
    await prisma.user.deleteMany({ where: { email: { in: Object.values(emails) } } });
    await app.close();
  });

  const publish = (v: string, extra: Record<string, string> = {}, buf = fakeZip(v)) => {
    const r = http().post('/api/admin/app-bundles').set(auth('admin')).field('version', v);
    for (const [k, val] of Object.entries(extra)) r.field(k, val);
    return r.attach('file', buf, 'bundle.zip');
  };

  it('semver compare', () => {
    expect(cmpVer('1.10.0', '1.9.9')).toBeGreaterThan(0);
    expect(cmpVer('1.0.0', '1.0.0')).toBe(0);
  });

  it('only admins can publish', async () => {
    await http().post('/api/admin/app-bundles').set(auth('cust')).field('version', V(1)).attach('file', fakeZip(), 'b.zip').expect(403);
    await http().post('/api/admin/app-bundles').field('version', V(1)).attach('file', fakeZip(), 'b.zip').expect(401);
  });

  it('rejects bad input', async () => {
    await publish('1.2').expect(400);
    await publish(V(1), {}, Buffer.from('not a zip at all, definitely not one'.repeat(5))).expect(400);
    await publish(V(1), {}, Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('other.txt'.repeat(20))])).expect(400);
  });

  it('publishes with the correct checksum, refuses duplicates', async () => {
    const buf = fakeZip('a');
    const r = await publish(V(1), { notes: 'first' }, buf).expect(201);
    expect(r.body.checksum).toBe(createHash('sha256').update(buf).digest('hex'));
    await publish(V(1)).expect(409);
  });

  it('check endpoint: newer + compatible only, with a downloadable signed url', async () => {
    await publish(V(2), { platform: 'android', minNativeVersion: '1.0.0' }).expect(201);
    await publish(V(3), { platform: 'ios' }).expect(201);
    await publish(V(4), { minNativeVersion: '99.0.0' }).expect(201); // needs a newer native app

    const a = await http().get('/api/app-updates/latest').query({ platform: 'android', current: '0.0.1', native: '1.0.0' }).expect(200);
    expect(a.body).toMatchObject({ update: true, version: V(2) });
    expect(a.body.checksum).toHaveLength(64);
    const dl = await http().get(a.body.url.replace(/^https?:\/\/[^/]+/, '')).expect(200);
    expect(Buffer.from(dl.body).length).toBeGreaterThan(50);

    const i = await http().get('/api/app-updates/latest').query({ platform: 'ios', current: '0.0.1', native: '1.0.0' }).expect(200);
    expect(i.body.version).toBe(V(3)); // ios never sees the android-only bundle
    const up = await http().get('/api/app-updates/latest').query({ platform: 'android', current: V(2), native: '1.0.0' }).expect(200);
    expect(up.body.update).toBe(false); // already current; V(4) needs native 99
    await http().get('/api/app-updates/latest').query({ platform: 'windows' }).expect(400);
  });

  it('deactivating a bundle stops it being offered (rollback)', async () => {
    const list = (await http().get('/api/admin/app-bundles').set(auth('admin')).expect(200)).body as any[];
    const b2 = list.find((x) => x.version === V(2))!;
    await http().patch(`/api/admin/app-bundles/${b2.id}`).set(auth('admin')).send({ active: false }).expect(200);
    const r = await http().get('/api/app-updates/latest').query({ platform: 'android', current: '0.0.1', native: '1.0.0' }).expect(200);
    expect(r.body.version).not.toBe(V(2));
  });
});
