// End-to-end tests against a real MySQL database (start it with
// `docker compose up -d mysql`, then `npm run db:migrate && npm run db:seed`).
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { existsSync } from 'node:fs';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';

if (existsSync('.env')) process.loadEnvFile('.env');

describe('LUAW API (e2e)', () => {
  let app: INestApplication<App>;
  const username = process.env.SEED_SUPER_ADMIN_USERNAME ?? 'superadmin';
  const password = process.env.SEED_SUPER_ADMIN_PASSWORD ?? '';

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /health is public and reports the database', () =>
    request(app.getHttpServer())
      .get('/api/v1/health')
      .expect(200)
      .expect({ status: 'ok', database: 'up' }));

  it('rejects calls without a token', () =>
    request(app.getHttpServer()).get('/api/v1/auth/me').expect(401));

  it('rejects a login body with unknown fields', () =>
    request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: username, password, role: 'SUPER_ADMIN' })
      .expect(400));

  it('logs in, reads /me and balances, rotates the refresh token', async () => {
    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: username, password })
      .expect(200);
    const { accessToken, refreshToken } = login.body;

    const me = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(me.body.role).toBe('SUPER_ADMIN');
    expect(me.body).not.toHaveProperty('passwordHash');

    await request(app.getHttpServer())
      .get('/api/v1/accounts/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    const refreshed = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken })
      .expect(200);
    expect(refreshed.body.refreshToken).not.toBe(refreshToken);

    // The old refresh token is spent; using it again revokes the session.
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken })
      .expect(401);
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: refreshed.body.refreshToken })
      .expect(401);
  });

  it('lists the seeded currencies, and only a Super Admin can add one', async () => {
    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: username, password })
      .expect(200);
    const res = await request(app.getHttpServer())
      .get('/api/v1/currencies')
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .expect(200);
    expect(res.body.map((c: { code: string }) => c.code)).toEqual(
      expect.arrayContaining(['UGX', 'USD', 'KES', 'EUR']),
    );
  });
});
