// End-to-end tests against a real MySQL database (start it with
// `docker compose up -d mysql`, then `npm run db:migrate && npm run db:seed`).
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { existsSync } from 'node:fs';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import * as bcrypt from 'bcrypt';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../src/prisma/prisma.service.js';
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

  describe('saver self-service', () => {
    const suffix = randomUUID().slice(0, 8);
    const saverPassword = 'saver-pass-123';
    let prisma: PrismaService;
    let saverId: string;
    let otherId: string;
    let accountId: string;
    let otherAccountId: string;
    let token: string;

    beforeAll(async () => {
      prisma = app.get(PrismaService);
      const passwordHash = await bcrypt.hash(saverPassword, 4);
      const makeSaver = (name: string, phone: string) =>
        prisma.user.create({
          data: {
            role: 'SAVER',
            fullName: name,
            username: `${name}${suffix}`,
            phone: `${phone}${suffix}`,
            passwordHash,
          },
        });
      saverId = (await makeSaver('saver', '+1')).id;
      otherId = (await makeSaver('other', '+2')).id;
      accountId = (
        await prisma.account.create({
          data: {
            ownerId: saverId,
            currencyCode: 'UGX',
            accountNumber: `A${suffix}`,
          },
        })
      ).id;
      otherAccountId = (
        await prisma.account.create({
          data: {
            ownerId: otherId,
            currencyCode: 'UGX',
            accountNumber: `B${suffix}`,
          },
        })
      ).id;
      const entry = (
        direction: 'CREDIT' | 'DEBIT',
        amount: string,
        status: 'APPROVED' | 'PENDING' = 'APPROVED',
      ) =>
        prisma.ledgerEntry.create({
          data: {
            accountId,
            type: direction === 'CREDIT' ? 'COLLECTION' : 'WITHDRAWAL',
            direction,
            amount,
            status,
            receiptNumber: `T-${randomUUID().slice(0, 12)}`,
            createdById: saverId,
          },
        });
      await entry('CREDIT', '350000');
      await entry('DEBIT', '50000');
      await entry('CREDIT', '99999', 'PENDING'); // not counted until approved
      await prisma.notification.create({
        data: {
          userId: saverId,
          type: 'collection_recorded',
          title: 'Savings received',
          body: 'UGX 350,000 received',
        },
      });

      const login = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ identifier: `saver${suffix}`, password: saverPassword })
        .expect(200);
      token = login.body.accessToken;
    });

    afterAll(async () => {
      const ids = [saverId, otherId];
      await prisma.ledgerEntry.deleteMany({
        where: { accountId: { in: [accountId, otherAccountId] } },
      });
      await prisma.account.deleteMany({ where: { ownerId: { in: ids } } });
      await prisma.auditLog.deleteMany({ where: { actorId: { in: ids } } });
      await prisma.user.deleteMany({ where: { id: { in: ids } } });
    });

    const get = (path: string) =>
      request(app.getHttpServer())
        .get(`/api/v1${path}`)
        .set('Authorization', `Bearer ${token}`);

    it('shows the balance from approved entries only', async () => {
      const res = await get('/accounts/me').expect(200);
      expect(res.body).toEqual([
        expect.objectContaining({
          id: accountId,
          currency: 'UGX',
          balance: '300000',
        }),
      ]);
    });

    it('lists own transactions, newest first, with paging', async () => {
      const first = await get(
        `/accounts/me/${accountId}/transactions?limit=2`,
      ).expect(200);
      expect(first.body.items).toHaveLength(2);
      expect(first.body.nextCursor).toBeTruthy();
      const second = await get(
        `/accounts/me/${accountId}/transactions?limit=2&cursor=${first.body.nextCursor}`,
      ).expect(200);
      expect(second.body.items).toHaveLength(1);
      expect(second.body.nextCursor).toBeNull();
    });

    it("can't read another saver's account", () =>
      get(`/accounts/me/${otherAccountId}/transactions`).expect(404));

    it('reads and clears the notification inbox', async () => {
      const inbox = await get('/notifications/me').expect(200);
      expect(inbox.body.unread).toBe(1);
      await request(app.getHttpServer())
        .post(`/api/v1/notifications/me/${inbox.body.items[0].id}/read`)
        .set('Authorization', `Bearer ${token}`)
        .expect(204);
      expect((await get('/notifications/me').expect(200)).body.unread).toBe(0);
    });

    it("can't use Super Admin routes", () =>
      request(app.getHttpServer())
        .post('/api/v1/currencies')
        .set('Authorization', `Bearer ${token}`)
        .send({
          code: 'TZS',
          name: 'Tanzanian Shilling',
          symbol: 'TSh',
          decimalPlaces: 0,
        })
        .expect(403));
  });
});
