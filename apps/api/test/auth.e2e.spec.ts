/**
 * End-to-end auth tests against the real database in DATABASE_URL (use a throwaway DB).
 * Runs the full Nest app: register → login → /users/me → role guard → refresh rotation → OTP.
 */
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { MailService } from '../src/common/mail/mail.service';
import { SmsService } from '../src/modules/auth/sms.service';

describe('Auth (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let lastSms = '';
  const mails: { to: string; text: string }[] = [];
  const suffix = Date.now();
  const email = `e2e${suffix}@test.local`;
  const phone = `+96279${String(suffix).slice(-7)}`;

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SmsService)
      .useValue({ send: async (_to: string, m: string) => void (lastSms = m) })
      .overrideProvider(MailService)
      .useValue({ enabled: true, send: async (to: string, _s: string, text: string) => { if (to.startsWith('fail')) throw new Error('refused'); mails.push({ to, text }); } })
      .compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
    prisma = app.get(PrismaService);
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { OR: [{ email }, { phone }, { email: { endsWith: `${suffix}@mail.local` } }] } });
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

  describe('email codes', () => {
    const http = () => request(app.getHttpServer());
    const mine = `me${suffix}@mail.local`;
    let tok = '';
    const as = () => ({ Authorization: `Bearer ${tok}` });
    const codeFor = (to: string) => /(\d{6})/.exec(mails.filter((m) => m.to === to).at(-1)!.text)![1]!;
    const wrong = (c: string) => (c === '000000' ? '111111' : '000000');
    const forgetCooldown = () => prisma.otpCode.updateMany({ where: { target: mine }, data: { createdAt: new Date(Date.now() - 61_000) } });

    it('a typo can be corrected until the email is verified, but not to somebody else\'s address', async () => {
      tok = (await http().post('/api/auth/register').send({ fullName: 'Mail User', email: `fail${suffix}@mail.local`, password: 'password123' }).expect(201)).body.accessToken;
      await http().post('/api/users/me/email/request-code').set(as()).expect(500); // delivery failed…
      await http().patch('/api/users/me').set(as()).send({ email }).expect(409);
      await http().patch('/api/users/me').set(as()).send({ email: `  ME${suffix}@mail.local ` }).expect(200);
      expect((await http().get('/api/users/me').set(as())).body).toMatchObject({ email: mine, emailVerified: false });
    });

    it('verifies the email with the code, once', async () => {
      await http().post('/api/users/me/email/request-code').expect(401);
      await http().post('/api/users/me/email/request-code').set(as()).expect(200);
      await http().post('/api/users/me/email/request-code').set(as()).expect(400); // one a minute
      const code = codeFor(mine);
      await http().post('/api/users/me/email/verify').set(as()).send({ code: wrong(code) }).expect(401);
      await http().post('/api/users/me/email/verify').set(as()).send({ code }).expect(200);
      expect((await http().get('/api/users/me').set(as())).body.emailVerified).toBe(true);
      await http().post('/api/users/me/email/verify').set(as()).send({ code }).expect(401);
      await http().patch('/api/users/me').set(as()).send({ email: `other${suffix}@mail.local` }).expect(409);
    });

    it('logs in with an emailed code, only for a verified email', async () => {
      const before = mails.length;
      const unverified = await http().post('/api/auth/email-code/request').send({ email }).expect(400); // registered above, never verified
      const unknown = await http().post('/api/auth/email-code/request').send({ email: `nobody${suffix}@mail.local` }).expect(400);
      expect(unverified.body.code).toBe('EMAIL_NOT_VERIFIED');
      expect(unknown.body).toEqual(unverified.body); // does not reveal which emails are registered
      expect(mails.length).toBe(before);
      await forgetCooldown();
      await http().post('/api/auth/email-code/request').send({ email: mine.toUpperCase() }).expect(200);
      const code = codeFor(mine);
      await http().post('/api/auth/email-code/verify').send({ email: mine, code: wrong(code) }).expect(401);
      expect((await http().post('/api/auth/email-code/verify').send({ email: mine, code }).expect(200)).body.accessToken).toBeTruthy();
    });

    it('five wrong tries kill a code, even when sent in parallel', async () => {
      await forgetCooldown();
      await http().post('/api/auth/email-code/request').send({ email: mine }).expect(200);
      const code = codeFor(mine);
      await Promise.all(Array.from({ length: 5 }, () => http().post('/api/auth/email-code/verify').send({ email: mine, code: wrong(code) }).expect(401)));
      await http().post('/api/auth/email-code/verify').send({ email: mine, code }).expect(401);
    });
  });
});
