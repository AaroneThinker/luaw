import {
  BadRequestException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { generateKeyPairSync, sign } from 'node:crypto';
import type { AuthUser } from '../../common/types/auth-user.js';
import { sha256 } from '../devices/devices.service.js';
import { weakPinReason } from './pin-rules.js';
import { PIN_MAX_TRIES, PinLoginService } from './pin-login.service.js';

// Real bcrypt with the fewest rounds, so the tests stay quick.
const PASSWORD_HASH = bcrypt.hashSync('right-password', 4);
const PIN_HASH = bcrypt.hashSync('482915', 4);

const DEVICE = 'd0a1b2c3-0000-4000-8000-000000000001';
const SECRET = 's'.repeat(43);
const admin: AuthUser = {
  id: 'agent-1',
  role: 'ADMIN',
  username: 'agent',
  deviceId: DEVICE,
};

const p256 = () => generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const spki = (key: ReturnType<typeof p256>['publicKey']) =>
  key.export({ format: 'der', type: 'spki' }).toString('base64');

describe('weakPinReason', () => {
  it.each([
    ['000000', 'one digit repeated'],
    ['123456', 'straight run'],
    ['987654', 'straight run'],
    ['121212', 'short pattern'],
    ['258258', 'short pattern'],
    ['012345', 'straight run'],
  ])('refuses %s', (pin, reason) => {
    expect(weakPinReason(pin)).toContain(reason);
  });

  it('refuses the end of your phone number', () => {
    expect(weakPinReason('700123', '+256 700 700123')).toContain('phone');
  });

  it('accepts an ordinary PIN', () => {
    expect(weakPinReason('482915', '+256700123456')).toBeNull();
    expect(weakPinReason('135790')).toBeNull();
  });
});

describe('PinLoginService', () => {
  let prisma: any;
  let auth: any;
  let devices: any;
  let audit: any;
  let service: PinLoginService;
  let user: Record<string, any>;

  beforeEach(() => {
    user = {
      id: 'agent-1',
      role: 'ADMIN',
      status: 'ACTIVE',
      phone: '+256700123456',
      passwordHash: PASSWORD_HASH,
      pinHash: PIN_HASH,
      pinSetAt: new Date('2026-12-01'),
      pinFailedAttempts: 0,
      lockedUntil: null,
      mustChangePassword: false,
    };
    prisma = {
      $transaction: vi.fn((fn: any) => fn(prisma)),
      user: {
        findUniqueOrThrow: vi.fn(async () => ({ ...user })),
        update: vi.fn(async ({ data }: any) => Object.assign(user, data)),
        // Mirrors the conditional increment in the database.
        updateMany: vi.fn(async ({ where }: any) => {
          if (user.pinFailedAttempts >= where.pinFailedAttempts.lt) {
            return { count: 0 };
          }
          user.pinFailedAttempts += 1;
          return { count: 1 };
        }),
      },
      device: { update: vi.fn(), updateMany: vi.fn() },
    };
    auth = {
      deviceIdleMinutes: 15,
      startSession: vi.fn(async () => ({
        accessToken: 'a',
        refreshToken: 'r',
        tokenType: 'Bearer',
      })),
    };
    devices = {
      authenticate: vi.fn(async () => ({
        id: DEVICE,
        agentId: 'agent-1',
        biometricPublicKey: null,
      })),
    };
    audit = { record: vi.fn() };
    service = new PinLoginService(prisma, auth, devices, audit);
  });

  const actions = () => audit.record.mock.calls.map((c: any[]) => c[0].action);

  describe('setPin', () => {
    it('sets the first PIN after checking the password', async () => {
      user.pinSetAt = null;
      user.pinHash = null;
      user.pinFailedAttempts = 3;

      const { pinSetAt } = await service.setPin(
        { password: 'right-password', pin: '482915' },
        admin,
      );

      expect(pinSetAt).toBeInstanceOf(Date);
      expect(await bcrypt.compare('482915', user.pinHash)).toBe(true);
      expect(user.pinFailedAttempts).toBe(0);
      expect(actions()).toEqual(['auth.pin_set']);
    });

    it('audits a change of PIN as a change', async () => {
      await service.setPin(
        { password: 'right-password', pin: '739104' },
        admin,
      );
      expect(actions()).toEqual(['auth.pin_changed']);
    });

    it('refuses a wrong password and audits it', async () => {
      await expect(
        service.setPin({ password: 'guess', pin: '482915' }, admin),
      ).rejects.toThrow(new BadRequestException('The password is wrong'));
      expect(actions()).toEqual(['auth.pin_change_failed']);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('refuses a PIN that is easy to guess', async () => {
      await expect(
        service.setPin({ password: 'right-password', pin: '123456' }, admin),
      ).rejects.toThrow(/too easy to guess/);
    });

    it('is for staff only', async () => {
      user.role = 'SAVER';
      await expect(
        service.setPin({ password: 'right-password', pin: '482915' }, admin),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('pinLogin', () => {
    const login = (pin: string) =>
      service.pinLogin(
        { deviceId: DEVICE, deviceSecret: SECRET, pin },
        '1.2.3.4',
      );

    it("logs in as the device's Admin with the right PIN", async () => {
      user.pinFailedAttempts = 2;
      const result = await login('482915');

      expect(devices.authenticate).toHaveBeenCalledWith(DEVICE, SECRET);
      expect(auth.startSession).toHaveBeenCalledWith('agent-1', DEVICE);
      expect(result).toMatchObject({
        accessToken: 'a',
        mustChangePassword: false,
        mustSetPin: false,
        idleMinutes: 15,
      });
      expect(user.pinFailedAttempts).toBe(0);
      expect(user.lastLoginAt).toBeInstanceOf(Date);
      expect(actions()).toEqual(['auth.login_pin']);
    });

    it('counts wrong PINs and stops after the limit', async () => {
      for (let left = PIN_MAX_TRIES - 1; left > 0; left--) {
        await expect(login('111222')).rejects.toThrow(
          `Wrong PIN. ${left} ${left === 1 ? 'try' : 'tries'} left.`,
        );
      }
      await expect(login('111222')).rejects.toThrow(/Too many wrong PINs/);
      expect(actions().at(-1)).toBe('auth.pin_locked');

      // Even the right PIN is refused now; only the password works.
      await expect(login('482915')).rejects.toThrow(/Too many wrong PINs/);
      expect(auth.startSession).not.toHaveBeenCalled();
    });

    it('refuses an account with no PIN, a locked or an inactive one', async () => {
      user.pinHash = null;
      await expect(login('482915')).rejects.toThrow(/No PIN is set/);

      user.pinHash = PIN_HASH;
      user.lockedUntil = new Date(Date.now() + 60_000);
      await expect(login('482915')).rejects.toThrow(/locked/);

      user.lockedUntil = null;
      user.status = 'SUSPENDED';
      await expect(login('482915')).rejects.toThrow('Account is not active');
      expect(auth.startSession).not.toHaveBeenCalled();
    });

    it('refuses a device that is not linked', async () => {
      devices.authenticate.mockRejectedValue(new UnauthorizedException('no'));
      await expect(login('482915')).rejects.toThrow(UnauthorizedException);
      expect(prisma.user.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('fingerprint login', () => {
    it('turns it on with the PIN and an EC P-256 key', async () => {
      const { publicKey } = p256();
      const result = await service.addBiometricKey(
        { publicKey: spki(publicKey), pin: '482915' },
        admin,
      );
      expect(result.biometricLogin).toBe(true);
      expect(prisma.device.update.mock.calls[0][0]).toMatchObject({
        where: { id: DEVICE },
        data: { biometricPublicKey: spki(publicKey) },
      });
      expect(actions()).toEqual(['device.biometric_on']);
    });

    it('refuses another kind of key, a wrong PIN, or a session without a device', async () => {
      const rsa = generateKeyPairSync('rsa', { modulusLength: 1024 });
      await expect(
        service.addBiometricKey(
          { publicKey: spki(rsa.publicKey as any), pin: '482915' },
          admin,
        ),
      ).rejects.toThrow(/EC P-256/);
      await expect(
        service.addBiometricKey(
          { publicKey: 'bm90IGEga2V5', pin: '482915' },
          admin,
        ),
      ).rejects.toThrow(/EC P-256/);

      const key = spki(p256().publicKey);
      await expect(
        service.addBiometricKey({ publicKey: key, pin: '111222' }, admin),
      ).rejects.toThrow(new BadRequestException('Wrong PIN. 4 tries left.'));

      await expect(
        service.addBiometricKey(
          { publicKey: key, pin: '482915' },
          { ...admin, deviceId: undefined },
        ),
      ).rejects.toThrow(/linked device itself/);
      expect(prisma.device.update).not.toHaveBeenCalled();
    });

    it('logs in with a signed one-time challenge', async () => {
      const { publicKey, privateKey } = p256();
      devices.authenticate.mockResolvedValue({
        id: DEVICE,
        agentId: 'agent-1',
        biometricPublicKey: spki(publicKey),
      });

      const { challenge } = await service.biometricChallenge({
        deviceId: DEVICE,
        deviceSecret: SECRET,
      });
      expect(challenge).toHaveLength(43);
      expect(prisma.device.update.mock.calls[0][0].data.challengeHash).toBe(
        sha256(challenge),
      );

      prisma.device.updateMany.mockResolvedValue({ count: 1 });
      const signature = sign(
        'sha256',
        Buffer.from(challenge),
        privateKey,
      ).toString('base64');
      const result = await service.biometricLogin({
        deviceId: DEVICE,
        deviceSecret: SECRET,
        challenge,
        signature,
      });

      expect(prisma.device.updateMany.mock.calls[0][0].where).toMatchObject({
        id: DEVICE,
        challengeHash: sha256(challenge),
        challengeExpiresAt: { gt: expect.any(Date) },
      });
      expect(result.accessToken).toBe('a');
      expect(actions()).toEqual(['auth.login_biometric']);
    });

    it('refuses a signature from another key', async () => {
      devices.authenticate.mockResolvedValue({
        id: DEVICE,
        agentId: 'agent-1',
        biometricPublicKey: spki(p256().publicKey),
      });
      prisma.device.updateMany.mockResolvedValue({ count: 1 });
      const challenge = 'c'.repeat(43);
      const signature = sign(
        'sha256',
        Buffer.from(challenge),
        p256().privateKey,
      ).toString('base64');

      await expect(
        service.biometricLogin({
          deviceId: DEVICE,
          deviceSecret: SECRET,
          challenge,
          signature,
        }),
      ).rejects.toThrow(/Fingerprint check failed/);
      expect(actions()).toEqual(['auth.biometric_failed']);
      expect(auth.startSession).not.toHaveBeenCalled();
    });

    it('refuses a challenge that is used up or expired', async () => {
      devices.authenticate.mockResolvedValue({
        id: DEVICE,
        agentId: 'agent-1',
        biometricPublicKey: spki(p256().publicKey),
      });
      prisma.device.updateMany.mockResolvedValue({ count: 0 });
      await expect(
        service.biometricLogin({
          deviceId: DEVICE,
          deviceSecret: SECRET,
          challenge: 'c'.repeat(43),
          signature: 'AAAA',
        }),
      ).rejects.toThrow(/expired or was already used/);
    });

    it('gives no challenge when fingerprint login is off', async () => {
      await expect(
        service.biometricChallenge({ deviceId: DEVICE, deviceSecret: SECRET }),
      ).rejects.toThrow(/not turned on/);
    });

    it('turns it off', async () => {
      await service.removeBiometricKey(admin);
      expect(prisma.device.update.mock.calls[0][0].data).toMatchObject({
        biometricPublicKey: null,
        challengeHash: null,
      });
      expect(actions()).toEqual(['device.biometric_off']);
    });
  });
});
