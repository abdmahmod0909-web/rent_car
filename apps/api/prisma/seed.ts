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
  console.log('Seeded admin@rentgo.local / Admin12345!  (demo stores/cars are added in a later step)');
}
main().finally(() => prisma.$disconnect());
