import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../../common/types/auth-user.js';
import { Prisma } from '../../generated/prisma/client.js';
import { WithdrawalsService } from './withdrawals.service.js';

const D = (v: string) => new Prisma.Decimal(v);
const saver: AuthUser = { id: 'saver-1', role: 'SAVER', username: 'jane' };
const admin: AuthUser = {
  id: 'admin-1',
  role: 'ADMIN',
  username: 'agent',
  deviceId: 'device-1',
};
const superAdmin: AuthUser = {
  id: 'super-1',
  role: 'SUPER_ADMIN',
  username: 'boss',
};
const uniqueViolation = () =>
  new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: 'test',
  });

const ugx = { code: 'UGX', decimalPlaces: 0 };
const account = (overrides: object = {}) => ({
  id: 'acc-1',
  ownerId: 'saver-1',
  accountNumber: 'UGX-000000001',
  currencyCode: 'UGX',
  status: 'ACTIVE',
  currency: ugx,
  ...overrides,
});
const withdrawal = (overrides: object = {}) => ({
  id: 'w-1',
  saverId: 'saver-1',
  accountId: 'acc-1',
  currencyCode: 'UGX',
  amount: D('100000'),
  saverNote: 'School fees',
  requestedById: null,
  status: 'PENDING',
  reviewedById: null,
  reviewedAt: null,
  rejectionReason: null,
  cancelledAt: null,
  payoutOtpId: null,
  payoutCodeSkipReason: null,
  paidOutById: null,
  paidOutAt: null,
  fromCashInHand: false,
  balanceAfter: null,
  deviceId: null,
  latitude: null,
  longitude: null,
  ledgerEntryId: null,
  createdAt: new Date(),
  account: account(),
  saver: {
    id: 'saver-1',
    fullName: 'Jane Saver',
    phone: '+256700000001',
    saverProfile: { customerNumber: 'C000000001' },
  },
  requestedBy: null,
  reviewedBy: null,
  paidOutBy: null,
  ledgerEntry: null,
  ...overrides,
});

describe('WithdrawalsService', () => {
  const prisma = {
    $transaction: vi.fn(),
    $queryRaw: vi.fn(),
    account: { findFirst: vi.fn(), findUnique: vi.fn() },
    user: { findUnique: vi.fn(), findUniqueOrThrow: vi.fn() },
    withdrawalRequest: {
      create: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      updateMany: vi.fn(),
      aggregate: vi.fn(),
    },
    ledgerEntry: { create: vi.fn() },
  } as any;
  prisma.$transaction.mockImplementation((fn: (tx: unknown) => unknown) =>
    fn(prisma),
  );
  const ledger = {
    balance: vi.fn(),
    heldForWithdrawals: vi.fn(),
    available: vi.fn(),
  } as any;
  const cash = { heldBy: vi.fn() } as any;
  const audit = { record: vi.fn() } as any;
  const devices = { assertUsable: vi.fn() } as any;
  const notifications = { notify: vi.fn() } as any;
  const otp = { issue: vi.fn(), check: vi.fn(), consume: vi.fn() } as any;
  const service = new WithdrawalsService(
    prisma,
    ledger,
    cash,
    audit,
    devices,
    notifications,
    otp,
    {
      get: (key: string, fallback: string) =>
        key === 'ORGANISATION_NAME' ? 'Kawempe Savers' : fallback,
    } as any,
  );

  beforeEach(() => {
    vi.clearAllMocks();
    prisma.account.findFirst.mockResolvedValue(account());
    prisma.account.findUnique.mockResolvedValue({
      owner: { id: 'saver-1', role: 'SAVER', status: 'ACTIVE' },
    });
    prisma.user.findUnique.mockResolvedValue({ fullName: 'Grace Admin' });
    prisma.user.findUniqueOrThrow.mockResolvedValue({
      id: 'saver-1',
      phone: '+256700000001',
    });
    otp.issue.mockResolvedValue({
      sentTo: '+256******001',
      expiresAt: new Date(),
    });
    otp.check.mockResolvedValue('otp-1');
    prisma.withdrawalRequest.create.mockResolvedValue({ id: 'w-1' });
    prisma.withdrawalRequest.findFirst.mockResolvedValue(withdrawal());
    prisma.withdrawalRequest.findUnique.mockResolvedValue(withdrawal());
    prisma.withdrawalRequest.updateMany.mockResolvedValue({ count: 1 });
    prisma.withdrawalRequest.aggregate.mockResolvedValue({
      _sum: { amount: null },
    });
    prisma.ledgerEntry.create.mockImplementation(({ data }: any) =>
      Promise.resolve({ id: 'entry-1', ...data }),
    );
    ledger.balance.mockResolvedValue(D('350000'));
    ledger.heldForWithdrawals.mockResolvedValue(new Map([['acc-1', D('0')]]));
    // Balance less what is held back, as LedgerService works it out.
    ledger.available.mockImplementation(async (ids: string[]) => {
      const balance = await ledger.balance(ids[0]);
      const held = await ledger.heldForWithdrawals(ids);
      return new Map([[ids[0], balance.minus(held.get(ids[0]) ?? D('0'))]]);
    });
    cash.heldBy.mockResolvedValue(D('500000'));
  });

  describe('request', () => {
    const dto = { accountId: 'acc-1', amount: '100000', note: 'School fees' };

    it('saves a request within what the saver can still ask for', async () => {
      const view = await service.request(dto, saver);
      expect(prisma.$queryRaw).toHaveBeenCalled();
      expect(prisma.account.findFirst.mock.calls[0][0].where).toEqual({
        id: 'acc-1',
        ownerId: 'saver-1',
      });
      expect(
        prisma.withdrawalRequest.create.mock.calls[0][0].data,
      ).toMatchObject({
        saverId: 'saver-1',
        accountId: 'acc-1',
        currencyCode: 'UGX',
        saverNote: 'School fees',
        requestedById: null,
      });
      expect(audit.record.mock.calls[0][0].action).toBe('withdrawal.request');
      expect(notifications.notify).not.toHaveBeenCalled();
      expect(view).toMatchObject({
        status: 'PENDING',
        amountFormatted: '100,000',
        payout: null,
      });
      expect(view.saver).toBeUndefined();
    });

    it('holds back requests not yet paid out', async () => {
      ledger.heldForWithdrawals.mockResolvedValue(
        new Map([['acc-1', D('300000')]]),
      );
      await expect(service.request(dto, saver)).rejects.toThrow(
        'You can withdraw at most UGX 50,000',
      );
      expect(prisma.withdrawalRequest.create).not.toHaveBeenCalled();
    });

    it('says so when nothing is left', async () => {
      ledger.balance.mockResolvedValue(D('0'));
      await expect(service.request(dto, saver)).rejects.toThrow(
        'There is nothing to withdraw',
      );
    });

    it("can't use someone else's account", async () => {
      prisma.account.findFirst.mockResolvedValue(null);
      await expect(service.request(dto, saver)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('refuses a frozen account and decimals UGX does not have', async () => {
      prisma.account.findFirst.mockResolvedValue(account({ status: 'FROZEN' }));
      await expect(service.request(dto, saver)).rejects.toThrow('frozen');
      prisma.account.findFirst.mockResolvedValue(account());
      await expect(
        service.request({ ...dto, amount: '10.50' }, saver),
      ).rejects.toThrow('whole numbers');
    });
  });

  describe('requestForSaver', () => {
    const dto = { accountId: 'acc-1', amount: '100000' };

    it('asks for the saver, records who asked and texts the saver', async () => {
      const view = await service.requestForSaver(dto, admin);
      expect(devices.assertUsable).toHaveBeenCalledWith(
        'device-1',
        'admin-1',
        prisma,
      );
      expect(prisma.account.findFirst.mock.calls[0][0].where).toEqual({
        id: 'acc-1',
        ownerId: 'saver-1',
      });
      expect(
        prisma.withdrawalRequest.create.mock.calls[0][0].data,
      ).toMatchObject({ saverId: 'saver-1', requestedById: 'admin-1' });
      expect(audit.record.mock.calls[0][0]).toMatchObject({
        actorId: 'admin-1',
        action: 'withdrawal.request_for_saver',
        deviceId: 'device-1',
        after: { saverId: 'saver-1' },
      });
      const note = notifications.notify.mock.calls[0][0];
      expect(note).toMatchObject({ userId: 'saver-1', sms: true });
      expect(note.body).toBe(
        'Grace Admin asked to withdraw UGX 100,000 from your savings for you. If you did not ask for this, contact Kawempe Savers at once.',
      );
      // Staff get the staff view.
      expect(view.saver).toBeDefined();
    });

    it("refuses an account that isn't a saver's", async () => {
      prisma.account.findUnique.mockResolvedValue({
        owner: { id: 'admin-2', role: 'ADMIN', status: 'ACTIVE' },
      });
      await expect(service.requestForSaver(dto, admin)).rejects.toThrow(
        NotFoundException,
      );
      prisma.account.findUnique.mockResolvedValue(null);
      await expect(service.requestForSaver(dto, admin)).rejects.toThrow(
        NotFoundException,
      );
      expect(prisma.withdrawalRequest.create).not.toHaveBeenCalled();
    });

    it("refuses a saver who isn't active", async () => {
      prisma.account.findUnique.mockResolvedValue({
        owner: { id: 'saver-1', role: 'SAVER', status: 'SUSPENDED' },
      });
      await expect(service.requestForSaver(dto, admin)).rejects.toThrow(
        'This saver is suspended',
      );
    });

    it('keeps to what the saver can still ask for', async () => {
      ledger.balance.mockResolvedValue(D('60000'));
      await expect(service.requestForSaver(dto, admin)).rejects.toThrow(
        'The saver can withdraw at most UGX 60,000',
      );
      expect(notifications.notify).not.toHaveBeenCalled();
    });
  });

  describe('when staff asked for the saver', () => {
    beforeEach(() => {
      prisma.withdrawalRequest.findUnique.mockResolvedValue(
        withdrawal({ requestedById: 'admin-1' }),
      );
    });

    it("the one who asked can't approve or pay it out", async () => {
      await expect(service.approve('w-1', admin)).rejects.toThrow(
        'You asked for this withdrawal for the saver, so someone else must approve it',
      );
      await expect(
        service.payOut('w-1', { code: '123456' }, admin),
      ).rejects.toThrow(ForbiddenException);
      await expect(service.sendPayoutCode('w-1', admin)).rejects.toThrow(
        ForbiddenException,
      );
      expect(otp.check).not.toHaveBeenCalled();
      expect(otp.issue).not.toHaveBeenCalled();
      expect(prisma.withdrawalRequest.updateMany).not.toHaveBeenCalled();
      expect(prisma.ledgerEntry.create).not.toHaveBeenCalled();
    });

    it('someone else can, and the one who asked can still reject it', async () => {
      await service.approve('w-1', superAdmin);
      expect(prisma.withdrawalRequest.updateMany).toHaveBeenCalledTimes(1);
      await service.reject('w-1', 'Asked by mistake', admin);
      expect(prisma.withdrawalRequest.updateMany).toHaveBeenCalledTimes(2);
    });
  });

  describe('cancel', () => {
    it('cancels an open request', async () => {
      await service.cancel('w-1', saver);
      expect(
        prisma.withdrawalRequest.updateMany.mock.calls[0][0],
      ).toMatchObject({
        where: { id: 'w-1', status: { in: ['PENDING', 'APPROVED'] } },
        data: { status: 'CANCELLED' },
      });
    });

    it("can't cancel one that was paid", async () => {
      prisma.withdrawalRequest.findFirst.mockResolvedValue(
        withdrawal({ status: 'PAID' }),
      );
      prisma.withdrawalRequest.updateMany.mockResolvedValue({ count: 0 });
      await expect(service.cancel('w-1', saver)).rejects.toThrow(
        ConflictException,
      );
    });
  });

  describe('approve and reject', () => {
    it('approves when the balance covers it and tells the saver', async () => {
      await service.approve('w-1', admin);
      expect(
        prisma.withdrawalRequest.updateMany.mock.calls[0][0],
      ).toMatchObject({
        where: { id: 'w-1', status: { in: ['PENDING'] } },
        data: { status: 'APPROVED', reviewedById: 'admin-1' },
      });
      expect(notifications.notify.mock.calls[0][0]).toMatchObject({
        userId: 'saver-1',
        type: 'withdrawal_approved',
      });
    });

    it('refuses when other approved requests take the balance', async () => {
      prisma.withdrawalRequest.aggregate.mockResolvedValue({
        _sum: { amount: D('300000') },
      });
      await expect(service.approve('w-1', admin)).rejects.toThrow(
        'The account has UGX 50,000 free for withdrawal',
      );
    });

    it('rejects with a reason the saver sees', async () => {
      await service.reject('w-1', 'Come with your ID', superAdmin);
      expect(notifications.notify.mock.calls[0][0].body).toBe(
        'Your withdrawal of UGX 100,000 was not approved. Reason: Come with your ID',
      );
    });

    it("can't approve twice", async () => {
      prisma.withdrawalRequest.findUnique.mockResolvedValue(
        withdrawal({ status: 'APPROVED' }),
      );
      prisma.withdrawalRequest.updateMany.mockResolvedValue({ count: 0 });
      await expect(service.approve('w-1', admin)).rejects.toThrow(
        "This withdrawal is approved; it can't be approved",
      );
    });
  });

  describe('sendPayoutCode', () => {
    it('texts the saver a code for this request', async () => {
      const sent = await service.sendPayoutCode('w-1', admin);
      expect(sent.sentTo).toBe('+256******001');
      const [user, purpose, , options] = otp.issue.mock.calls[0];
      expect(user).toEqual({ id: 'saver-1', phone: '+256700000001' });
      expect(purpose).toBe('WITHDRAWAL_PAYOUT');
      expect(options.subjectId).toBe('w-1');
      expect(options.message('482913')).toBe(
        'Your code to collect UGX 100,000 is 482913. Give it to staff at the office only when they hand you the cash. It works for 10 minutes.',
      );
      expect(audit.record.mock.calls[0][0]).toMatchObject({
        action: 'withdrawal.payout_code',
        deviceId: 'device-1',
      });
    });

    it("doesn't send one for a request that is closed", async () => {
      prisma.withdrawalRequest.findUnique.mockResolvedValue(
        withdrawal({ status: 'PAID' }),
      );
      await expect(service.sendPayoutCode('w-1', admin)).rejects.toThrow(
        "This withdrawal is paid; it can't be paid out",
      );
      expect(otp.issue).not.toHaveBeenCalled();
    });
  });

  describe('payOut', () => {
    const cashPayout = {
      code: '123456',
      latitude: 0.35,
      longitude: 32.58,
    };

    it("posts the debit, takes it from the Admin's cash and tells the saver", async () => {
      await service.payOut('w-1', cashPayout, admin);
      expect(otp.check).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'saver-1', phone: '+256700000001' }),
        'WITHDRAWAL_PAYOUT',
        '123456',
        'w-1',
      );
      expect(otp.consume).toHaveBeenCalledWith('otp-1', prisma);
      expect(devices.assertUsable).toHaveBeenCalledWith(
        'device-1',
        'admin-1',
        prisma,
      );
      expect(cash.heldBy).toHaveBeenCalledWith('admin-1', 'UGX', prisma);
      expect(prisma.ledgerEntry.create.mock.calls[0][0].data).toMatchObject({
        accountId: 'acc-1',
        type: 'WITHDRAWAL',
        direction: 'DEBIT',
        status: 'APPROVED',
        receiptNumber: expect.stringMatching(/^WD-\d{8}-/),
      });
      const update = prisma.withdrawalRequest.updateMany.mock.calls[0][0];
      expect(update.where.status).toEqual({ in: ['PENDING', 'APPROVED'] });
      expect(update.data).toMatchObject({
        status: 'PAID',
        reviewedById: 'admin-1',
        payoutOtpId: 'otp-1',
        payoutCodeSkipReason: null,
        paidOutById: 'admin-1',
        fromCashInHand: true,
        ledgerEntryId: 'entry-1',
        deviceId: 'device-1',
      });
      expect(update.data.balanceAfter.toString()).toBe('250000');
      expect(notifications.notify.mock.calls[0][0].body).toMatch(
        /^UGX 100,000 withdrawn\. New balance: UGX 250,000\. Receipt no\. WD-/,
      );
    });

    it('refuses more cash than the Admin holds', async () => {
      cash.heldBy.mockResolvedValue(D('40000'));
      await expect(service.payOut('w-1', cashPayout, admin)).rejects.toThrow(
        "You hold UGX 40,000; you can't pay out UGX 100,000",
      );
      expect(prisma.ledgerEntry.create).not.toHaveBeenCalled();
    });

    it('stops at a wrong code before anything is paid', async () => {
      otp.check.mockRejectedValue(
        new BadRequestException('Wrong code. 4 tries left.'),
      );
      await expect(service.payOut('w-1', cashPayout, admin)).rejects.toThrow(
        'Wrong code. 4 tries left.',
      );
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('needs the code, and only the Super Admin can go without it', async () => {
      await expect(service.payOut('w-1', {}, admin)).rejects.toThrow(
        "Enter the code sent to the saver's phone (code)",
      );
      await expect(
        service.payOut(
          'w-1',
          { skipCodeReason: 'Saver lost their phone' },
          admin,
        ),
      ).rejects.toThrow(
        "Only the Super Admin can pay out without the saver's code",
      );
      await expect(
        service.payOut(
          'w-1',
          { code: '123456', skipCodeReason: 'Saver lost their phone' },
          superAdmin,
        ),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.ledgerEntry.create).not.toHaveBeenCalled();
    });

    it('lets the Super Admin pay without the code, with a reason', async () => {
      await service.payOut(
        'w-1',
        { skipCodeReason: 'Saver lost their phone; checked their ID' },
        superAdmin,
      );
      expect(otp.check).not.toHaveBeenCalled();
      expect(otp.consume).not.toHaveBeenCalled();
      expect(
        prisma.withdrawalRequest.updateMany.mock.calls[0][0].data,
      ).toMatchObject({
        payoutOtpId: null,
        payoutCodeSkipReason: 'Saver lost their phone; checked their ID',
        fromCashInHand: false,
      });
      expect(audit.record.mock.calls[0][0].after).toMatchObject({
        confirmedWithCode: false,
        codeSkippedReason: 'Saver lost their phone; checked their ID',
      });
    });

    it('refuses more than the balance', async () => {
      ledger.balance.mockResolvedValue(D('90000'));
      await expect(service.payOut('w-1', cashPayout, admin)).rejects.toThrow(
        "The balance is UGX 90,000; it can't pay out UGX 100,000",
      );
    });

    it('needs a device for an Admin paying cash', async () => {
      await expect(
        service.payOut('w-1', cashPayout, { ...admin, deviceId: undefined }),
      ).rejects.toThrow(ForbiddenException);
    });

    it("doesn't touch cash in hand for a Super Admin", async () => {
      await service.payOut('w-1', cashPayout, superAdmin);
      expect(cash.heldBy).not.toHaveBeenCalled();
      expect(
        prisma.withdrawalRequest.updateMany.mock.calls[0][0].data,
      ).toMatchObject({ fromCashInHand: false, payoutOtpId: 'otp-1' });
    });

    it("doesn't pay out twice", async () => {
      prisma.withdrawalRequest.findUnique.mockResolvedValue(
        withdrawal({ status: 'PAID' }),
      );
      prisma.withdrawalRequest.updateMany.mockResolvedValue({ count: 0 });
      await expect(
        service.payOut('w-1', cashPayout, superAdmin),
      ).rejects.toThrow("This withdrawal is paid; it can't be paid");
    });

    it('tries a new receipt number when one is taken', async () => {
      prisma.ledgerEntry.create
        .mockRejectedValueOnce(uniqueViolation())
        .mockImplementation(({ data }: any) =>
          Promise.resolve({ id: 'entry-2', ...data }),
        );
      await service.payOut('w-1', cashPayout, superAdmin);
      expect(prisma.ledgerEntry.create).toHaveBeenCalledTimes(2);
    });
  });

  it('shows staff the saver and payout details', async () => {
    prisma.withdrawalRequest.findUnique.mockResolvedValue(
      withdrawal({
        status: 'PAID',
        payoutOtpId: 'otp-1',
        fromCashInHand: true,
        balanceAfter: D('250000'),
        paidOutBy: { id: 'admin-1', fullName: 'Grace Admin' },
        ledgerEntry: { receiptNumber: 'WD-20261221-ABCDEF', reversals: [] },
      }),
    );
    const view = await service.get('w-1');
    expect(view.saver).toMatchObject({ customerNumber: 'C000000001' });
    expect(view.payout).toMatchObject({
      receiptNumber: 'WD-20261221-ABCDEF',
      balanceAfterFormatted: '250,000',
      fromCashInHand: true,
      confirmedWithCode: true,
      codeSkippedReason: null,
    });
  });
});
