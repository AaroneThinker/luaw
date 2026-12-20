import { existsSync } from 'node:fs';
import { defineConfig } from 'prisma/config';

// Prisma's CLI doesn't read .env on its own.
if (existsSync('.env')) process.loadEnvFile('.env');

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    // Optional here so `prisma generate` (run on npm install) works without a
    // database; migrate and seed fail clearly if it is missing.
    url: process.env.DATABASE_URL ?? '',
  },
});
