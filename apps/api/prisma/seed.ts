import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

// APPROXIMATE bounding boxes [west, south, east, north]. Replace with official administrative
// boundaries (GeoJSON) via the admin settings before launch.
const CITIES: [string, string, [number, number, number, number]][] = [
  ['Amman', 'عمّان', [35.78, 31.82, 36.08, 32.08]],
  ['Zarqa', 'الزرقاء', [36.02, 32.0, 36.22, 32.15]],
  ['Irbid', 'إربد', [35.8, 32.48, 35.98, 32.62]],
  ['Aqaba', 'العقبة', [34.95, 29.4, 35.08, 29.62]],
];

async function main() {
  for (const [nameEn, nameAr, [w, s, e, n]] of CITIES) {
    const exists = await prisma.allowedArea.findFirst({ where: { nameEn } });
    if (exists) continue;
    await prisma.allowedArea.create({
      data: { type: 'CITY', nameEn, nameAr, polygon: { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] } },
    });
  }

  // Platform admin (change the password immediately in any non-local environment).
  await prisma.user.upsert({
    where: { email: 'admin@rentgo.local' },
    update: {},
    create: {
      email: 'admin@rentgo.local',
      fullName: 'Platform Admin',
      role: 'PLATFORM_ADMIN',
      status: 'ACTIVE',
      emailVerified: true,
      passwordHash: await bcrypt.hash('Admin12345!', 12),
    },
  });

  // ── Demo data (idempotent). Passwords are for LOCAL DEMO ONLY. ──
  const pw = await bcrypt.hash('Demo12345!', 12);
  const owner = await prisma.user.upsert({
    where: { email: 'owner@rentgo.local' }, update: {},
    create: { email: 'owner@rentgo.local', fullName: 'Demo Owner', phone: '+962790000001', role: 'RENTAL_OWNER', status: 'ACTIVE', emailVerified: true, passwordHash: pw },
  });
  await prisma.user.upsert({
    where: { email: 'customer@rentgo.local' }, update: {},
    create: { email: 'customer@rentgo.local', fullName: 'Demo Customer', phone: '+962790000002', role: 'CUSTOMER', status: 'ACTIVE', emailVerified: true, passwordHash: pw },
  });
  let store = await prisma.store.findFirst({ where: { ownerId: owner.id } });
  if (!store) {
    store = await prisma.store.create({
      data: {
        ownerId: owner.id, name: 'Amman Demo Rentals', phone: '+96265550100', city: 'Amman', address: 'Abdali, Amman',
        lat: 31.9539, lng: 35.9106, commercialRegNumber: 'CR-DEMO-1', status: 'APPROVED', allowCashOnPickup: true,
        taxEnabled: true, taxPercent: 16, description: 'Demo store for local development.',
      },
    });
    const cars: [string, string, number, string, 'AUTOMATIC' | 'MANUAL', 'PETROL' | 'HYBRID' | 'ELECTRIC', string, number, number, number | null, number | null][] = [
      ['Toyota', 'Corolla', 2022, 'White', 'AUTOMATIC', 'PETROL', 'economy', 5, 28, 175, 650],
      ['Hyundai', 'Tucson', 2023, 'Grey', 'AUTOMATIC', 'HYBRID', 'suv', 5, 45, 280, 1000],
      ['Kia', 'Picanto', 2021, 'Red', 'MANUAL', 'PETROL', 'economy', 4, 20, null, null],
      ['Tesla', 'Model 3', 2023, 'Black', 'AUTOMATIC', 'ELECTRIC', 'luxury', 5, 70, 420, 1500],
    ];
    const created: string[] = [];
    for (const [brand, model, year, color, transmission, fuelType, category, seats, day, week, month] of cars) {
      const c = await prisma.car.create({
        data: {
          storeId: store.id, brand, model, year, color, transmission, fuelType, category, seats,
          plateNumber: `DEMO-${model.toUpperCase().replace(/\s/g, '')}`, depositAmount: 100, features: ['A/C', 'Bluetooth'],
          pricing: { create: { pricePerDay: day, pricePerWeek: week ?? undefined, pricePerMonth: month ?? undefined } },
        },
      });
      created.push(c.id);
    }
    const d = await prisma.discount.create({
      data: { storeId: store.id, name: 'Welcome 10%', type: 'PERCENTAGE', value: 10, startsAt: new Date(), endsAt: new Date(Date.now() + 365 * 86_400_000), minDays: 3 },
    });
    await prisma.carDiscount.createMany({ data: created.slice(0, 2).map((carId) => ({ carId, discountId: d.id })) });
  }
  console.log('Demo logins: owner@rentgo.local / customer@rentgo.local  (Demo12345!)');
  console.log('Seeded admin@rentgo.local / Admin12345!');
}
main().finally(() => prisma.$disconnect());
