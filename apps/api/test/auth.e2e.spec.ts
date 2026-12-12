/**
 * End-to-end auth tests against the real database in DATABASE_URL (use a throwaway DB).
 * Runs the full Nest app: register → login → /users/me → role guard → refresh rotation → OTP.
 */
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { SmsService } from '../src/modules/auth/sms.service';

describe('Auth (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let lastSms = '';
  const suffix = Date.now();
  const email = `e2e${suffix}@test.local`;
  const phone = `+96279${String(suffix).slice(-7)}`;

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SmsService)
      .useValue({ send: async (_to: string, m: string) => void (lastSms = m) })
      .compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
    prisma = app.get(PrismaService);
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { OR: [{ email }, { phone }] } });
    await app.close();
  });

  let access = '';
  let refresh = '';

  it('rejects weak input', async () => {
    await request(app.getHttpServer()).post('/api/auth/register').send({ fullName: 'A', password: '123' }).expect(400);
  });

  it('registers a rental owner (cannot self-register as admin)', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ fullName: 'Admin Try', email: `x${email}`, password: 'password123', role: 'PLATFORM_ADMIN' })
      .expect(400);
    const r = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ fullName: 'Test Owner', email, password: 'password123', role: 'RENTAL_OWNER' })
      .expect(201);
    expect(r.body.user.passwordHash).toBeUndefined();
    expect(r.body.user.role).toBe('RENTAL_OWNER');
    access = r.body.accessToken;
    refresh = r.body.refreshToken;
  });

  it('rejects duplicate and bad password', async () => {
    await request(app.getHttpServer()).post('/api/auth/register').send({ fullName: 'Dup User', email, password: 'password123' }).expect(409);
    await request(app.getHttpServer()).post('/api/auth/login').send({ identifier: email, password: 'wrongpass' }).expect(401);
  });

  it('protects /users/me and returns profile with token', async () => {
    await request(app.getHttpServer()).get('/api/users/me').expect(401);
    const r = await request(app.getHttpServer()).get('/api/users/me').set('Authorization', `Bearer ${access}`).expect(200);
    expect(r.body.email).toBe(email);
  });

  it('stores ID/license encrypted and returns them masked', async () => {
    const r = await request(app.getHttpServer())
      .put('/api/users/me/profile')
      .set('Authorization', `Bearer ${access}`)
      .send({ nationalId: '9871234567', licenseNumber: 'LIC-445566', licenseExpiry: '2030-01-01' })
      .expect(200);
    expect(r.body.profile.nationalIdMasked).toBe('*******567');
    const row = await prisma.customerProfile.findFirst({ where: { user: { email } } });
    expect(row?.nationalIdEnc).not.toContain('9871234567');
  });

  it('rotates refresh tokens and detects re-use', async () => {
    const r1 = await request(app.getHttpServer()).post('/api/auth/refresh').send({ refreshToken: refresh }).expect(200);
    expect(r1.body.refreshToken).not.toBe(refresh);
    await request(app.getHttpServer()).post('/api/auth/refresh').send({ refreshToken: refresh }).expect(401); // re-use
    await request(app.getHttpServer()).post('/api/auth/refresh').send({ refreshToken: r1.body.refreshToken }).expect(401); // family revoked
  });

  it('phone OTP verifies the account', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ fullName: 'Phone User', phone, password: 'password123' })
      .expect(201);
    const code = /(\d{6})/.exec(lastSms)![1];
    await request(app.getHttpServer()).post('/api/auth/otp/verify').send({ phone, code: code === '000000' ? '111111' : '000000' }).expect(401);
    const v = await request(app.getHttpServer()).post('/api/auth/otp/verify').send({ phone, code }).expect(200);
    expect(v.body.user.phoneVerified).toBe(true);
    expect(v.body.user.status).toBe('ACTIVE');
  });
});
