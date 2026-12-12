/** E2E: discounts CRUD/linking, public struck-through prices, and the server-side quote (tax, promo, delivery, offers, availability). */
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/common/prisma/prisma.service';

const sfx = Date.now();
const emails = { o1: `d1_${sfx}@t.local`, o2: `d2_${sfx}@t.local`, c1: `dc1_${sfx}@t.local`, c2: `dc2_${sfx}@t.local` };
const PW = 'password123';
const day = (n: number) => new Date(Date.now() + n * 86_400_000 + 3_600_000).toISOString();

describe('Discounts & pricing (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tok: Record<string, string> = {};
  const ids = {} as Record<'o1' | 'o2' | 'c1' | 'c2', string>;
  let carId = '';
  let otherCarId = '';
  let storeId = '';

  const http = () => request(app.getHttpServer());
  const auth = (k: string) => ({ Authorization: `Bearer ${tok[k]}` });
  const quote = (body: object, as?: string) => {
    const r = http().post('/api/pricing/quote');
    return (as ? r.set(auth(as)) : r).send({ carId, ...body });
  };

  beforeAll(async () => {
    app = (await Test.createTestingModule({ imports: [AppModule] }).compile()).createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
    prisma = app.get(PrismaService);
    for (const [k, role] of [['o1', 'RENTAL_OWNER'], ['o2', 'RENTAL_OWNER'], ['c1', 'CUSTOMER'], ['c2', 'CUSTOMER']] as const) {
      const r = await http().post('/api/auth/register').send({ fullName: `U ${k}`, email: emails[k], password: PW, role }).expect(201);
      tok[k] = r.body.accessToken;
      ids[k] = r.body.user.id;
    }
    const mk = async (k: 'o1' | 'o2', tax: boolean) => {
      const s = await http().post('/api/stores').set(auth(k)).send({
        name: `Store ${k}`, phone: '+96265550000', city: 'Amman', address: 'Somewhere 1', lat: 31.95, lng: 35.91,
        commercialRegNumber: `CR-${k}`, taxEnabled: tax, taxPercent: tax ? 16 : 0,
      }).expect(201);
      await prisma.store.update({ where: { id: s.body.id }, data: { status: 'APPROVED' } });
      const c = await http().post('/api/cars/mine').set(auth(k)).send({
        brand: 'Kia', model: 'Rio', year: 2022, color: 'Grey', plateNumber: `P-${k}-${sfx % 10000}`, transmission: 'MANUAL', fuelType: 'PETROL', seats: 5,
        depositAmount: 50, pricing: { perDay: 20, perWeek: 120, perMonth: 400 },
      }).expect(201);
      return { storeId: s.body.id as string, carId: c.body.id as string };
    };
    ({ storeId, carId } = await mk('o1', true));
    ({ carId: otherCarId } = await mk('o2', false));
  });

  afterAll(async () => {
    const stores = { storeId: { in: (await prisma.store.findMany({ where: { owner: { email: { in: [emails.o1, emails.o2] } } }, select: { id: true } })).map((x) => x.id) } };
    await prisma.booking.deleteMany({ where: stores });
    await prisma.offer.deleteMany({ where: stores });
    await prisma.conversation.deleteMany({ where: stores });
    await prisma.store.deleteMany({ where: { owner: { email: { in: [emails.o1, emails.o2] } } } });
    await prisma.user.deleteMany({ where: { email: { in: Object.values(emails) } } });
    await app.close();
  });

  const disc = (o: object = {}) => ({ name: 'Weekly deal', type: 'PERCENTAGE', value: 10, startsAt: day(-1), endsAt: day(60), minDays: 3, ...o });
  let publicDiscountId = '';

  describe('discount management', () => {
    it('validates input', async () => {
      await http().post('/api/discounts').set(auth('o1')).send(disc({ value: 150 })).expect(400);
      await http().post('/api/discounts').set(auth('o1')).send(disc({ endsAt: day(-5) })).expect(400);
      await http().post('/api/discounts').set(auth('c1')).send(disc()).expect(403);
    });

    it('creates from the Discounts page, then links to a car', async () => {
      const r = await http().post('/api/discounts').set(auth('o1')).send(disc()).expect(201);
      publicDiscountId = r.body.id;
      expect(r.body.carIds).toEqual([]);
      const l = await http().put(`/api/cars/mine/${carId}/discounts`).set(auth('o1')).send({ discountIds: [publicDiscountId] }).expect(200);
      expect(l.body[0].carIds).toEqual([carId]);
    });

    it('creates inline from the car form (carIds) with a promo code', async () => {
      const r = await http().post('/api/discounts').set(auth('o1')).send(disc({ name: 'Promo', value: 25, promoCode: 'save25', minDays: 1, carIds: [carId] })).expect(201);
      expect(r.body.promoCode).toBe('SAVE25');
      expect(r.body.carIds).toEqual([carId]);
      await http().post('/api/discounts').set(auth('o1')).send(disc({ promoCode: 'SAVE25' })).expect(409);
    });

    it("cannot link another store's car or discount", async () => {
      await http().post('/api/discounts').set(auth('o2')).send(disc({ carIds: [carId] })).expect(400);
      await http().put(`/api/cars/mine/${carId}/discounts`).set(auth('o2')).send({ discountIds: [] }).expect(404);
      await http().put(`/api/cars/mine/${otherCarId}/discounts`).set(auth('o2')).send({ discountIds: [publicDiscountId] }).expect(400);
      await http().patch(`/api/discounts/${publicDiscountId}`).set(auth('o2')).send({ active: false }).expect(404);
    });

    it('rejects a merged update that breaks the rules', async () => {
      await http().patch(`/api/discounts/${publicDiscountId}`).set(auth('o1')).send({ type: 'PERCENTAGE', value: 101 }).expect(400);
    });
  });

  describe('public display', () => {
    it('shows public discounts with struck-through prices; hides promo-code discounts', async () => {
      const c = await http().get(`/api/cars/${carId}`).expect(200);
      expect(c.body.discounts.map((d: any) => d.name)).toEqual(['Weekly deal']); // promo hidden
      expect(c.body.pricing.pricePerDay).toBeDefined();
      // 3-day minimum → daily price not discounted, weekly (7d) and monthly are: 120→108, 400→360
      expect(c.body.discountedPricing).toEqual({ perDay: 20, perWeek: 108, perMonth: 360 });
    });
  });

  describe('quote', () => {
    it('10 days = 1 week + 3 days, 10% discount, 16% tax, deposit, 3% fee', async () => {
      const r = await quote({ start: day(2), end: day(12) }).expect(201);
      const q = r.body.quote;
      expect(r.body.available).toBe(true);
      expect(q).toMatchObject({ days: 10, weeks: 1, extraDays: 3, subtotal: 180_000, discountTotal: 18_000, netSubtotal: 162_000, taxAmount: 25_920, total: 187_920, deposit: 50_000 });
      expect(q.platformFeeAmount).toBe(4_860); // 3% of 162.000 (tax and deposit excluded)
      expect(q.storeNet + q.platformFeeAmount).toBe(q.total);
    });

    it('promo code replaces the weaker discount (best single wins)', async () => {
      const without = await quote({ start: day(2), end: day(12), promoCode: 'nope' }).expect(201);
      expect(without.body.quote.discountTotal).toBe(18_000);
      const r = await quote({ start: day(2), end: day(12), promoCode: 'save25' }).expect(201);
      expect(r.body.quote.discountTotal).toBe(45_000);
      expect(r.body.quote.discountsApplied[0].name).toBe('Promo');
    });

    it('min days: 2 days does not get the 3-day discount', async () => {
      const r = await quote({ start: day(2), end: day(4) }).expect(201);
      expect(r.body.quote.discountTotal).toBe(0);
      expect(r.body.quote.subtotal).toBe(40_000);
    });

    it('inactive discount is ignored', async () => {
      await http().patch(`/api/discounts/${publicDiscountId}`).set(auth('o1')).send({ active: false }).expect(200);
      expect((await quote({ start: day(2), end: day(12) }).expect(201)).body.quote.discountTotal).toBe(0);
      await http().patch(`/api/discounts/${publicDiscountId}`).set(auth('o1')).send({ active: true }).expect(200);
    });

    it('rejects bad dates', async () => {
      await quote({ start: day(5), end: day(2) }).expect(400);
      await quote({ start: day(-3), end: day(2) }).expect(400);
      await quote({ start: day(1), end: day(800) }).expect(400);
    });

    it('delivery: disabled → 400; per-km fee for both legs; outside radius → 400', async () => {
      const loc = { lat: 31.95, lng: 35.99 }; // ≈ 7.6 km east of the store
      await quote({ start: day(2), end: day(5), handoverMethod: 'DELIVERY', deliveryLocation: loc }).expect(400);
      await prisma.deliveryOption.update({ where: { storeId }, data: { enabled: true, feeType: 'PER_KM', perKmFee: 0.5, maxRadiusKm: 20 } });
      const one = await quote({ start: day(2), end: day(5), handoverMethod: 'DELIVERY', deliveryLocation: loc }).expect(201);
      const both = await quote({ start: day(2), end: day(5), handoverMethod: 'DELIVERY', returnMethod: 'PICKUP_FROM_CUSTOMER', deliveryLocation: loc }).expect(201);
      expect(one.body.quote.deliveryFee).toBeGreaterThan(3_500);
      expect(both.body.quote.deliveryFee).toBe(one.body.quote.deliveryFee * 2);
      await quote({ start: day(2), end: day(5), handoverMethod: 'DELIVERY' }).expect(400); // location missing
      await quote({ start: day(2), end: day(5), handoverMethod: 'DELIVERY', deliveryLocation: { lat: 32.5, lng: 36.5 } }).expect(400); // too far
      // delivery is outside the platform-fee tax base: fee = 3% of (net + delivery)
      const q = one.body.quote;
      expect(q.platformFeeAmount).toBe(Math.round((q.netSubtotal + q.deliveryFee) * 0.03));
    });

    it('availability flag reflects blocked dates and bookings', async () => {
      await http().post(`/api/cars/mine/${carId}/blocked`).set(auth('o1')).send({ from: day(20), to: day(25) }).expect(201);
      expect((await quote({ start: day(21), end: day(23) }).expect(201)).body).toMatchObject({ available: false, unavailableReason: 'BLOCKED' });
      await prisma.booking.create({ data: { reference: `Q-${sfx}`, customerId: ids.c1, storeId, carId, status: 'CONFIRMED', startAt: new Date(day(30)), endAt: new Date(day(33)) } });
      expect((await quote({ start: day(31), end: day(32) }).expect(201)).body).toMatchObject({ available: false, unavailableReason: 'BOOKED' });
      expect((await quote({ start: day(40), end: day(42) }).expect(201)).body.available).toBe(true);
    });

    describe('offers', () => {
      let offerId = '';
      const OFFER_START = day(50);
      const OFFER_END = day(55);
      beforeAll(async () => {
        const conv = await prisma.conversation.create({ data: { customerId: ids.c1, storeId, carId } });
        const o = await prisma.offer.create({
          data: { conversationId: conv.id, storeId, carId, startAt: new Date(OFFER_START), endAt: new Date(OFFER_END), customPrice: 70, expiresAt: new Date(day(3)), status: 'ACCEPTED' },
        });
        offerId = o.id;
      });
      const dates = () => ({ start: OFFER_START, end: OFFER_END });

      it('applies the offer price (and ignores store discounts) for the addressed customer', async () => {
        const r = await quote({ ...dates(), offerId }, 'c1').expect(201);
        expect(r.body.quote).toMatchObject({ subtotal: 70_000, discountTotal: 0, taxAmount: 11_200 });
        expect(r.body.offerId).toBe(offerId);
      });
      it('requires login, the right customer, a pending→accepted offer and matching dates', async () => {
        await quote({ ...dates(), offerId }).expect(401);
        await quote({ ...dates(), offerId }, 'c2').expect(403);
        await quote({ start: day(51), end: day(55), offerId }, 'c1').expect(400);
        await prisma.offer.update({ where: { id: offerId }, data: { status: 'PENDING' } });
        await quote({ ...dates(), offerId }, 'c1').expect(400);
        await prisma.offer.update({ where: { id: offerId }, data: { status: 'ACCEPTED', expiresAt: new Date(Date.now() - 1000) } });
        await quote({ ...dates(), offerId }, 'c1').expect(400);
      });
    });
  });

  it('deleting a discount unlinks it from cars', async () => {
    await http().delete(`/api/discounts/${publicDiscountId}`).set(auth('o1')).expect(200);
    const c = await http().get(`/api/cars/${carId}`).expect(200);
    expect(c.body.discounts).toEqual([]);
  });
});
