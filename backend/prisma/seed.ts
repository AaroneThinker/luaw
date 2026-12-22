// Seeds the supported currencies and the first Super Admin.
// Run with `npm run db:seed`. Safe to run more than once.
import { existsSync } from 'node:fs';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import * as bcrypt from 'bcrypt';
import { PrismaClient } from '../src/generated/prisma/client.js';

if (existsSync('.env')) process.loadEnvFile('.env');

const prisma = new PrismaClient({
  adapter: new PrismaMariaDb(process.env.DATABASE_URL!),
});

const currencies = [
  { code: 'UGX', name: 'Ugandan Shilling', symbol: 'USh', decimalPlaces: 0 },
  { code: 'USD', name: 'US Dollar', symbol: '$', decimalPlaces: 2 },
  { code: 'KES', name: 'Kenyan Shilling', symbol: 'KSh', decimalPlaces: 2 },
  { code: 'EUR', name: 'Euro', symbol: '€', decimalPlaces: 2 },
];

async function main() {
  for (const c of currencies) {
    await prisma.currency.upsert({
      where: { code: c.code },
      update: {},
      create: c,
    });
  }

  const username = (
    process.env.SEED_SUPER_ADMIN_USERNAME ?? 'superadmin'
  ).toLowerCase();
  const password = process.env.SEED_SUPER_ADMIN_PASSWORD;
  if (!password) throw new Error('Set SEED_SUPER_ADMIN_PASSWORD in .env');

  await prisma.user.upsert({
    where: { username },
    update: {},
    create: {
      role: 'SUPER_ADMIN',
      status: 'ACTIVE',
      fullName: 'Super Admin',
      username,
      email: process.env.SEED_SUPER_ADMIN_EMAIL?.toLowerCase(),
      phone: process.env.SEED_SUPER_ADMIN_PHONE ?? '+256700000000',
      passwordHash: await bcrypt.hash(password, 12),
    },
  });

  console.log(
    `Seeded ${currencies.length} currencies and Super Admin "${username}".`,
  );
}

try {
  await main();
} finally {
  await prisma.$disconnect();
}
