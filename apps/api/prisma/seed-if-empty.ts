// Runs the seed only when the database has no users yet (first boot). Safe to run on every start.
import { PrismaClient } from '@prisma/client';
import { execSync } from 'child_process';

const prisma = new PrismaClient();

async function main() {
  const users = await prisma.user.count();
  await prisma.$disconnect();
  if (users > 0) {
    console.log('[seed] database already has data – skipping seed');
    return;
  }
  console.log('[seed] empty database – seeding…');
  execSync('npx ts-node --transpile-only prisma/seed.ts', { stdio: 'inherit' });
}

main().catch((e) => { console.error(e); process.exit(1); });
