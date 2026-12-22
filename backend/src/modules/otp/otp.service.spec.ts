import {
  BadRequestException,
  ConflictException,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { createHmac } from 'node:crypto';
import {
  maskPhone,
  OTP_MAX_PER_HOUR,
  OTP_MAX_TRIES,
  OtpService,
} from './otp.service.js';
import {
  PasswordResetService,
  RESET_REQUESTED,
} from './password-reset.service.js';
import { PhoneVerificationService } from './phone-verification.service.js';

const SECRET = 'test-secret-0123456789abcdef0123456789';
const config = { getOrThrow: () => SECRET } as any;
const hashOf = (id: string, code: string) =>
  createHmac('sha256', SECRET).update(`otp:${id}:${code}`).digest('hex');
const saver = { id: 'saver-1', phone: '+256700123456' };

const makePrisma = () =>
  ({
    $transaction: vi.fn(),
    otpCode: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
    },
    user: { findFirst: vi.fn(), update: vi.fn() },
  }) as any;

describe('OtpService', () => {
  const prisma = makePrisma();
  const notifications = { sendSms: vi.fn() } as any;
  const service = new OtpService(prisma, notifications, config);

  beforeEach(() => {
    vi.clearAllMocks();
    prisma.otpCode.findMany.mockResolvedValue([]);
    prisma.otpCode.updateMany.mockResolvedValue({ count: 1 });
  });

  describe('issue', () => {
    it('stores only a keyed hash and texts the code, hidden from the log', async () => {
      const r = await service.issue(saver, 'PASSWORD_RESET');

      const row = prisma.otpCode.create.mock.calls[0][0].data;
      const sms = notifications.sendSms.mock.calls[0][0];
      const code = /(\d{6})/.exec(sms.body)![1];
      expect(row).toMatchObject({
        userId: 'saver-1',
        purpose: 'PASSWORD_RESET',
        channel: 'SMS',
        destination: '+256700123456',
      });
      expect(row.codeHash).toBe(hashOf(row.id, code));
      expect(JSON.stringify(row)).not.toContain(code);
      expect(sms).toMatchObject({
        userId: 'saver-1',
        phone: '+256700123456',
        sensitive: true,
      });
      expect(sms.body).toContain('Never share it');
      expect(r.sentTo).toBe('+256******456');
      expect(r.expiresAt.getTime() - Date.now()).toBeGreaterThan(9 * 60_000);
    });

    it('stops earlier unused codes from working', async () => {
      await service.issue(saver, 'PHONE_VERIFICATION');
      expect(prisma.otpCode.updateMany.mock.calls[0][0]).toMatchObject({
        where: {
          userId: 'saver-1',
          purpose: 'PHONE_VERIFICATION',
          consumedAt: null,
        },
        data: { expiresAt: expect.any(Date) },
      });
    });

    it('makes people wait a minute between codes', async () => {
      prisma.otpCode.findMany.mockResolvedValue([
        { createdAt: new Date(Date.now() - 20_000) },
      ]);
      const err = await service
        .issue(saver, 'PASSWORD_RESET')
        .catch((e: HttpException) => e);
      expect(err).toBeInstanceOf(HttpException);
      expect((err as HttpException).getStatus()).toBe(429);
      expect(prisma.otpCode.create).not.toHaveBeenCalled();
    });

    it(`allows ${OTP_MAX_PER_HOUR} codes an hour`, async () => {
      prisma.otpCode.findMany.mockResolvedValue(
        Array.from({ length: OTP_MAX_PER_HOUR }, (_, i) => ({
          createdAt: new Date(Date.now() - (i + 2) * 60_000),
        })),
      );
      await expect(service.issue(saver, 'PASSWORD_RESET')).rejects.toThrow(
        /Try again in an hour/,
      );
    });

    it('ties a code to what it is for, with its own text', async () => {
      await service.issue(saver, 'WITHDRAWAL_PAYOUT', undefined, {
        subjectId: 'w-1',
        message: (code) => `Collect with ${code}`,
      });
      const created = prisma.otpCode.create.mock.calls[0][0].data;
      expect(created).toMatchObject({
        purpose: 'WITHDRAWAL_PAYOUT',
        subjectId: 'w-1',
      });
      const sms = notifications.sendSms.mock.calls[0][0];
      expect(sms.body).toMatch(/^Collect with \d{6}$/);
      expect(sms.sensitive).toBe(true);
      const code = sms.body.slice(-6);
      expect(created.codeHash).toBe(hashOf(created.id, code));
    });

    it('writes inside the transaction it is given', async () => {
      const tx = makePrisma();
      tx.otpCode.findMany.mockResolvedValue([]);
      await service.issue(saver, 'PHONE_VERIFICATION', tx);
      expect(tx.otpCode.create).toHaveBeenCalled();
      expect(notifications.sendSms.mock.calls[0][1]).toBe(tx);
      expect(prisma.otpCode.create).not.toHaveBeenCalled();
    });
  });

  describe('check', () => {
    const stored = (attempts = 0) => ({
      id: 'otp-1',
      codeHash: hashOf('otp-1', '482913'),
      attempts,
    });

    it('accepts the right code from the latest one sent to this phone', async () => {
      prisma.otpCode.findFirst.mockResolvedValue(stored());
      expect(await service.check(saver, 'PASSWORD_RESET', '482913')).toBe(
        'otp-1',
      );
      expect(prisma.otpCode.findFirst.mock.calls[0][0]).toMatchObject({
        where: {
          userId: 'saver-1',
          purpose: 'PASSWORD_RESET',
          destination: '+256700123456',
          consumedAt: null,
        },
        orderBy: { createdAt: 'desc' },
      });
    });

    it('only matches a code sent for the same thing', async () => {
      prisma.otpCode.findFirst.mockResolvedValue(stored());
      await service.check(saver, 'WITHDRAWAL_PAYOUT', '482913', 'w-1');
      expect(prisma.otpCode.findFirst.mock.calls[0][0].where).toMatchObject({
        purpose: 'WITHDRAWAL_PAYOUT',
        subjectId: 'w-1',
      });
    });

    it('takes a try before comparing, so side-by-side guesses still count', async () => {
      prisma.otpCode.findFirst.mockResolvedValue(stored(1));
      await expect(
        service.check(saver, 'PASSWORD_RESET', '000000'),
      ).rejects.toThrow('Wrong code. 3 tries left.');
      expect(prisma.otpCode.updateMany.mock.calls[0][0]).toEqual({
        where: {
          id: 'otp-1',
          consumedAt: null,
          attempts: { lt: OTP_MAX_TRIES },
        },
        data: { attempts: { increment: 1 } },
      });
    });

    it('refuses once the tries are used up, even with the right code', async () => {
      prisma.otpCode.findFirst.mockResolvedValue(stored(OTP_MAX_TRIES));
      prisma.otpCode.updateMany.mockResolvedValue({ count: 0 });
      await expect(
        service.check(saver, 'PASSWORD_RESET', '482913'),
      ).rejects.toThrow(/expired or was used up/);
    });

    it('says to ask for a new code after the last wrong try', async () => {
      prisma.otpCode.findFirst.mockResolvedValue(stored(OTP_MAX_TRIES - 1));
      await expect(
        service.check(saver, 'PASSWORD_RESET', '000000'),
      ).rejects.toThrow('Wrong code. Ask for a new one.');
    });

    it('refuses when there is no live code', async () => {
      prisma.otpCode.findFirst.mockResolvedValue(null);
      await expect(
        service.check(saver, 'PHONE_VERIFICATION', '482913'),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.otpCode.updateMany).not.toHaveBeenCalled();
    });
  });

  it('uses a code once', async () => {
    const tx = makePrisma();
    tx.otpCode.updateMany.mockResolvedValueOnce({ count: 1 });
    await service.consume('otp-1', tx);
    tx.otpCode.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(service.consume('otp-1', tx)).rejects.toThrow(/already used/);
  });

  it('masks phone numbers', () => {
    expect(maskPhone('+256700123456')).toBe('+256******456');
  });
});

describe('PhoneVerificationService', () => {
  const prisma = makePrisma();
  const otp = {
    issue: vi.fn(async () => ({ sentTo: 'x', expiresAt: new Date() })),
    check: vi.fn(async () => 'otp-1'),
    consume: vi.fn(),
  } as any;
  const audit = { record: vi.fn() } as any;
  const service = new PhoneVerificationService(prisma, otp, audit);

  beforeEach(() => {
    vi.clearAllMocks();
    prisma.$transaction.mockImplementation((fn: any) => fn(prisma));
    prisma.user.findFirst.mockResolvedValue({
      ...saver,
      phoneVerifiedAt: null,
    });
  });

  it('only finds pending sign-ups for the public routes', async () => {
    await service.send({ kind: 'sign-up', userId: 'saver-1' });
    expect(prisma.user.findFirst.mock.calls[0][0].where).toEqual({
      id: 'saver-1',
      role: 'SAVER',
      status: 'PENDING',
    });
    expect(otp.issue).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'saver-1', phone: saver.phone }),
      'PHONE_VERIFICATION',
    );
  });

  it('lets staff reach active and pending savers only', async () => {
    prisma.user.findFirst.mockResolvedValue(null);
    await expect(
      service.send({ kind: 'saver', userId: 'admin-1' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.user.findFirst.mock.calls[0][0].where).toEqual({
      id: 'admin-1',
      role: 'SAVER',
      status: { in: ['ACTIVE', 'PENDING'] },
    });
  });

  it('confirms the phone with the code and audits who did it', async () => {
    const r = await service.confirm(
      { kind: 'saver', userId: 'saver-1' },
      '482913',
      { actorId: 'admin-1', deviceId: 'dev-1' },
    );
    expect(r.phoneVerified).toBe(true);
    expect(otp.consume).toHaveBeenCalledWith('otp-1', prisma);
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'saver-1' },
      data: { phoneVerifiedAt: expect.any(Date) },
    });
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'admin-1',
        action: 'user.phone_verified',
        entityId: 'saver-1',
        deviceId: 'dev-1',
      }),
      prisma,
    );
  });

  it("doesn't confirm a phone twice", async () => {
    prisma.user.findFirst.mockResolvedValue({
      ...saver,
      phoneVerifiedAt: new Date(),
    });
    await expect(
      service.send({ kind: 'self', userId: 'saver-1' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(otp.issue).not.toHaveBeenCalled();
  });

  it('changes nothing when the code is wrong', async () => {
    otp.check.mockRejectedValueOnce(new BadRequestException('Wrong code'));
    await expect(
      service.confirm({ kind: 'self', userId: 'saver-1' }, '000000', {}),
    ).rejects.toThrow('Wrong code');
    expect(prisma.user.update).not.toHaveBeenCalled();
  });
});

describe('PasswordResetService', () => {
  const prisma = makePrisma();
  const otp = {
    issue: vi.fn(async () => ({ sentTo: 'x', expiresAt: new Date() })),
    check: vi.fn(async () => 'otp-1'),
    consume: vi.fn(),
  } as any;
  const auth = { endAllSessions: vi.fn() } as any;
  const audit = { record: vi.fn() } as any;
  const notifications = { notify: vi.fn() } as any;
  const service = new PasswordResetService(
    prisma,
    otp,
    auth,
    audit,
    notifications,
  );
  const account = { ...saver, phoneVerifiedAt: null };

  beforeEach(() => {
    vi.clearAllMocks();
    prisma.$transaction.mockImplementation((fn: any) => fn(prisma));
    prisma.user.findFirst.mockResolvedValue(account);
  });

  it.each([
    ['nakato.sarah', { username: 'nakato.sarah' }],
    ['Nakato@Example.com', { email: 'nakato@example.com' }],
    ['+256700123456', { phone: '+256700123456' }],
  ])(
    'finds the account by %s, active savers and Admins only',
    async (id, where) => {
      await service.request({ identifier: id });
      expect(prisma.user.findFirst.mock.calls[0][0].where).toEqual({
        ...where,
        status: 'ACTIVE',
        role: { in: ['SAVER', 'ADMIN'] },
      });
      expect(otp.issue).toHaveBeenCalledWith(account, 'PASSWORD_RESET');
    },
  );

  it('answers the same when no account matches', async () => {
    prisma.user.findFirst.mockResolvedValue(null);
    expect(await service.request({ identifier: 'nobody' })).toEqual({
      message: RESET_REQUESTED,
    });
    expect(otp.issue).not.toHaveBeenCalled();
  });

  it('answers the same when codes are held back for too many requests', async () => {
    otp.issue.mockRejectedValueOnce(new HttpException('slow down', 429));
    expect(await service.request({ identifier: 'nakato.sarah' })).toEqual({
      message: RESET_REQUESTED,
    });
  });

  it('sets the password, unlocks, ends sessions and confirms the phone', async () => {
    const r = await service.confirm({
      identifier: 'nakato.sarah',
      code: '482913',
      newPassword: 'a-brand-new-passphrase',
    });

    expect(r.message).toMatch(/log in/);
    expect(otp.check).toHaveBeenCalledWith(account, 'PASSWORD_RESET', '482913');
    expect(otp.consume).toHaveBeenCalledWith('otp-1', prisma);
    const data = prisma.user.update.mock.calls[0][0].data;
    expect(
      await bcrypt.compare('a-brand-new-passphrase', data.passwordHash),
    ).toBe(true);
    expect(data).toMatchObject({
      mustChangePassword: false,
      failedLoginAttempts: 0,
      lockedUntil: null,
      phoneVerifiedAt: expect.any(Date),
    });
    expect(auth.endAllSessions).toHaveBeenCalledWith('saver-1', prisma);
    expect(notifications.notify).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'password_changed' }),
      prisma,
    );
    expect(JSON.stringify(audit.record.mock.calls)).not.toContain(
      'a-brand-new-passphrase',
    );
  });

  it('gives no hint when the account does not exist', async () => {
    prisma.user.findFirst.mockResolvedValue(null);
    await expect(
      service.confirm({
        identifier: 'superadmin',
        code: '482913',
        newPassword: 'a-brand-new-passphrase',
      }),
    ).rejects.toThrow(/expired or was used up/);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });
});
