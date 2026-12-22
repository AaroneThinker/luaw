import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { Money } from '../../common/money/money.js';
import { PrismaService } from '../../prisma/prisma.service.js';

type Db = Prisma.TransactionClient;

/**
 * The ledger is the only source of balances. Nothing in the app stores or
 * overwrites a balance: it is always SUM(credits) - SUM(debits) over the
 * account's APPROVED entries.
 */
@Injectable()
export class LedgerService {
  constructor(private readonly prisma: PrismaService) {}

  /** Balances for several accounts at once, keyed by account id. Accounts with no entries get 0. */
  async balances(accountIds: string[], db: Db = this.prisma) {
    const result = new Map<string, Prisma.Decimal>(
      accountIds.map((id) => [id, Money.zero()]),
    );
    if (accountIds.length === 0) return result;

    const sums = await db.ledgerEntry.groupBy({
      by: ['accountId', 'direction'],
      where: { accountId: { in: accountIds }, status: 'APPROVED' },
      _sum: { amount: true },
    });

    for (const row of sums) {
      const amount = row._sum.amount ?? Money.zero();
      const current = result.get(row.accountId) ?? Money.zero();
      result.set(
        row.accountId,
        row.direction === 'CREDIT'
          ? current.plus(amount)
          : current.minus(amount),
      );
    }
    return result;
  }

  async balance(accountId: string, db: Db = this.prisma) {
    return (
      (await this.balances([accountId], db)).get(accountId) ?? Money.zero()
    );
  }

  /**
   * Amounts held back by withdrawal requests not yet paid out (PENDING or
   * APPROVED), keyed by account id. They are still in the balance but the
   * saver can't ask for them again.
   */
  async heldForWithdrawals(accountIds: string[], db: Db = this.prisma) {
    const result = new Map<string, Prisma.Decimal>(
      accountIds.map((id) => [id, Money.zero()]),
    );
    if (accountIds.length === 0) return result;
    const sums = await db.withdrawalRequest.groupBy({
      by: ['accountId'],
      where: {
        accountId: { in: accountIds },
        status: { in: ['PENDING', 'APPROVED'] },
      },
      _sum: { amount: true },
    });
    for (const row of sums) {
      result.set(row.accountId, row._sum.amount ?? Money.zero());
    }
    return result;
  }

  /**
   * Amounts held back by reversal requests waiting for the Super Admin that
   * would take money out (reversing a collection), keyed by account id.
   */
  async heldForReversals(accountIds: string[], db: Db = this.prisma) {
    const result = new Map<string, Prisma.Decimal>(
      accountIds.map((id) => [id, Money.zero()]),
    );
    if (accountIds.length === 0) return result;
    const sums = await db.ledgerEntry.groupBy({
      by: ['accountId'],
      where: {
        accountId: { in: accountIds },
        type: 'REVERSAL',
        direction: 'DEBIT',
        status: 'PENDING',
      },
      _sum: { amount: true },
    });
    for (const row of sums) {
      result.set(row.accountId, row._sum.amount ?? Money.zero());
    }
    return result;
  }

  /**
   * What the saver can still ask to withdraw, per account: the balance less
   * open withdrawal requests and pending reversals that take money out.
   */
  async available(accountIds: string[], db: Db = this.prisma) {
    const [balances, forWithdrawals, forReversals] = await Promise.all([
      this.balances(accountIds, db),
      this.heldForWithdrawals(accountIds, db),
      this.heldForReversals(accountIds, db),
    ]);
    return new Map(
      accountIds.map((id) => [
        id,
        (balances.get(id) ?? Money.zero())
          .minus(forWithdrawals.get(id) ?? Money.zero())
          .minus(forReversals.get(id) ?? Money.zero()),
      ]),
    );
  }

  /**
   * Builds a unique, human-readable receipt number such as RC-20261220-7F3K9Q.
   * Collisions are caught by the unique index on receiptNumber.
   */
  static receiptNumber(prefix: string, at = new Date()): string {
    const date = at.toISOString().slice(0, 10).replaceAll('-', '');
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let suffix = '';
    for (let i = 0; i < 6; i++) {
      suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    return `${prefix}-${date}-${suffix}`;
  }
}
