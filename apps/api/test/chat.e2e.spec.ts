/** E2E: conversations, Socket.IO real-time delivery, typing, read receipts, push when offline, offers → booking, block/report. */
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import sharp from 'sharp';
import { io, Socket } from 'socket.io-client';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/common/prisma/prisma.service';

const sfx = Date.now();
const PW = 'password123';
const emails = { owner: `co_${sfx}@t.local`, cust: `cc_${sfx}@t.local`, other: `cx_${sfx}@t.local` };
const days = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();

const once = <T = any>(s: Socket, ev: string, ms = 3000) =>
  new Promise<T>((res, rej) => { const t = setTimeout(() => rej(new Error(`timeout waiting for ${ev}`)), ms); s.once(ev, (d: T) => { clearTimeout(t); res(d); }); });
const connect = (url: string, token: string) =>
  new Promise<Socket>((res, rej) => { const s = io(url, { auth: { token }, transports: ['websocket'] }); s.on('connect', () => res(s)); s.on('connect_error', rej); });

describe('Chat & offers (e2e)', () => {
  let app: INestApplication, prisma: PrismaService, url = '';
  const tok: Record<string, string> = {}, id: Record<string, string> = {};
  let storeId = '', carId = '', convId = '';
  let sCust: Socket, sOwner: Socket;
  const http = () => request(app.getHttpServer());
  const auth = (k: string) => ({ Authorization: `Bearer ${tok[k]}` });

  beforeAll(async () => {
    app = (await Test.createTestingModule({ imports: [AppModule] }).compile()).createNestApplication();
    app.setGlobalPrefix('api');
    await app.listen(0);
    url = (await app.getUrl()).replace('[::1]', 'localhost');
    prisma = app.get(PrismaService);
    for (const [k, role] of [['owner', 'RENTAL_OWNER'], ['cust', 'CUSTOMER'], ['other', 'CUSTOMER']] as const) {
      const r = await http().post('/api/auth/register').send({ fullName: `Chat ${k}`, email: emails[k], password: PW, role }).expect(201);
      tok[k] = r.body.accessToken; id[k] = r.body.user.id;
    }
    const s = await http().post('/api/stores').set(auth('owner')).send({ name: 'Chat Store', phone: '+96265550002', city: 'Amman', address: 'X 1', lat: 31.95, lng: 35.91, commercialRegNumber: 'CR-C', taxEnabled: false }).expect(201);
    storeId = s.body.id;
    await prisma.store.update({ where: { id: storeId }, data: { status: 'APPROVED' } });
    carId = (await http().post('/api/cars/mine').set(auth('owner')).send({ brand: 'Kia', model: 'Cerato', year: 2022, color: 'Red', plateNumber: `C-${sfx % 10000}`, transmission: 'AUTOMATIC', fuelType: 'PETROL', seats: 5, pricing: { perDay: 40 } }).expect(201)).body.id;
  });

  afterAll(async () => {
    sCust?.close(); sOwner?.close();
    const convs = (await prisma.conversation.findMany({ where: { storeId }, select: { id: true } })).map((c) => c.id);
    const bookings = (await prisma.booking.findMany({ where: { storeId }, select: { id: true } })).map((b) => b.id);
    for (const t of ['bookingStatusHistory', 'bookingPriceBreakdown'] as const) await (prisma[t] as any).deleteMany({ where: { bookingId: { in: bookings } } });
    await prisma.contract.deleteMany({ where: { bookingId: { in: bookings } } });
    await prisma.booking.deleteMany({ where: { storeId } });
    await prisma.message.deleteMany({ where: { conversationId: { in: convs } } });
    await prisma.offer.deleteMany({ where: { storeId } });
    await prisma.conversation.deleteMany({ where: { storeId } });
    await prisma.report.deleteMany({ where: { reporterId: { in: Object.values(id) } } });
    await prisma.userBlock.deleteMany({ where: { blockerId: { in: Object.values(id) } } });
    await prisma.store.deleteMany({ where: { id: storeId } });
    await prisma.notification.deleteMany({ where: { userId: { in: Object.values(id) } } });
    await prisma.user.deleteMany({ where: { email: { in: Object.values(emails) } } });
    await app.close();
  });

  it('customer opens a chat from the car page; the same chat is reused; owner sees it', async () => {
    const a = await http().post('/api/conversations').set(auth('cust')).send({ carId }).expect(201);
    convId = a.body.id;
    expect((await http().post('/api/conversations').set(auth('cust')).send({ carId }).expect(201)).body.id).toBe(convId);
    expect((await http().get('/api/conversations').set(auth('owner')).expect(200)).body[0]).toMatchObject({ id: convId, counterpart: { name: 'Chat cust' } });
    await http().post('/api/conversations').set(auth('owner')).send({ carId }).expect(403); // owners don't start from a car page
    await http().get(`/api/conversations/${convId}/messages`).set(auth('other')).expect(404);
  });

  it('rejects unauthenticated sockets', async () => {
    const bad = io(url, { auth: { token: 'nope' }, transports: ['websocket'] });
    await once(bad, 'disconnect'); // the server accepts the handshake, fails auth, and drops the client
    expect(bad.connected).toBe(false);
    bad.close();
  });

  it('delivers messages in real time, with typing indicator and read receipts', async () => {
    sCust = await connect(url, tok.cust!);
    sOwner = await connect(url, tok.owner!);

    const got = once(sOwner, 'message:new');
    const ack = await sCust.emitWithAck('message:send', { conversationId: convId, body: 'Is it available this weekend?' });
    expect(ack.ok).toBe(true);
    expect(await got).toMatchObject({ body: 'Is it available this weekend?', senderId: id.cust, readAt: null });

    const typing = once(sCust, 'typing');
    sOwner.emit('typing', { conversationId: convId, typing: true });
    expect(await typing).toMatchObject({ conversationId: convId, userId: id.owner, typing: true });

    const read = once(sCust, 'message:read');
    expect((await sOwner.emitWithAck('message:read', { conversationId: convId })).updated).toBe(1);
    expect(await read).toMatchObject({ conversationId: convId, readerId: id.owner });

    expect((await sCust.emitWithAck('message:send', { conversationId: 'nope', body: 'x' })).ok).toBe(false); // not a member
    expect((await sCust.emitWithAck('message:send', { conversationId: convId, body: '' })).ok).toBe(false); // validation
  });

  it('online recipients get no push; offline recipients do', async () => {
    expect(await prisma.notification.count({ where: { userId: id.owner!, type: 'NEW_MESSAGE' } })).toBe(0);
    sOwner.close();
    await new Promise((r) => setTimeout(r, 200));
    await http().post(`/api/conversations/${convId}/messages`).set(auth('cust')).send({ body: 'Hello?' }).expect(201);
    expect(await prisma.notification.count({ where: { userId: id.owner!, type: 'NEW_MESSAGE' } })).toBe(1);
    sOwner = await connect(url, tok.owner!);
  });

  it('supports image messages and history paging', async () => {
    const img = await sharp({ create: { width: 200, height: 200, channels: 3, background: '#abc' } }).png().toBuffer();
    const m = await http().post(`/api/conversations/${convId}/images`).set(auth('owner')).attach('file', img, 'a.png').expect(201);
    expect(m.body).toMatchObject({ type: 'IMAGE', imageUrl: expect.stringContaining('/api/files/') });
    await http().post(`/api/conversations/${convId}/images`).set(auth('owner')).attach('file', Buffer.from('nope'), 'a.png').expect(400);
    const all = (await http().get(`/api/conversations/${convId}/messages`).set(auth('cust')).expect(200)).body;
    expect(all.map((x: any) => x.type)).toEqual(['TEXT', 'TEXT', 'IMAGE']);
    const older = (await http().get(`/api/conversations/${convId}/messages?before=${all[2].id}&limit=1`).set(auth('cust')).expect(200)).body;
    expect(older).toHaveLength(1);
    expect(older[0].id).toBe(all[1].id);
  });

  it('customer can request an offer; only the store can send one', async () => {
    const r = await http().post(`/api/conversations/${convId}/offer-requests`).set(auth('cust')).send({ carId, startAt: days(5), endAt: days(10), note: 'Best price?' }).expect(201);
    expect(r.body.type).toBe('OFFER_REQUEST');
    const body = { carId, startAt: days(5), endAt: days(10), customPrice: 150 };
    await http().post(`/api/conversations/${convId}/offers`).set(auth('cust')).send(body).expect(403);
    await http().post(`/api/conversations/${convId}/offers`).set(auth('owner')).send({ ...body, customPrice: undefined }).expect(400); // needs price or discount
    await http().post(`/api/conversations/${convId}/offers`).set(auth('owner')).send({ ...body, carId: 'nope' }).expect(400);
  });

  let offerId = '', start = '', end = '';
  it('store sends an offer; the customer gets it live and accepts → booking is pre-filled', async () => {
    start = days(14); end = days(19);
    const live = once(sCust, 'message:new');
    const m = await http().post(`/api/conversations/${convId}/offers`).set(auth('owner')).send({ carId, startAt: start, endAt: end, customPrice: 150, note: 'Weekend special', expiresInHours: 24 }).expect(201);
    offerId = m.body.offer.id;
    expect(await live).toMatchObject({ type: 'OFFER', offer: { id: offerId, status: 'PENDING' } });

    await http().post(`/api/offers/${offerId}/accept`).set(auth('other')).expect(404);
    await http().post(`/api/offers/${offerId}/accept`).set(auth('owner')).expect(403); // role guard
    const upd = once(sOwner, 'offer:updated');
    const a = await http().post(`/api/offers/${offerId}/accept`).set(auth('cust')).expect(201);
    expect(a.body.bookingPrefill).toMatchObject({ carId, offerId });
    expect(await upd).toMatchObject({ offerId, status: 'ACCEPTED' });
    await http().post(`/api/offers/${offerId}/decline`).set(auth('cust')).expect(409); // already answered
  });

  it('the accepted offer sets the price in a quote and in the booking; cancelling gives the offer back', async () => {
    const q = await http().post('/api/pricing/quote').set(auth('cust')).send({ carId, start, end, offerId }).expect(201);
    expect(q.body.quote.subtotal).toBe(150_000); // would be 200 at 40/day × 5
    expect((await http().post('/api/pricing/quote').send({ carId, start, end, offerId })).status).toBe(401);

    // complete the customer profile, then book with the offer
    await prisma.user.update({ where: { id: id.cust! }, data: { phoneVerified: true, phone: `+96279${String(sfx).slice(-7)}` } });
    const jpg = await sharp({ create: { width: 600, height: 400, channels: 3, background: '#999' } }).jpeg().toBuffer();
    await http().put('/api/users/me/profile').set(auth('cust')).send({ nationalId: '5555555555', licenseNumber: 'LIC-9', licenseExpiry: '2033-01-01' }).expect(200);
    await http().post('/api/users/me/profile/id-document').set(auth('cust')).attach('file', jpg, 'i.jpg').expect(201);
    await http().post('/api/users/me/profile/license-document').set(auth('cust')).attach('file', jpg, 'l.jpg').expect(201);
    const area = (await prisma.allowedArea.findFirst({ where: { nameEn: 'Amman' } }))!.id;
    const b = await http().post('/api/bookings').set(auth('cust')).send({ carId, start, end, offerId, allowedArea: { areaId: area }, trackingConsent: true }).expect(201);
    expect(Number(b.body.priceBreakdown.subtotal)).toBe(150);
    expect((await prisma.offer.findUniqueOrThrow({ where: { id: offerId } })).status).toBe('USED');
    // the same offer cannot be used for a second booking
    await http().post('/api/pricing/quote').set(auth('cust')).send({ carId, start, end, offerId }).expect(400);
    await http().post(`/api/bookings/${b.body.id}/status`).set(auth('cust')).send({ to: 'CANCELLED' }).expect(201);
    expect((await prisma.offer.findUniqueOrThrow({ where: { id: offerId } })).status).toBe('ACCEPTED');
  });

  it('expired and declined offers cannot be accepted', async () => {
    const m = await http().post(`/api/conversations/${convId}/offers`).set(auth('owner')).send({ carId, startAt: days(30), endAt: days(32), discountType: 'PERCENTAGE', discountValue: 20 }).expect(201);
    await prisma.offer.update({ where: { id: m.body.offer.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await http().post(`/api/offers/${m.body.offer.id}/accept`).set(auth('cust')).expect(409);
    const m2 = await http().post(`/api/conversations/${convId}/offers`).set(auth('owner')).send({ carId, startAt: days(30), endAt: days(32), discountType: 'FIXED', discountValue: 10 }).expect(201);
    await http().post(`/api/offers/${m2.body.offer.id}/decline`).set(auth('cust')).expect(201);
    await http().post(`/api/offers/${m2.body.offer.id}/accept`).set(auth('cust')).expect(409);
  });

  it('blocking stops messages both ways; reporting reaches the admins', async () => {
    await http().post(`/api/users/${id.owner}/block`).set(auth('cust')).send({ reason: 'spam' }).expect(201);
    await http().post(`/api/conversations/${convId}/messages`).set(auth('owner')).send({ body: 'hi' }).expect(403);
    await http().post(`/api/conversations/${convId}/messages`).set(auth('cust')).send({ body: 'hi' }).expect(403);
    expect((await sCust.emitWithAck('message:send', { conversationId: convId, body: 'x' })).ok).toBe(false);
    await http().delete(`/api/users/${id.owner}/block`).set(auth('cust')).expect(200);
    await http().post(`/api/conversations/${convId}/messages`).set(auth('owner')).send({ body: 'sorry' }).expect(201);

    const admin = await prisma.user.create({ data: { email: `adm_c_${sfx}@t.local`, fullName: 'A', role: 'PLATFORM_ADMIN', status: 'ACTIVE' } });
    await http().post(`/api/users/${id.owner}/report`).set(auth('cust')).send({ reason: 'Abusive language in chat', conversationId: convId }).expect(201);
    expect(await prisma.report.count({ where: { targetUserId: id.owner! } })).toBe(1);
    expect(await prisma.notification.count({ where: { userId: admin.id, type: 'USER_REPORTED' } })).toBe(1);
    await prisma.notification.deleteMany({ where: { userId: admin.id } });
    await prisma.user.delete({ where: { id: admin.id } });
    await http().post(`/api/users/${id.cust}/block`).set(auth('cust')).expect(400); // not yourself
  });

  it('pushes notifications over the socket', async () => {
    const n = once(sCust, 'notification:new');
    await app.get((await import('../src/modules/notifications/notifications.service')).NotificationsService).notify(id.cust!, { type: 'TEST', title: 'Hi', body: 'There' }, { push: false });
    expect(await n).toMatchObject({ title: 'Hi', userId: id.cust });
  });
});
