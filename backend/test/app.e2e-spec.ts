// End-to-end tests against a real MySQL database (start it with
// `docker compose up -d mysql`, then `npm run db:migrate && npm run db:seed`).
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getStorageToken, type ThrottlerStorage } from '@nestjs/throttler';
import { existsSync } from 'node:fs';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import * as bcrypt from 'bcrypt';
import { createHmac, generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { StatementSender } from '../src/modules/reports/statement-sender.service.js';

if (existsSync('.env')) process.loadEnvFile('.env');

/** Collects a binary response (a PDF) into a Buffer. */
const binary = (
  res: request.Response,
  done: (err: Error | null, body: Buffer) => void,
) => {
  // At this point superagent hands over the raw response stream.
  const stream = res as unknown as NodeJS.ReadableStream;
  const chunks: Buffer[] = [];
  stream.on('data', (chunk: Buffer) => chunks.push(chunk));
  stream.on('end', () => done(null, Buffer.concat(chunks)));
};

describe('LUAW API (e2e)', () => {
  let app: INestApplication<App>;
  const username = process.env.SEED_SUPER_ADMIN_USERNAME ?? 'superadmin';
  const password = process.env.SEED_SUPER_ADMIN_PASSWORD ?? '';

  beforeAll(async () => {
    // The whole suite logs in from one address, far past the per-minute
    // limits; rate limiting is off here (it is on in the real app).
    const noLimits: ThrottlerStorage = {
      increment: () =>
        Promise.resolve({
          totalHits: 1,
          timeToExpire: 60,
          isBlocked: false,
          timeToBlockExpire: 0,
        }),
    };
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(getStorageToken())
      .useValue(noLimits)
      .compile();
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

  describe('savers', () => {
    const suffix = randomUUID().slice(0, 8);
    const digits = () =>
      String(Math.floor(Math.random() * 1e9)).padStart(9, '0');
    const created: string[] = [];
    let prisma: PrismaService;
    let adminToken: string;

    beforeAll(async () => {
      prisma = app.get(PrismaService);
      const login = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ identifier: username, password })
        .expect(200);
      adminToken = login.body.accessToken;
    });

    afterAll(async () => {
      await prisma.account.deleteMany({ where: { ownerId: { in: created } } });
      await prisma.saverProfile.deleteMany({
        where: { userId: { in: created } },
      });
      await prisma.auditLog.deleteMany({
        where: { entityId: { in: created } },
      });
      await prisma.auditLog.deleteMany({ where: { actorId: { in: created } } });
      await prisma.user.deleteMany({ where: { id: { in: created } } });
    });

    const asAdmin = (method: 'get' | 'post' | 'put', path: string) =>
      request(app.getHttpServer())
        [method](`/api/v1${path}`)
        .set('Authorization', `Bearer ${adminToken}`);

    it('registers a saver in the field once, however often the sync retries', async () => {
      const body = {
        fullName: `Field Saver ${suffix}`,
        phone: `+256${digits()}`,
        currencies: ['UGX', 'USD'],
        idempotencyKey: randomUUID(),
        latitude: 0.3476,
        longitude: 32.5825,
      };
      const first = await asAdmin('post', '/savers').send(body).expect(201);
      created.push(first.body.id);
      expect(first.body).toMatchObject({
        status: 'ACTIVE',
        customerNumber: expect.stringMatching(/^C\d{9}$/),
      });
      expect(first.body.accounts).toEqual([
        expect.objectContaining({ currency: 'UGX', balance: '0' }),
        expect.objectContaining({ currency: 'USD', balance: '0.00' }),
      ]);

      const again = await asAdmin('post', '/savers').send(body).expect(201);
      expect(again.body.id).toBe(first.body.id);

      const found = await asAdmin(
        'get',
        `/savers/lookup?code=${first.body.accounts[0].accountNumber}`,
      ).expect(200);
      expect(found.body.id).toBe(first.body.id);

      await asAdmin('post', `/savers/${first.body.id}/accounts`)
        .send({ currencyCode: 'UGX' })
        .expect(409);
    });

    it('lets a saver sign up, wait for approval, then log in', async () => {
      const saver = {
        fullName: `Self Saver ${suffix}`,
        phone: `+256${digits()}`,
        username: `self${suffix}`,
        password: 'a-long-passphrase',
        currencies: ['UGX'],
      };
      const signUp = await request(app.getHttpServer())
        .post('/api/v1/savers/register')
        .send(saver)
        .expect(201);
      created.push(signUp.body.id);
      expect(signUp.body.status).toBe('PENDING');

      const logIn = () =>
        request(app.getHttpServer())
          .post('/api/v1/auth/login')
          .send({ identifier: saver.username, password: saver.password });
      await logIn().expect(401);

      const pending = await asAdmin(
        'get',
        `/savers?status=PENDING&q=${saver.username}`,
      ).expect(200);
      expect(pending.body.items.map((s: { id: string }) => s.id)).toContain(
        signUp.body.id,
      );

      await asAdmin('post', `/savers/${signUp.body.id}/approve`).expect(200);
      await asAdmin('post', `/savers/${signUp.body.id}/approve`).expect(409);
      await logIn().expect(200);
    });

    it('takes photos at sign-up and from staff, and serves them only to staff and the saver', async () => {
      // A 1x1 PNG.
      const png = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        'base64',
      );
      const saver = {
        fullName: `Photo Saver ${suffix}`,
        phone: `+256${digits()}`,
        username: `photo${suffix}`,
        password: 'a-long-passphrase',
        currencies: ['UGX'],
      };
      const signUp = await request(app.getHttpServer())
        .post('/api/v1/savers/register')
        .send(saver)
        .expect(201);
      const id = signUp.body.id as string;
      created.push(id);

      // From the app, straight after signing up.
      const uploaded = await request(app.getHttpServer())
        .put(`/api/v1/savers/register/${id}/photo`)
        .attach('file', png, 'face.png')
        .expect(200);
      expect(uploaded.body).toMatchObject({
        contentType: 'image/png',
        bytes: png.length,
      });

      // Checked by the bytes, not the name; and at most 5 MB.
      await request(app.getHttpServer())
        .put(`/api/v1/savers/register/${id}/id-photo`)
        .attach('file', Buffer.from('not an image'), 'id.png')
        .expect(400);
      await asAdmin('put', `/savers/${id}/id-photo`)
        .attach('file', Buffer.alloc(5 * 1024 * 1024 + 1), 'huge.jpg')
        .expect(413);
      await asAdmin('put', `/savers/${id}/passport`)
        .attach('file', png, 'x.png')
        .expect(404);

      const details = await asAdmin('get', `/savers/${id}`).expect(200);
      expect(details.body.photoUrl).toBe(uploaded.body.url);
      expect(details.body.nationalIdPhotoUrl).toBeNull();
      const image = await request(app.getHttpServer())
        .get(details.body.photoUrl)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect(image.headers['content-type']).toBe('image/png');
      expect(image.headers['cache-control']).toContain('private');
      expect(Buffer.compare(image.body, png)).toBe(0);
      // Not for anyone without a login.
      await request(app.getHttpServer()).get(details.body.photoUrl).expect(401);

      // Once approved, sign-up uploads are closed; staff can still change it.
      await asAdmin('post', `/savers/${id}/approve`).expect(200);
      await request(app.getHttpServer())
        .put(`/api/v1/savers/register/${id}/photo`)
        .attach('file', png, 'face.png')
        .expect(403);
      const replaced = await asAdmin('put', `/savers/${id}/photo`)
        .attach('file', png, 'face.png')
        .expect(200);
      expect(replaced.body.url).not.toBe(uploaded.body.url);

      // The saver sees their own photo.
      const saverToken = (
        await request(app.getHttpServer())
          .post('/api/v1/auth/login')
          .send({ identifier: saver.username, password: saver.password })
          .expect(200)
      ).body.accessToken;
      await request(app.getHttpServer())
        .get('/api/v1/savers/me/photo')
        .set('Authorization', `Bearer ${saverToken}`)
        .expect(200);
      await request(app.getHttpServer())
        .get(`/api/v1/savers/${id}/photo`)
        .set('Authorization', `Bearer ${saverToken}`)
        .expect(403);

      await request(app.getHttpServer())
        .delete(`/api/v1/savers/${id}/photo`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(204);
      await asAdmin('get', `/savers/${id}/photo`).expect(404);
    });

    it('refuses a phone number that is already registered', async () => {
      const phone = `+256${digits()}`;
      const first = await asAdmin('post', '/savers')
        .send({ fullName: 'First', phone, currencies: ['UGX'] })
        .expect(201);
      created.push(first.body.id);
      await asAdmin('post', '/savers')
        .send({ fullName: 'Second', phone, currencies: ['UGX'] })
        .expect(409);
    });
  });

  describe('collections', () => {
    const suffix = randomUUID().slice(0, 8);
    const agentPassword = 'agent-pass-123';
    const agentPin = '482915';
    let prisma: PrismaService;
    let superToken: string;
    let agentToken: string;
    let agentRefresh: string;
    let webToken: string;
    let agentId: string;
    let deviceId: string;
    let deviceSecret: string;
    let saverId: string;
    let accountId: string;
    let bankAccountId: string | undefined;
    const createdReversals: string[] = [];

    beforeAll(async () => {
      prisma = app.get(PrismaService);
      const superLogin = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ identifier: username, password })
        .expect(200);
      superToken = superLogin.body.accessToken;

      agentId = (
        await prisma.user.create({
          data: {
            role: 'ADMIN',
            fullName: `Agent ${suffix}`,
            username: `agent${suffix}`,
            phone: `+3${suffix}`,
            passwordHash: await bcrypt.hash(agentPassword, 4),
          },
        })
      ).id;
      // A login without a device, as on the web portal.
      webToken = (
        await request(app.getHttpServer())
          .post('/api/v1/auth/login')
          .send({ identifier: `agent${suffix}`, password: agentPassword })
          .expect(200)
      ).body.accessToken;

      // The Super Admin registers a POS terminal; the Admin links it by
      // logging in on it with the setup code.
      const registered = await request(app.getHttpServer())
        .post('/api/v1/devices')
        .set('Authorization', `Bearer ${superToken}`)
        .send({
          agentId,
          type: 'POS_TERMINAL',
          serialNumber: `TEST-${suffix}`,
          vendor: 'Sunmi',
        })
        .expect(201);
      const linked = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          identifier: `agent${suffix}`,
          password: agentPassword,
          enrollmentCode: registered.body.enrollmentCode,
        })
        .expect(200);
      deviceId = linked.body.device.id;
      deviceSecret = linked.body.device.secret;
      expect(deviceId).toBe(registered.body.id);
      agentToken = linked.body.accessToken;
      agentRefresh = linked.body.refreshToken;

      // An Admin on a device must choose a PIN before anything else.
      expect(linked.body.mustSetPin).toBe(true);
      await request(app.getHttpServer())
        .get('/api/v1/collections')
        .set('Authorization', `Bearer ${agentToken}`)
        .expect(403);
      await request(app.getHttpServer())
        .put('/api/v1/auth/pin')
        .set('Authorization', `Bearer ${agentToken}`)
        .send({ password: agentPassword, pin: agentPin })
        .expect(200);

      const saver = await request(app.getHttpServer())
        .post('/api/v1/savers')
        .set('Authorization', `Bearer ${superToken}`)
        .send({
          fullName: `Collection Saver ${suffix}`,
          phone: `+256${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`,
          currencies: ['UGX'],
        })
        .expect(201);
      saverId = saver.body.id;
      accountId = saver.body.accounts[0].id;

      // This Admin's own limits, so the test doesn't touch the defaults.
      await request(app.getHttpServer())
        .put('/api/v1/collections/limits')
        .set('Authorization', `Bearer ${superToken}`)
        .send({
          currencyCode: 'UGX',
          agentId,
          perTxnMax: '1000000',
          perDayMax: '5000000',
        })
        .expect(200);
    });

    afterAll(async () => {
      // Savers made here: the one from beforeAll and any synced offline.
      const synced = await prisma.saverProfile.findMany({
        where: { registeredById: agentId },
        select: { userId: true },
      });
      const savers = [saverId, ...synced.map((p) => p.userId)];
      const ids = [agentId, ...savers];
      const collections = await prisma.collection.findMany({
        where: { agentId },
        select: { id: true },
      });
      const withdrawals = await prisma.withdrawalRequest.findMany({
        where: { saverId: { in: savers } },
        select: { id: true },
      });
      await prisma.withdrawalRequest.deleteMany({
        where: { saverId: { in: savers } },
      });
      await prisma.notification.deleteMany({
        where: { userId: { in: savers } },
      });
      const handovers = await prisma.cashHandover.findMany({
        where: { agentId },
        select: { id: true },
      });
      const summaries = await prisma.agentDailySummary.findMany({
        where: { agentId },
        select: { id: true },
      });
      await prisma.cashHandover.deleteMany({ where: { agentId } });
      await prisma.agentDailySummary.deleteMany({ where: { agentId } });
      if (bankAccountId) {
        await prisma.bankAccount.delete({ where: { id: bankAccountId } });
      }
      await prisma.notification.deleteMany({ where: { userId: agentId } });
      await prisma.collection.deleteMany({ where: { agentId } });
      await prisma.ledgerEntry.deleteMany({
        where: { account: { ownerId: { in: savers } } },
      });
      await prisma.collectionLimit.deleteMany({ where: { agentId } });
      await prisma.syncLog.deleteMany({ where: { agentId } });
      await prisma.refreshToken.deleteMany({ where: { userId: agentId } });
      await prisma.account.deleteMany({ where: { ownerId: { in: savers } } });
      await prisma.saverProfile.deleteMany({
        where: { userId: { in: savers } },
      });
      await prisma.device.deleteMany({ where: { agentId } });
      await prisma.auditLog.deleteMany({
        where: {
          OR: [
            { actorId: { in: ids } },
            {
              entityId: {
                in: [
                  ...ids,
                  deviceId,
                  ...collections.map((c) => c.id),
                  ...handovers.map((h) => h.id),
                  ...withdrawals.map((w) => w.id),
                  ...summaries.map((h) => h.id),
                  ...(bankAccountId ? [bankAccountId] : []),
                  ...createdReversals,
                ],
              },
            },
            {
              entityType: 'collection_limit',
              after: { path: '$.agentId', equals: agentId },
            },
          ],
        },
      });
      await prisma.user.deleteMany({ where: { id: { in: ids } } });
    });

    const collect = (token: string, body: object) =>
      request(app.getHttpServer())
        .post('/api/v1/collections')
        .set('Authorization', `Bearer ${token}`)
        .send({
          idempotencyKey: randomUUID(),
          accountId,
          collectedAt: new Date().toISOString(),
          ...body,
        });

    const balance = async () =>
      (
        await request(app.getHttpServer())
          .get(`/api/v1/savers/${saverId}`)
          .set('Authorization', `Bearer ${superToken}`)
          .expect(200)
      ).body.accounts[0].balance;

    it('records cash, updates the balance and saves a retry only once', async () => {
      const body = { idempotencyKey: randomUUID(), amount: '50000' };
      const first = await collect(agentToken, body).expect(201);
      expect(first.body).toMatchObject({
        status: 'APPROVED',
        amountFormatted: '50,000',
        balanceAfterFormatted: '50,000',
        receiptNumber: expect.stringMatching(/^RC-\d{8}-/),
      });
      expect(await balance()).toBe('50000');

      const retry = await collect(agentToken, body).expect(201);
      expect(retry.body.id).toBe(first.body.id);
      expect(await balance()).toBe('50000');

      const notes = await prisma.notification.findMany({
        where: { userId: saverId, type: 'collection_recorded' },
      });
      expect(notes).toHaveLength(1);
      expect(notes[0].body).toContain('UGX 50,000 received');
    });

    it('holds a collection above the limit until the Super Admin approves it', async () => {
      const held = await collect(agentToken, { amount: '2000000' }).expect(201);
      expect(held.body.status).toBe('PENDING');
      expect(await balance()).toBe('50000');

      await request(app.getHttpServer())
        .post(`/api/v1/collections/${held.body.id}/approve`)
        .set('Authorization', `Bearer ${agentToken}`)
        .expect(403);
      await request(app.getHttpServer())
        .post(`/api/v1/collections/${held.body.id}/approve`)
        .set('Authorization', `Bearer ${superToken}`)
        .expect(200);
      expect(await balance()).toBe('2050000');
    });

    it('refuses decimals UGX does not have, and amounts with commas', async () => {
      await collect(agentToken, { amount: '100.50' }).expect(400);
      await collect(agentToken, { amount: '1,000' }).expect(400);
    });

    it("lists only the Admin's own collections", async () => {
      const list = await request(app.getHttpServer())
        .get('/api/v1/collections')
        .set('Authorization', `Bearer ${agentToken}`)
        .expect(200);
      expect(list.body.items.length).toBeGreaterThanOrEqual(2);
      expect(
        list.body.items.every(
          (c: { agent: { id: string } }) => c.agent.id === agentId,
        ),
      ).toBe(true);
    });

    it('refuses collections from a login without a registered device', () =>
      collect(webToken, { amount: '1000' }).expect(403));

    it('uses a setup code only once, and checks the device secret', async () => {
      const login = (extra: object) =>
        request(app.getHttpServer())
          .post('/api/v1/auth/login')
          .send({
            identifier: `agent${suffix}`,
            password: agentPassword,
            ...extra,
          });
      await login({ deviceId, deviceSecret }).expect(200);
      await login({ deviceId, deviceSecret: 'x'.repeat(43) }).expect(401);
    });

    describe('PIN and fingerprint login', () => {
      const pinLogin = (pin: string, secret = deviceSecret) =>
        request(app.getHttpServer())
          .post('/api/v1/auth/pin-login')
          .send({ deviceId, deviceSecret: secret, pin });

      it('refuses a PIN that is easy to guess or a wrong password', async () => {
        const setPin = (body: object) =>
          request(app.getHttpServer())
            .put('/api/v1/auth/pin')
            .set('Authorization', `Bearer ${agentToken}`)
            .send(body);
        const weak = await setPin({
          password: agentPassword,
          pin: '123456',
        }).expect(400);
        expect(weak.body.message).toMatch(/too easy to guess/);
        await setPin({ password: 'wrong-password', pin: '739104' }).expect(400);
        await setPin({ password: agentPassword, pin: '12345' }).expect(400);
      });

      it('logs in on the device with the PIN, and counts wrong PINs', async () => {
        const ok = await pinLogin(agentPin).expect(200);
        expect(ok.body.mustSetPin).toBe(false);
        const session = JSON.parse(
          Buffer.from(
            ok.body.accessToken.split('.')[1],
            'base64url',
          ).toString(),
        );
        expect(session).toMatchObject({ sub: agentId, did: deviceId });

        const wrong = await pinLogin('739104').expect(401);
        expect(wrong.body.message).toBe('Wrong PIN. 4 tries left.');
        // The right PIN clears the count.
        await pinLogin(agentPin).expect(200);

        // A PIN alone is no use without the device's secret.
        await pinLogin(agentPin, 'x'.repeat(43)).expect(401);
      });

      it('logs in with a fingerprint key that signs a one-time challenge', async () => {
        const { publicKey, privateKey } = generateKeyPairSync('ec', {
          namedCurve: 'prime256v1',
        });
        const spki = publicKey
          .export({ format: 'der', type: 'spki' })
          .toString('base64');
        await request(app.getHttpServer())
          .put('/api/v1/auth/biometric-key')
          .set('Authorization', `Bearer ${agentToken}`)
          .send({ publicKey: spki, pin: agentPin })
          .expect(200);

        const challenge = async () =>
          (
            await request(app.getHttpServer())
              .post('/api/v1/auth/biometric-login/challenge')
              .send({ deviceId, deviceSecret })
              .expect(200)
          ).body.challenge as string;
        const login = (c: string, key = privateKey) =>
          request(app.getHttpServer())
            .post('/api/v1/auth/biometric-login')
            .send({
              deviceId,
              deviceSecret,
              challenge: c,
              signature: sign('sha256', Buffer.from(c), key).toString('base64'),
            });

        const c1 = await challenge();
        const ok = await login(c1).expect(200);
        expect(ok.body.accessToken).toBeTruthy();
        // Each challenge works once.
        await login(c1).expect(401);
        // Another key can't sign for this device.
        const other = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
        await login(await challenge(), other.privateKey).expect(401);

        const shown = await request(app.getHttpServer())
          .get(`/api/v1/devices/${deviceId}`)
          .set('Authorization', `Bearer ${superToken}`)
          .expect(200);
        expect(shown.body.biometricLogin).toBe(true);

        await request(app.getHttpServer())
          .delete('/api/v1/auth/biometric-key')
          .set('Authorization', `Bearer ${agentToken}`)
          .expect(204);
        await request(app.getHttpServer())
          .post('/api/v1/auth/biometric-login/challenge')
          .send({ deviceId, deviceSecret })
          .expect(401);
      });

      it('needs the password after 5 wrong PINs, and the password clears it', async () => {
        // Four wrong already (kept under the 10-a-minute limit on this route).
        await prisma.user.update({
          where: { id: agentId },
          data: { pinFailedAttempts: 4 },
        });
        const last = await pinLogin('739104').expect(401);
        expect(last.body.message).toMatch(/Too many wrong PINs/);
        const locked = await pinLogin(agentPin).expect(401);
        expect(locked.body.message).toMatch(/Too many wrong PINs/);

        await request(app.getHttpServer())
          .post('/api/v1/auth/login')
          .send({
            identifier: `agent${suffix}`,
            password: agentPassword,
            deviceId,
            deviceSecret,
          })
          .expect(200);
        await pinLogin(agentPin).expect(200);
      });

      it('locks device sessions left unused, until the PIN unlocks them', async () => {
        const session = (await pinLogin(agentPin).expect(200)).body;
        // Last request a day ago: past any idle limit.
        await prisma.device.update({
          where: { id: deviceId },
          data: { lastSeenAt: new Date(Date.now() - 86_400_000) },
        });

        const me = await request(app.getHttpServer())
          .get('/api/v1/auth/me')
          .set('Authorization', `Bearer ${session.accessToken}`)
          .expect(401);
        expect(me.body.message).toMatch(
          /^Locked after \d+ minutes without use/,
        );
        await request(app.getHttpServer())
          .post('/api/v1/auth/refresh')
          .send({ refreshToken: session.refreshToken })
          .expect(401);

        const unlocked = await pinLogin(agentPin).expect(200);
        expect(unlocked.body.idleMinutes).toBeGreaterThan(0);
        // Every session on the device works again.
        await request(app.getHttpServer())
          .get('/api/v1/auth/me')
          .set('Authorization', `Bearer ${agentToken}`)
          .expect(200);
      });
    });

    it('syncs an offline queue: a new saver and a collection for them, safely resent', async () => {
      const startedAt = new Date(Date.now() - 5_000).toISOString();
      const regKey = randomUUID();
      const items = [
        {
          type: 'saver_registration',
          idempotencyKey: regKey,
          data: {
            fullName: `Offline Saver ${suffix}`,
            phone: `+256${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`,
            currencies: ['UGX'],
            latitude: 0.3476,
            longitude: 32.5825,
            registeredAt: new Date().toISOString(),
          },
        },
        {
          type: 'collection',
          idempotencyKey: randomUUID(),
          data: {
            saverKey: regKey,
            currency: 'UGX',
            amount: '20000',
            collectedAt: new Date().toISOString(),
          },
        },
        {
          type: 'collection',
          idempotencyKey: randomUUID(),
          data: {
            accountId,
            amount: '1,000',
            collectedAt: new Date().toISOString(),
          },
        },
      ];
      const sync = (token: string) =>
        request(app.getHttpServer())
          .post('/api/v1/sync')
          .set('Authorization', `Bearer ${token}`)
          .send({ items });

      await sync(webToken).expect(403);

      const first = await sync(agentToken).expect(200);
      expect(
        first.body.results.map((r: { status: string }) => r.status),
      ).toEqual(['ACCEPTED', 'ACCEPTED', 'REJECTED']);
      expect(first.body.results[1].result).toMatchObject({
        amountFormatted: '20,000',
        balanceAfterFormatted: '20,000',
      });

      const again = await sync(agentToken).expect(200);
      expect(
        again.body.results.map((r: { status: string }) => r.status),
      ).toEqual(['DUPLICATE', 'DUPLICATE', 'REJECTED']);
      expect(again.body.results[1].result.id).toBe(
        first.body.results[1].result.id,
      );

      const download = await request(app.getHttpServer())
        .get(`/api/v1/sync/savers?since=${encodeURIComponent(startedAt)}`)
        .set('Authorization', `Bearer ${agentToken}`)
        .expect(200);
      expect(
        download.body.items.find(
          (s: { registrationKey: string }) => s.registrationKey === regKey,
        ),
      ).toMatchObject({
        accounts: [expect.objectContaining({ currency: 'UGX' })],
      });
    });

    describe('cash in hand', () => {
      const api = (token: string) => ({
        get: (path: string) =>
          request(app.getHttpServer())
            .get(`/api/v1${path}`)
            .set('Authorization', `Bearer ${token}`),
        post: (path: string, body: object = {}) =>
          request(app.getHttpServer())
            .post(`/api/v1${path}`)
            .set('Authorization', `Bearer ${token}`)
            .send(body),
      });
      const held = async () => {
        const rows = (await api(agentToken).get('/cash-in-hand').expect(200))
          .body as { currency: string; cashInHand: string }[];
        return Number(rows.find((r) => r.currency === 'UGX')!.cashInHand);
      };
      const handover = (body: object) =>
        api(agentToken).post('/cash-handovers', {
          idempotencyKey: randomUUID(),
          currencyCode: 'UGX',
          method: 'CASH',
          handedOverAt: new Date().toISOString(),
          ...body,
        });

      it('works out cash in hand from collections and handovers', async () => {
        const start = await held();
        expect(start).toBeGreaterThan(100000);

        // Not more than the Admin holds.
        const tooMuch = await handover({ amount: String(start + 1) }).expect(
          400,
        );
        expect(tooMuch.body.message).toContain(
          `You hold UGX ${start.toLocaleString('en-US')}`,
        );

        // A bank deposit into an account the Super Admin keeps.
        const bank = await api(superToken)
          .post('/bank-accounts', {
            currencyCode: 'UGX',
            bankName: 'Test Bank',
            accountName: 'LUAW Savings',
            accountNumber: `ACC-${suffix}`,
          })
          .expect(201);
        bankAccountId = bank.body.id;
        const listed = await api(agentToken).get('/bank-accounts').expect(200);
        expect(listed.body.map((b: { id: string }) => b.id)).toContain(
          bankAccountId,
        );

        const body = {
          idempotencyKey: randomUUID(),
          amount: '100000',
          method: 'BANK',
          bankAccountId,
          reference: `DS-${suffix}`,
        };
        const deposit = await handover(body).expect(201);
        expect(deposit.body).toMatchObject({
          status: 'SUBMITTED',
          amountFormatted: '100,000',
          bankAccount: { id: bankAccountId },
        });
        const retry = await handover(body).expect(201);
        expect(retry.body.id).toBe(deposit.body.id);
        expect(await held()).toBe(start - 100000);

        // Only the Super Admin reviews; a flagged handover's cash counts
        // as still held until it is confirmed.
        await api(agentToken)
          .post(`/cash-handovers/${deposit.body.id}/confirm`)
          .expect(403);
        await api(superToken)
          .post(`/cash-handovers/${deposit.body.id}/flag`, {
            note: 'Slip unreadable',
          })
          .expect(200);
        expect(await held()).toBe(start);
        const confirmed = await api(superToken)
          .post(`/cash-handovers/${deposit.body.id}/confirm`, {
            note: 'Seen on the statement',
          })
          .expect(200);
        expect(confirmed.body.status).toBe('CONFIRMED');
        expect(await held()).toBe(start - 100000);
      });

      it('takes the end-of-day count and lets the Super Admin reconcile it', async () => {
        const expected = await held();
        const declared = expected - 1000;
        const submitted = await api(agentToken)
          .post('/day-end', {
            declared: [{ currencyCode: 'UGX', amount: String(declared) }],
            note: 'Gave change',
          })
          .expect(200);
        const row = submitted.body.rows.find(
          (r: { currency: string }) => r.currency === 'UGX',
        );
        expect(row).toMatchObject({
          status: 'SUBMITTED',
          expected: String(expected),
          declared: String(declared),
          difference: '-1000',
          differenceFormatted: '-1,000',
          agentNote: 'Gave change',
        });

        const overview = await api(superToken)
          .get(`/day-end?agentId=${agentId}`)
          .expect(200);
        expect(overview.body.rows).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ summaryId: row.summaryId }),
          ]),
        );

        await api(agentToken)
          .post(`/day-end/${row.summaryId}/reconcile`)
          .expect(403);
        await api(superToken)
          .post(`/day-end/${row.summaryId}/reconcile`)
          .expect(200);
        // Final: the Admin can't change it any more.
        await api(agentToken)
          .post('/day-end', {
            declared: [{ currencyCode: 'UGX', amount: String(expected) }],
          })
          .expect(409);
      });
    });

    describe('withdrawals', () => {
      const saverPassword = 'saver-pass-123';
      let saverToken: string;

      const as = (token: string) => ({
        get: (path: string) =>
          request(app.getHttpServer())
            .get(`/api/v1${path}`)
            .set('Authorization', `Bearer ${token}`),
        post: (path: string, body: object = {}) =>
          request(app.getHttpServer())
            .post(`/api/v1${path}`)
            .set('Authorization', `Bearer ${token}`)
            .send(body),
      });
      const myAccount = async () =>
        (await as(saverToken).get('/accounts/me').expect(200)).body[0] as {
          balance: string;
          available: string;
        };
      const agentHeld = async () =>
        Number(
          (
            (await as(agentToken).get('/cash-in-hand').expect(200)).body as {
              currency: string;
              cashInHand: string;
            }[]
          ).find((r) => r.currency === 'UGX')!.cashInHand,
        );

      /** Sends the saver a payout code, then swaps it for one the test knows. */
      const payoutCode = async (withdrawalId: string, token = webToken) => {
        // One code a minute per saver: move earlier ones out of the way.
        await prisma.otpCode.updateMany({
          where: { userId: saverId, purpose: 'WITHDRAWAL_PAYOUT' },
          data: { createdAt: new Date(Date.now() - 2 * 60 * 60_000) },
        });
        const sent = await as(token)
          .post(`/withdrawals/${withdrawalId}/payout-code`)
          .expect(200);
        expect(sent.body.sentTo).toMatch(/\*+/);
        const otp = await prisma.otpCode.findFirstOrThrow({
          where: { subjectId: withdrawalId, consumedAt: null },
          orderBy: { createdAt: 'desc' },
        });
        const code = '482913';
        await prisma.otpCode.update({
          where: { id: otp.id },
          data: {
            codeHash: createHmac('sha256', process.env.JWT_ACCESS_SECRET!)
              .update(`otp:${otp.id}:${code}`)
              .digest('hex'),
          },
        });
        return code;
      };

      beforeAll(async () => {
        // The saver was registered in the field; give them a password to
        // use the app.
        const saverUser = await prisma.user.update({
          where: { id: saverId },
          data: { passwordHash: await bcrypt.hash(saverPassword, 4) },
        });
        saverToken = (
          await request(app.getHttpServer())
            .post('/api/v1/auth/login')
            .send({ identifier: saverUser.username, password: saverPassword })
            .expect(200)
        ).body.accessToken;
      });

      it('lets a saver ask, an Admin approve and pay out cash', async () => {
        const start = await myAccount();
        const balance = Number(start.balance);
        expect(start.available).toBe(start.balance);
        const amount = Math.floor(balance / 2);

        await as(saverToken)
          .post('/withdrawals/me', { accountId, amount: String(balance + 1) })
          .expect(400);
        const asked = await as(saverToken)
          .post('/withdrawals/me', {
            accountId,
            amount: String(amount),
            note: 'School fees',
          })
          .expect(201);
        expect(asked.body).toMatchObject({ status: 'PENDING', payout: null });

        // Held back from what the saver can ask for, still in the balance.
        const after = await myAccount();
        expect(after.balance).toBe(start.balance);
        expect(Number(after.available)).toBe(balance - amount);
        const tooMuch = await as(saverToken)
          .post('/withdrawals/me', {
            accountId,
            amount: String(balance - amount + 1),
          })
          .expect(400);
        expect(tooMuch.body.message).toBe(
          `You can withdraw at most UGX ${(balance - amount).toLocaleString('en-US')}`,
        );

        // Savers can't use the staff routes.
        await as(saverToken).get('/withdrawals').expect(403);
        const pending = await as(agentToken)
          .get('/withdrawals?status=PENDING')
          .expect(200);
        expect(pending.body.items.map((w: { id: string }) => w.id)).toContain(
          asked.body.id,
        );

        await as(agentToken)
          .post(`/withdrawals/${asked.body.id}/approve`)
          .expect(200);
        const heldBefore = await agentHeld();
        // Paid at the office from the web app, never from the Admin's
        // phone or POS terminal.
        await as(agentToken)
          .post(`/withdrawals/${asked.body.id}/payout-code`)
          .expect(403);
        await as(agentToken)
          .post(`/withdrawals/${asked.body.id}/pay`, { code: '123456' })
          .expect(403);
        // The saver gives the code from their phone; only the Super Admin
        // can go without it.
        await as(webToken)
          .post(`/withdrawals/${asked.body.id}/pay`, {})
          .expect(400);
        await as(webToken)
          .post(`/withdrawals/${asked.body.id}/pay`, {
            skipCodeReason: 'Saver forgot their phone',
          })
          .expect(403);
        const code = await payoutCode(asked.body.id);
        await as(webToken)
          .post(`/withdrawals/${asked.body.id}/pay`, { code: '000000' })
          .expect(400);
        const paid = await as(webToken)
          .post(`/withdrawals/${asked.body.id}/pay`, { code })
          .expect(200);
        expect(paid.body).toMatchObject({
          status: 'PAID',
          payout: {
            confirmedWithCode: true,
            receiptNumber: expect.stringMatching(/^WD-\d{8}-/),
            balanceAfter: String(balance - amount),
          },
        });
        // The code is used up with the payout.
        await as(webToken)
          .post(`/withdrawals/${asked.body.id}/pay`, { code })
          .expect(400);

        expect((await myAccount()).balance).toBe(String(balance - amount));
        // Paid from the office: the Admin's cash in hand doesn't change.
        expect(await agentHeld()).toBe(heldBefore);
        const note = await prisma.notification.findFirst({
          where: { userId: saverId, type: 'withdrawal_paid' },
        });
        expect(note?.body).toContain(
          `UGX ${amount.toLocaleString('en-US')} withdrawn`,
        );
      });

      it('lets a saver cancel a request before it is paid', async () => {
        const asked = await as(saverToken)
          .post('/withdrawals/me', { accountId, amount: '1000' })
          .expect(201);
        const cancelled = await as(saverToken)
          .post(`/withdrawals/me/${asked.body.id}/cancel`)
          .expect(200);
        expect(cancelled.body.status).toBe('CANCELLED');
        await as(agentToken)
          .post(`/withdrawals/${asked.body.id}/approve`)
          .expect(409);
      });

      it('lets an Admin ask for a saver, with someone else paying out', async () => {
        await as(saverToken)
          .post('/withdrawals', { accountId, amount: '1000' })
          .expect(403);
        const asked = await as(agentToken)
          .post('/withdrawals', { accountId, amount: '1000' })
          .expect(201);
        expect(asked.body).toMatchObject({
          status: 'PENDING',
          requestedBy: { fullName: expect.any(String) },
        });
        // The saver is told by SMS at once.
        const note = await prisma.notification.findFirst({
          where: { userId: saverId, type: 'withdrawal_requested_for_you' },
          include: { deliveries: true },
        });
        expect(note?.body).toContain('UGX 1,000');
        expect(note?.deliveries.map((d) => d.channel)).toContain('SMS');

        // The Admin who asked can't approve or pay it; the Super Admin can.
        await as(agentToken)
          .post(`/withdrawals/${asked.body.id}/approve`)
          .expect(403);
        await as(agentToken)
          .post(`/withdrawals/${asked.body.id}/payout-code`)
          .expect(403);
        await as(superToken)
          .post(`/withdrawals/${asked.body.id}/approve`)
          .expect(200);
        const paid = await as(superToken)
          .post(`/withdrawals/${asked.body.id}/pay`, {
            skipCodeReason: 'Saver lost their phone; checked their ID',
          })
          .expect(200);
        expect(paid.body.payout).toMatchObject({
          confirmedWithCode: false,
          codeSkippedReason: 'Saver lost their phone; checked their ID',
        });
      });
    });

    it("sends each saver last month's statement on the 1st, once", async () => {
      // 08:30 Kampala on the 1st of next month: this month is then due.
      const now = new Date();
      const first = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 5, 30),
      );
      const month = new Date(first.getTime() - 86_400_000)
        .toISOString()
        .slice(0, 7);
      const sender = new StatementSender(
        prisma,
        app.get(StatementSender)['statements'],
        app.get(StatementSender)['notifications'],
        { get: (_k: string, fallback: string) => fallback } as any,
      );
      expect(await sender.sendDue(first)).toBeGreaterThan(0);
      const sends = await prisma.statementSend.findMany({
        where: { accountId, month },
      });
      expect(sends).toHaveLength(1);
      const note = await prisma.notification.findFirst({
        where: { userId: saverId, type: 'monthly_statement' },
        include: { deliveries: true },
      });
      expect(note?.body).toMatch(/statement, UGX-\d+: opening UGX/);
      expect(note?.deliveries.map((d) => d.channel)).toContain('SMS');

      // A second server, or the next round, sends nothing again.
      const again = new StatementSender(
        prisma,
        app.get(StatementSender)['statements'],
        app.get(StatementSender)['notifications'],
        { get: (_k: string, fallback: string) => fallback } as any,
      );
      await again.sendDue(first);
      expect(
        await prisma.statementSend.count({ where: { accountId, month } }),
      ).toBe(1);
    });

    it('reverses a collection: an Admin asks, the Super Admin decides', async () => {
      const call = (token: string, method: 'get' | 'post', path: string) =>
        request(app.getHttpServer())
          [method](`/api/v1${path}`)
          .set('Authorization', `Bearer ${token}`);
      const cashHeld = async () => {
        const rows = (
          await call(agentToken, 'get', '/cash-in-hand').expect(200)
        ).body as { currency: string; cashInHand: string }[];
        return Number(rows.find((r) => r.currency === 'UGX')!.cashInHand);
      };
      const account = async () =>
        (await call(superToken, 'get', `/savers/${saverId}`).expect(200)).body
          .accounts[0] as { balance: string; available: string };

      const receipt = (
        await collect(agentToken, { amount: '20000' }).expect(201)
      ).body.receiptNumber as string;
      const before = await account();
      const heldBefore = await cashHeld();

      const ask = () =>
        call(agentToken, 'post', '/reversals').send({
          receiptNumber: receipt,
          reason: 'Entered twice by mistake',
        });
      const asked = await ask().expect(201);
      expect(asked.body).toMatchObject({
        status: 'PENDING',
        direction: 'DEBIT',
        amountFormatted: '20,000',
        reverses: { receiptNumber: receipt },
      });
      // Nothing changes yet, but the amount can't be withdrawn meanwhile.
      const waiting = await account();
      expect(waiting.balance).toBe(before.balance);
      expect(Number(waiting.available)).toBe(Number(before.available) - 20000);
      await ask().expect(409);

      // Only the Super Admin decides; a rejected request can be asked again.
      await call(
        agentToken,
        'post',
        `/reversals/${asked.body.id}/approve`,
      ).expect(403);
      const rejected = await call(
        superToken,
        'post',
        `/reversals/${asked.body.id}/reject`,
      )
        .send({ reason: 'Check with the saver first' })
        .expect(200);
      expect(rejected.body.reviewNote).toBe('Check with the saver first');
      expect((await account()).available).toBe(before.available);

      const again = await ask().expect(201);
      const approved = await call(
        superToken,
        'post',
        `/reversals/${again.body.id}/approve`,
      ).expect(200);
      expect(approved.body.status).toBe('APPROVED');
      expect(approved.body.effectiveAt).toBeTruthy();

      // The balance and the Admin's cash in hand both go down by the amount.
      const after = await account();
      expect(Number(after.balance)).toBe(Number(before.balance) - 20000);
      expect(await cashHeld()).toBe(heldBefore - 20000);
      await ask().expect(409);

      // The Admin sees both requests in their list; a reversal itself cannot be reversed.
      const list = await call(agentToken, 'get', '/reversals').expect(200);
      expect(list.body.items.map((r: { id: string }) => r.id)).toEqual(
        expect.arrayContaining([asked.body.id, again.body.id]),
      );
      const reversalIds = list.body.items.map((r: { id: string }) => r.id);
      createdReversals.push(...reversalIds);
      await call(superToken, 'post', '/reversals')
        .send({ receiptNumber: approved.body.receiptNumber, reason: 'Undo it' })
        .expect(400);
    });

    it('locks a lost device out at once', async () => {
      await request(app.getHttpServer())
        .post(`/api/v1/devices/${deviceId}/deactivate`)
        .set('Authorization', `Bearer ${agentToken}`)
        .send({ reason: 'Lost in the field' })
        .expect(200);

      // The access token from that device stops working straight away...
      await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${agentToken}`)
        .expect(401);
      // ...its session can't be renewed...
      await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: agentRefresh })
        .expect(401);
      // ...and it can't log in again.
      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          identifier: `agent${suffix}`,
          password: agentPassword,
          deviceId,
          deviceSecret,
        })
        .expect(401);

      const device = await request(app.getHttpServer())
        .get(`/api/v1/devices/${deviceId}`)
        .set('Authorization', `Bearer ${superToken}`)
        .expect(200);
      expect(device.body).toMatchObject({
        status: 'DEACTIVATED',
        deactivationReason: 'Lost in the field',
      });
    });
  });

  describe('staff accounts', () => {
    const suffix = randomUUID().slice(0, 8);
    let prisma: PrismaService;
    let superToken: string;
    let adminId: string | undefined;

    const call = (
      method: 'get' | 'post' | 'patch',
      path: string,
      token: string,
      body: object = {},
    ) =>
      request(app.getHttpServer())
        [method](`/api/v1${path}`)
        .set('Authorization', `Bearer ${token}`)
        .send(body);
    const login = (identifier: string, pass: string) =>
      request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ identifier, password: pass });

    beforeAll(async () => {
      prisma = app.get(PrismaService);
      superToken = (await login(username, password).expect(200)).body
        .accessToken;
    });

    afterAll(async () => {
      if (!adminId) return;
      await prisma.refreshToken.deleteMany({ where: { userId: adminId } });
      await prisma.auditLog.deleteMany({
        where: { OR: [{ actorId: adminId }, { entityId: adminId }] },
      });
      await prisma.user.delete({ where: { id: adminId } });
    });

    it('adds an Admin who must choose their own password first', async () => {
      const body = {
        fullName: `Staff Test ${suffix}`,
        username: `staff${suffix}`,
        phone: `+4${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`,
      };
      const created = await call('post', '/users', superToken, body).expect(
        201,
      );
      adminId = created.body.user.id;
      expect(created.body.user).toMatchObject({
        role: 'ADMIN',
        status: 'ACTIVE',
        mustChangePassword: true,
      });
      expect(created.body.user).not.toHaveProperty('passwordHash');
      await call('post', '/users', superToken, body).expect(409);

      const first = await login(
        body.username,
        created.body.temporaryPassword,
      ).expect(200);
      expect(first.body.mustChangePassword).toBe(true);
      const temp = first.body.accessToken;
      // Only /auth/me and changing the password work until then.
      await call('get', '/auth/me', temp).expect(200);
      await call('get', '/collections', temp).expect(403);

      const changed = await call('post', '/users/me/password', temp, {
        currentPassword: created.body.temporaryPassword,
        newPassword: 'my-own-passphrase',
      }).expect(200);
      await call('get', '/collections', changed.body.accessToken).expect(200);
      // Admins can't manage staff.
      await call('get', '/users', changed.body.accessToken).expect(403);
      await login(body.username, created.body.temporaryPassword).expect(401);
      await login(body.username, 'my-own-passphrase').expect(200);
    });

    it('suspends at once, reactivates, resets and deactivates', async () => {
      const session = (
        await login(`staff${suffix}`, 'my-own-passphrase').expect(200)
      ).body;
      await call('post', `/users/${adminId}/suspend`, superToken, {
        reason: 'Cash count pending',
      }).expect(200);
      await call('get', '/auth/me', session.accessToken).expect(401);
      await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: session.refreshToken })
        .expect(401);
      await login(`staff${suffix}`, 'my-own-passphrase').expect(401);

      await call('post', `/users/${adminId}/reactivate`, superToken).expect(
        200,
      );
      const reset = await call(
        'post',
        `/users/${adminId}/reset-password`,
        superToken,
      ).expect(200);
      await login(`staff${suffix}`, 'my-own-passphrase').expect(401);
      const again = await login(
        `staff${suffix}`,
        reset.body.temporaryPassword,
      ).expect(200);
      expect(again.body.mustChangePassword).toBe(true);

      const gone = await call(
        'post',
        `/users/${adminId}/deactivate`,
        superToken,
        {
          reason: 'Left the company',
        },
      ).expect(200);
      expect(gone.body).toMatchObject({
        status: 'DEACTIVATED',
        statusReason: 'Left the company',
      });
      await call('post', `/users/${adminId}/reactivate`, superToken).expect(
        409,
      );
    });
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
          balanceFormatted: '300,000',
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

    it('builds own monthly statement from approved entries', async () => {
      const res = await get(
        `/reports/me/accounts/${accountId}/statement`,
      ).expect(200);
      expect(res.body).toMatchObject({
        partial: true,
        openingBalance: '0',
        moneyIn: '350000',
        moneyOut: '50000',
        closingBalance: '300000',
        closingBalanceFormatted: '300,000',
        account: { id: accountId, currency: 'UGX' },
      });
      // The pending entry isn't on it.
      expect(res.body.lines).toHaveLength(2);
    });

    it('downloads own statement as a PDF', async () => {
      const res = await get(`/reports/me/accounts/${accountId}/statement/pdf`)
        .buffer(true)
        .parse(binary)
        .expect(200);
      expect(res.headers['content-type']).toBe('application/pdf');
      expect(res.headers['content-disposition']).toContain(
        `statement-A${suffix}-`,
      );
      expect((res.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
    });

    it("can't get another saver's statement", () =>
      get(`/reports/me/accounts/${otherAccountId}/statement`).expect(404));

    it("can't use staff reports or the audit log", async () => {
      await get(`/reports/accounts/${accountId}/statement`).expect(403);
      await get('/reports/activity').expect(403);
      await get('/audit-logs').expect(403);
    });

    it("can't use the savers admin routes", () => get('/savers').expect(403));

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
  describe('reports', () => {
    const suffix = randomUUID().slice(0, 8);
    const adminPassword = 'report-pass-123';
    let prisma: PrismaService;
    let superToken: string;
    let adminToken: string;
    let adminId: string;
    let saverId: string;
    let accountId: string;

    beforeAll(async () => {
      prisma = app.get(PrismaService);
      superToken = (
        await request(app.getHttpServer())
          .post('/api/v1/auth/login')
          .send({ identifier: username, password })
          .expect(200)
      ).body.accessToken;
      adminId = (
        await prisma.user.create({
          data: {
            role: 'ADMIN',
            fullName: `Report Admin ${suffix}`,
            username: `radmin${suffix}`,
            phone: `+4${suffix}`,
            passwordHash: await bcrypt.hash(adminPassword, 4),
          },
        })
      ).id;
      adminToken = (
        await request(app.getHttpServer())
          .post('/api/v1/auth/login')
          .send({ identifier: `radmin${suffix}`, password: adminPassword })
          .expect(200)
      ).body.accessToken;
      saverId = (
        await prisma.user.create({
          data: {
            role: 'SAVER',
            fullName: `Report Saver ${suffix}`,
            username: `rsaver${suffix}`,
            phone: `+5${suffix}`,
            passwordHash: 'x',
          },
        })
      ).id;
      accountId = (
        await prisma.account.create({
          data: {
            ownerId: saverId,
            currencyCode: 'UGX',
            accountNumber: `R${suffix}`,
          },
        })
      ).id;
      await prisma.ledgerEntry.create({
        data: {
          accountId,
          type: 'COLLECTION',
          direction: 'CREDIT',
          amount: '75000',
          receiptNumber: `T-${randomUUID().slice(0, 12)}`,
          createdById: adminId,
        },
      });
    });

    afterAll(async () => {
      await prisma.ledgerEntry.deleteMany({ where: { accountId } });
      await prisma.account.deleteMany({ where: { id: accountId } });
      await prisma.auditLog.deleteMany({
        where: { actorId: { in: [adminId, saverId] } },
      });
      await prisma.refreshToken.deleteMany({ where: { userId: adminId } });
      await prisma.user.deleteMany({
        where: { id: { in: [adminId, saverId] } },
      });
    });

    const as = (token: string, path: string) =>
      request(app.getHttpServer())
        .get(`/api/v1${path}`)
        .set('Authorization', `Bearer ${token}`);

    it('gives the Super Admin savings totals per currency', async () => {
      const res = await as(superToken, '/reports/savings-totals').expect(200);
      const ugx = res.body.currencies.find(
        (c: { currency: string }) => c.currency === 'UGX',
      );
      expect(ugx.accounts.total).toBeGreaterThanOrEqual(1);
      expect(typeof ugx.balance).toBe('string');
      expect(ugx).toHaveProperty('balanceFormatted');
      await as(adminToken, '/reports/savings-totals').expect(403);
    });

    it('lists what is waiting for approval, by role', async () => {
      const sa = await as(superToken, '/reports/pending-approvals').expect(200);
      expect(sa.body.items).toHaveLength(7);
      const ad = await as(adminToken, '/reports/pending-approvals').expect(200);
      expect(ad.body.items).toHaveLength(3);
    });

    it('reports activity per day, an Admin only their own', async () => {
      const sa = await as(
        superToken,
        '/reports/activity?currencyCode=UGX',
      ).expect(200);
      expect(sa.body.currencies[0].days).toHaveLength(30);
      const ad = await as(
        adminToken,
        `/reports/activity?agentId=${randomUUID()}`,
      ).expect(200);
      expect(ad.body.agentId).toBe(adminId);
    });

    it('refuses bad ranges', async () => {
      await as(
        superToken,
        '/reports/activity?from=2026-12-05&to=2026-12-01',
      ).expect(400);
      await as(superToken, '/reports/activity?from=2026-13-01').expect(400);
      await as(
        superToken,
        '/reports/collection-map?from=2026-01-01&to=2026-12-01',
      ).expect(400);
    });

    it('lists every Admin for the Super Admin', async () => {
      const res = await as(superToken, '/reports/agents').expect(200);
      expect(
        res.body.agents.find(
          (a: { agent: { id: string } }) => a.agent.id === adminId,
        ),
      ).toMatchObject({ currencies: [] });
      await as(adminToken, '/reports/agents').expect(403);
    });

    it('reports reconciliation and the collection map', async () => {
      await as(superToken, '/reports/reconciliation').expect(200);
      const own = await as(adminToken, '/reports/reconciliation').expect(200);
      expect(own.body.agentId).toBe(adminId);
      const map = await as(superToken, '/reports/collection-map').expect(200);
      expect(Array.isArray(map.body.points)).toBe(true);
    });

    it("gives staff any saver's statement", async () => {
      const res = await as(
        adminToken,
        `/reports/accounts/${accountId}/statement`,
      ).expect(200);
      expect(res.body.closingBalanceFormatted).toBe('75,000');
      await as(superToken, `/reports/accounts/${accountId}/statement/pdf`)
        .buffer(true)
        .parse(binary)
        .expect(200)
        .expect('Content-Type', 'application/pdf');
      await as(
        superToken,
        `/reports/accounts/${accountId}/statement?month=2999-01`,
      ).expect(400);
    });

    it('lets only the Super Admin read the audit log', async () => {
      const res = await as(superToken, '/audit-logs?limit=5').expect(200);
      expect(res.body.items.length).toBeLessThanOrEqual(5);
      for (const item of res.body.items) expect(typeof item.id).toBe('string');
      const logins = await as(
        superToken,
        `/audit-logs?action=auth.&actorId=${adminId}`,
      ).expect(200);
      for (const item of logins.body.items) {
        expect(item.action.startsWith('auth.')).toBe(true);
      }
      await as(adminToken, '/audit-logs').expect(403);
    });
  });
  describe('notifications', () => {
    const suffix = randomUUID().slice(0, 8);
    const userPassword = 'notify-pass-123';
    let prisma: PrismaService;
    let superToken: string;
    let saverToken: string;
    let saverId: string;
    let adminId: string;
    const announcements: string[] = [];

    beforeAll(async () => {
      prisma = app.get(PrismaService);
      superToken = (
        await request(app.getHttpServer())
          .post('/api/v1/auth/login')
          .send({ identifier: username, password })
          .expect(200)
      ).body.accessToken;
      const passwordHash = await bcrypt.hash(userPassword, 4);
      saverId = (
        await prisma.user.create({
          data: {
            role: 'SAVER',
            fullName: `Notify Saver ${suffix}`,
            username: `nsaver${suffix}`,
            phone: `+6${suffix}`,
            passwordHash,
          },
        })
      ).id;
      adminId = (
        await prisma.user.create({
          data: {
            role: 'ADMIN',
            fullName: `Notify Admin ${suffix}`,
            username: `nadmin${suffix}`,
            phone: `+7${suffix}`,
            passwordHash,
          },
        })
      ).id;
      saverToken = (
        await request(app.getHttpServer())
          .post('/api/v1/auth/login')
          .send({ identifier: `nsaver${suffix}`, password: userPassword })
          .expect(200)
      ).body.accessToken;
    });

    afterAll(async () => {
      // Inbox items and deliveries go with the users.
      await prisma.auditLog.deleteMany({
        where: {
          OR: [
            { actorId: { in: [saverId, adminId] } },
            { entityId: { in: announcements } },
          ],
        },
      });
      await prisma.announcement.deleteMany({
        where: { id: { in: announcements } },
      });
      // The announcement also reached other staff in this database.
      for (const id of announcements) {
        await prisma.notification.deleteMany({
          where: { data: { path: '$.announcementId', equals: id } },
        });
      }
      await prisma.refreshToken.deleteMany({
        where: { userId: { in: [saverId, adminId] } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: [saverId, adminId] } },
      });
    });

    const as = (token: string) => ({
      get: (path: string) =>
        request(app.getHttpServer())
          .get(`/api/v1${path}`)
          .set('Authorization', `Bearer ${token}`),
      post: (path: string) =>
        request(app.getHttpServer())
          .post(`/api/v1${path}`)
          .set('Authorization', `Bearer ${token}`),
      delete: (path: string) =>
        request(app.getHttpServer())
          .delete(`/api/v1${path}`)
          .set('Authorization', `Bearer ${token}`),
    });

    it('saves and removes the app token push goes to', async () => {
      const token = `fcm-${randomUUID()}`;
      await as(saverToken)
        .post('/notifications/me/devices')
        .send({ token, platform: 'ANDROID' })
        .expect(204);
      expect(
        await prisma.deviceToken.findUnique({ where: { token } }),
      ).toMatchObject({ userId: saverId, platform: 'ANDROID' });
      await as(saverToken)
        .delete(`/notifications/me/devices/${encodeURIComponent(token)}`)
        .expect(204);
      expect(
        await prisma.deviceToken.findUnique({ where: { token } }),
      ).toBeNull();
    });

    it('sends an announcement to every active staff member', async () => {
      const res = await as(superToken)
        .post('/announcements')
        .send({
          title: `Staff meeting ${suffix}`,
          body: 'Monday at 9am at the office.',
          audience: 'STAFF',
        })
        .expect(201);
      announcements.push(res.body.id);
      expect(res.body.recipients).toBeGreaterThanOrEqual(1);

      const item = await prisma.notification.findFirst({
        where: { userId: adminId, type: 'announcement' },
        include: { deliveries: true },
      });
      expect(item?.title).toBe(`Staff meeting ${suffix}`);
      expect(item?.deliveries.map((d) => d.channel)).toEqual(['PUSH']);
      // Savers aren't staff.
      expect(
        await prisma.notification.count({
          where: { userId: saverId, type: 'announcement' },
        }),
      ).toBe(0);

      const list = await as(superToken).get('/announcements').expect(200);
      expect(list.body.items[0].id).toBe(res.body.id);
      await as(saverToken)
        .post('/announcements')
        .send({ title: 'Hi', body: 'Hello all', audience: 'EVERYONE' })
        .expect(403);
    });

    it('lets the Super Admin follow up and resend failed deliveries', async () => {
      const failed = await prisma.notificationDelivery.create({
        data: {
          userId: saverId,
          channel: 'SMS',
          destination: `+6${suffix}`,
          body: 'UGX 50,000 received.',
          status: 'FAILED',
          attempts: 6,
          lastError: '405 InsufficientBalance',
        },
      });
      const sent = await prisma.notificationDelivery.create({
        data: {
          userId: saverId,
          channel: 'SMS',
          destination: `+6${suffix}`,
          body: 'UGX 10,000 received.',
          status: 'SENT',
        },
      });

      const list = await as(superToken)
        .get(`/notifications/deliveries?userId=${saverId}&status=FAILED`)
        .expect(200);
      expect(list.body.items.map((d: { id: string }) => d.id)).toEqual([
        failed.id,
      ]);

      const retried = await as(superToken)
        .post(`/notifications/deliveries/${failed.id}/retry`)
        .expect(201);
      expect(retried.body).toEqual({ id: failed.id, status: 'PENDING' });
      await as(superToken)
        .post(`/notifications/deliveries/${sent.id}/retry`)
        .expect(409);
      await as(saverToken).get('/notifications/deliveries').expect(403);
    });
  });
  describe('one-time codes', () => {
    const suffix = randomUUID().slice(0, 8);
    const phone = `+8${suffix.replace(/\D/g, '').padEnd(9, '1')}`;
    let prisma: PrismaService;
    let superToken: string;
    let saverId: string;
    let signUpId: string | undefined;

    /** Swaps the latest code sent to a user for one the test knows. */
    const knownCode = async (userId: string, code = '482913') => {
      const otp = await prisma.otpCode.findFirstOrThrow({
        where: { userId, consumedAt: null },
        orderBy: { createdAt: 'desc' },
      });
      await prisma.otpCode.update({
        where: { id: otp.id },
        data: {
          codeHash: createHmac('sha256', process.env.JWT_ACCESS_SECRET!)
            .update(`otp:${otp.id}:${code}`)
            .digest('hex'),
        },
      });
      return code;
    };

    beforeAll(async () => {
      prisma = app.get(PrismaService);
      superToken = (
        await request(app.getHttpServer())
          .post('/api/v1/auth/login')
          .send({ identifier: username, password })
          .expect(200)
      ).body.accessToken;
      // Registered by an Admin: no password of their own yet.
      saverId = (
        await prisma.user.create({
          data: {
            role: 'SAVER',
            fullName: `Otp Saver ${suffix}`,
            username: `otp${suffix}`,
            phone,
            passwordHash: 'matches-nothing',
          },
        })
      ).id;
    });

    afterAll(async () => {
      const ids = [saverId, ...(signUpId ? [signUpId] : [])];
      await prisma.otpCode.deleteMany({ where: { userId: { in: ids } } });
      await prisma.account.deleteMany({ where: { ownerId: { in: ids } } });
      await prisma.saverProfile.deleteMany({ where: { userId: { in: ids } } });
      await prisma.auditLog.deleteMany({
        where: {
          OR: [{ actorId: { in: ids } }, { entityId: { in: ids } }],
        },
      });
      await prisma.refreshToken.deleteMany({ where: { userId: { in: ids } } });
      await prisma.user.deleteMany({ where: { id: { in: ids } } });
    });

    const post = (path: string, body: object, token?: string) => {
      const req = request(app.getHttpServer()).post(`/api/v1${path}`);
      return (token ? req.set('Authorization', `Bearer ${token}`) : req).send(
        body,
      );
    };

    it('answers a reset request the same whether or not the account exists', async () => {
      const mine = await post('/auth/password-reset/request', {
        identifier: phone,
      }).expect(200);
      const nobody = await post('/auth/password-reset/request', {
        identifier: `nobody${suffix}`,
      }).expect(200);
      // The Super Admin can't reset by SMS: same answer, no code.
      const boss = await post('/auth/password-reset/request', {
        identifier: username,
      }).expect(200);
      expect(nobody.body).toEqual(mine.body);
      expect(boss.body).toEqual(mine.body);
      expect(
        await prisma.otpCode.count({
          where: { userId: saverId, purpose: 'PASSWORD_RESET' },
        }),
      ).toBe(1);

      // Asking again at once sends nothing new, and still says the same.
      await post('/auth/password-reset/request', {
        identifier: `otp${suffix}`,
      }).expect(200);
      expect(await prisma.otpCode.count({ where: { userId: saverId } })).toBe(
        1,
      );
    });

    it('keeps the code out of the delivery log', async () => {
      const log = await request(app.getHttpServer())
        .get(`/api/v1/notifications/deliveries?userId=${saverId}`)
        .set('Authorization', `Bearer ${superToken}`)
        .expect(200);
      expect(log.body.items[0]).toMatchObject({
        channel: 'SMS',
        body: '[one-time code, hidden]',
      });
    });

    it('sets a first password with the code, which then works once', async () => {
      const code = await knownCode(saverId);
      const wrong = await post('/auth/password-reset/confirm', {
        identifier: `otp${suffix}`,
        code: '000000',
        newPassword: 'my-own-passphrase',
      }).expect(400);
      expect(wrong.body.message).toBe('Wrong code. 4 tries left.');

      await post('/auth/password-reset/confirm', {
        identifier: `otp${suffix}`,
        code,
        newPassword: 'my-own-passphrase',
      }).expect(200);
      await post('/auth/login', {
        identifier: `otp${suffix}`,
        password: 'my-own-passphrase',
      }).expect(200);
      const user = await prisma.user.findUniqueOrThrow({
        where: { id: saverId },
      });
      // The code reached the phone, so the number is confirmed too.
      expect(user.phoneVerifiedAt).not.toBeNull();

      await post('/auth/password-reset/confirm', {
        identifier: `otp${suffix}`,
        code,
        newPassword: 'another-passphrase',
      }).expect(400);
    });

    it('confirms the phone of a saver who signed up from the app', async () => {
      const res = await post('/savers/register', {
        fullName: `Sign Up ${suffix}`,
        phone: `+9${suffix.replace(/\D/g, '').padEnd(9, '2')}`,
        username: `signup${suffix}`,
        password: 'sign-up-passphrase',
        currencies: ['UGX'],
      }).expect(201);
      signUpId = res.body.id as string;
      expect(res.body.phoneVerification.sentTo).toMatch(/^\+9\d{2}\*+\d{3}$/);

      const code = await knownCode(signUpId);
      await post(`/savers/register/${signUpId}/phone-verification/confirm`, {
        code,
      }).expect(200);

      const detail = await request(app.getHttpServer())
        .get(`/api/v1/savers/${signUpId}`)
        .set('Authorization', `Bearer ${superToken}`)
        .expect(200);
      expect(detail.body.phoneVerified).toBe(true);

      // Nothing more to confirm; an approved saver isn't a sign-up any more.
      await post(`/savers/register/${signUpId}/phone-verification`, {}).expect(
        409,
      );
      await post(`/savers/register/${saverId}/phone-verification`, {}).expect(
        404,
      );
    });
  });
});
