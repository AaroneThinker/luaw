import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../../common/types/auth-user.js';
import { Prisma } from '../../generated/prisma/client.js';
import { ReversalsService } from './reversals.service.js';

const D = (v: string) => new Prisma.Decimal(v);

const admin: AuthUser = {
  id: 'admin-1',
  role: 'ADMIN',
  username: 'agent',
  deviceId: 'dev-1',
};
const otherAdmin: AuthUser = { id: 'admin-2', role: 'ADMIN', username: 'b' };
const boss: AuthUser = { id: 'boss-1', role: 'SUPER_ADMIN', username: 'boss' };

const account = {
  id: 'acc-1',
  ownerId: 'saver-1',
  currencyCode: 'UGX',
  currency: { code: 'UGX', decimalPlaces: 0 },
  owner: {
    id: 'saver-1',
    fullName: 'Nakato Sarah',
    saverProfile: { customerNumber: 'C000000001' },
  },
};

/** A collection of UGX 50,000 by admin-1. */
const collectionEntry = (overrides: object = {}) => ({
  id: 'entry-1',
  accountId: 'acc-1',
  type: 'COLLECTION',
  direction: 'CREDIT',
  amount: D('50000'),
  status: 'APPROVED',
  receiptNumber: 'RC-20261220-ABC234',
  occurredAt: new Date('2026-12-20T09:00:00Z'),
  account,
  collection: { id: 'col-1', agentId: 'admin-1' },
  withdrawalRequest: null,
  ...overrides,
});

/** A cash payout of UGX 30,000 by admin-1. */
const payoutEntry = () =>
  collectionEntry({
    id: 'entry-2',
    type: 'WITHDRAWAL',
    direction: 'DEBIT',
    amount: D('30000'),
    receiptNumber: 'WD-20261220-XYZ789',
    collection: null,
    withdrawalRequest: { id: 'w-1', paidOutById: 'admin-1' },
  });

describe('ReversalsService', () => {
  let prisma: any;
  let ledger: any;
  let audit: any;
  let notifications: any;
  let service: ReversalsService;
  let original: ReturnType<typeof collectionEntry>;
  let saved: any;
  let openReversal: object | null;

  beforeEach(() => {
    original = collectionEntry();
    saved = null;
    openReversal = null;
    prisma = {
      $transaction: vi.fn((fn: any) => fn(prisma)),
      $queryRaw: vi.fn(),
      ledgerEntry: {
        findUnique: vi.fn(async () => ({ id: original.id })),
        findUniqueOrThrow: vi.fn(async () => original),
        // The open-reversal check, then loading the reversal itself.
        findFirst: vi.fn(async ({ where }: any) =>
          where.reversesId ? openReversal : saved,
        ),
        findMany: vi.fn(async () => (saved ? [saved] : [])),
        create: vi.fn(async ({ data }: any) => {
          saved = {
            id: 'rev-1',
            createdAt: new Date(),
            reviewedById: null,
            reviewedAt: null,
            reviewNote: null,
            ...data,
            account,
            reverses: {
              id: original.id,
              type: original.type,
              direction: original.direction,
              amount: original.amount,
              receiptNumber: original.receiptNumber,
              occurredAt: original.occurredAt,
              collection: original.collection,
              withdrawalRequest: original.withdrawalRequest,
            },
          };
          return saved;
        }),
        update: vi.fn(async ({ data }: any) => Object.assign(saved, data)),
      },
      user: {
        findMany: vi.fn(async () => [
          { id: 'admin-1', fullName: 'Agent One' },
          { id: 'boss-1', fullName: 'The Boss' },
        ]),
      },
    };
    ledger = {
      available: vi.fn(async () => new Map([['acc-1', D('200000')]])),
      balance: vi.fn(async () => D('150000')),
    };
    audit = { record: vi.fn() };
    notifications = { notify: vi.fn() };
    service = new ReversalsService(prisma, ledger, audit, notifications);
  });

  const ask = (actor: AuthUser, receiptNumber = original.receiptNumber) =>
    service.request(
      { receiptNumber, reason: 'Entered twice by mistake' },
      actor,
      '1.2.3.4',
    );
  const actions = () => audit.record.mock.calls.map((c: any[]) => c[0].action);

  describe('request', () => {
    it("holds an Admin's request for the Super Admin, taking the amount back", async () => {
      const r = await ask(admin);

      const data = prisma.ledgerEntry.create.mock.calls[0][0].data;
      expect(data).toMatchObject({
        accountId: 'acc-1',
        type: 'REVERSAL',
        direction: 'DEBIT',
        status: 'PENDING',
        reversesId: 'entry-1',
        createdById: 'admin-1',
        reason: 'Entered twice by mistake',
        description: 'Reversal of RC-20261220-ABC234',
      });
      expect(data.amount).toEqual(D('50000'));
      expect(data.receiptNumber).toMatch(/^RV-\d{8}-[A-Z0-9]{6}$/);
      expect(r).toMatchObject({
        status: 'PENDING',
        amountFormatted: '50,000',
        effectiveAt: null,
        requestedBy: { id: 'admin-1', fullName: 'Agent One' },
        saver: { customerNumber: 'C000000001' },
        reverses: {
          receiptNumber: 'RC-20261220-ABC234',
          collectionId: 'col-1',
        },
      });
      expect(actions()).toEqual(['reversal.request']);
      // The saver hears only once it takes effect.
      expect(notifications.notify).not.toHaveBeenCalled();
      // The entry, then the account, are locked first.
      expect(prisma.$queryRaw).toHaveBeenCalledTimes(2);
    });

    it("applies the Super Admin's at once and tells the saver by SMS", async () => {
      const r = await ask(boss);

      expect(prisma.ledgerEntry.create.mock.calls[0][0].data).toMatchObject({
        status: 'APPROVED',
        reviewedById: 'boss-1',
      });
      expect(r.status).toBe('APPROVED');
      expect(r.effectiveAt).toBeInstanceOf(Date);
      expect(actions()).toEqual(['reversal.apply']);
      const note = notifications.notify.mock.calls[0][0];
      expect(note).toMatchObject({
        userId: 'saver-1',
        type: 'reversal_applied',
        title: 'Collection reversed',
        sms: true,
      });
      expect(note.body).toContain(
        'UGX 50,000 (receipt no. RC-20261220-ABC234) was taken off your balance',
      );
      expect(note.body).toContain('New balance: UGX 150,000');
    });

    it('gives a payout back as a credit', async () => {
      original = payoutEntry();
      await ask(boss);
      expect(prisma.ledgerEntry.create.mock.calls[0][0].data).toMatchObject({
        direction: 'CREDIT',
        description: 'Reversal of WD-20261220-XYZ789',
      });
      // Money going back in needs no balance check.
      expect(ledger.available).not.toHaveBeenCalled();
      expect(notifications.notify.mock.calls[0][0].body).toContain(
        'withdrawal (receipt no. WD-20261220-XYZ789) was reversed and is back in your balance',
      );
    });

    it('lets an Admin ask only about their own collections and payouts', async () => {
      await expect(ask(otherAdmin)).rejects.toThrow(ForbiddenException);
      original = payoutEntry();
      await expect(ask(otherAdmin)).rejects.toThrow(ForbiddenException);
      expect(prisma.ledgerEntry.create).not.toHaveBeenCalled();
    });

    it('never takes a balance below zero', async () => {
      ledger.available.mockResolvedValue(new Map([['acc-1', D('20000')]]));
      await expect(ask(boss)).rejects.toThrow(
        new BadRequestException(
          "The saver's balance is too low to take back UGX 50,000: only UGX 20,000 is free. Reverse or reject their withdrawal first.",
        ),
      );
      expect(prisma.ledgerEntry.create).not.toHaveBeenCalled();
    });

    it('allows one open or done reversal per entry', async () => {
      openReversal = { status: 'PENDING', receiptNumber: 'RV-20261221-AAAAAA' };
      await expect(ask(admin)).rejects.toThrow(
        /already waiting for approval \(RV-20261221-AAAAAA\)/,
      );
      openReversal = {
        status: 'APPROVED',
        receiptNumber: 'RV-20261221-AAAAAA',
      };
      await expect(ask(admin)).rejects.toThrow(ConflictException);
      // Rejected ones are left out of the check, so it can be asked again.
      expect(prisma.ledgerEntry.findFirst.mock.calls[0][0].where).toEqual({
        reversesId: 'entry-1',
        status: { in: ['PENDING', 'APPROVED'] },
      });
    });

    it('refuses what is not an approved collection or payout', async () => {
      prisma.ledgerEntry.findUnique.mockResolvedValueOnce(null);
      await expect(ask(admin)).rejects.toThrow(NotFoundException);

      original = collectionEntry({ status: 'PENDING' });
      await expect(ask(admin)).rejects.toThrow(/reject it instead/);
      original = collectionEntry({ status: 'REJECTED' });
      await expect(ask(admin)).rejects.toThrow(/never counted/);
      original = collectionEntry({ type: 'REVERSAL' });
      await expect(ask(boss)).rejects.toThrow("A reversal can't be reversed");
    });
  });

  describe('review', () => {
    beforeEach(async () => {
      await ask(admin);
      vi.clearAllMocks();
    });

    it('approves: the balance changes now, and both the saver and the Admin hear', async () => {
      // What is free already has this request held back.
      ledger.available.mockResolvedValue(new Map([['acc-1', D('0')]]));
      const r = await service.approve('rev-1', boss);

      expect(prisma.ledgerEntry.update.mock.calls[0][0].data).toMatchObject({
        status: 'APPROVED',
        reviewedById: 'boss-1',
        occurredAt: expect.any(Date),
      });
      expect(r.status).toBe('APPROVED');
      expect(actions()).toEqual(['reversal.approve']);
      expect(
        notifications.notify.mock.calls.map((c: any[]) => c[0].userId),
      ).toEqual(['saver-1', 'admin-1']);
    });

    it("won't approve when the money has gone meanwhile", async () => {
      ledger.available.mockResolvedValue(new Map([['acc-1', D('-10000')]]));
      await expect(service.approve('rev-1', boss)).rejects.toThrow(
        /only UGX 40,000 is free/,
      );
      expect(prisma.ledgerEntry.update).not.toHaveBeenCalled();
    });

    it('rejects with a note, keeping why it was asked', async () => {
      const r = await service.reject('rev-1', 'The saver did pay twice', boss);
      expect(r).toMatchObject({
        status: 'REJECTED',
        reason: 'Entered twice by mistake',
        reviewNote: 'The saver did pay twice',
      });
      expect(actions()).toEqual(['reversal.reject']);
      expect(notifications.notify.mock.calls[0][0]).toMatchObject({
        userId: 'admin-1',
        type: 'reversal_rejected',
      });
    });

    it('reviews each request once', async () => {
      await service.reject('rev-1', 'No', boss);
      await expect(service.approve('rev-1', boss)).rejects.toThrow(
        'This reversal is already rejected',
      );
    });
  });

  it('shows Admins only reversals that concern them', async () => {
    await service.list({ limit: 20 }, admin);
    const where = prisma.ledgerEntry.findMany.mock.calls[0][0].where;
    expect(where.OR).toEqual([
      { createdById: 'admin-1' },
      { reverses: { collection: { agentId: 'admin-1' } } },
      { reverses: { withdrawalRequest: { paidOutById: 'admin-1' } } },
    ]);

    await service.list({ limit: 20, status: 'PENDING' }, boss);
    expect(prisma.ledgerEntry.findMany.mock.calls[1][0].where).toEqual({
      type: 'REVERSAL',
      status: 'PENDING',
    });
  });
});
