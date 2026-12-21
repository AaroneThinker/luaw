import { Injectable, NotFoundException } from '@nestjs/common';
import { toPage } from '../../common/dto/page-query.dto.js';
import { Money } from '../../common/money/money.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { LedgerService } from '../transactions/ledger.service.js';

@Injectable()
export class AccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
  ) {}

  /** The user's savings wallets, one per currency, with balances from the ledger. */
  async forOwner(ownerId: string) {
    const accounts = await this.prisma.account.findMany({
      where: { ownerId },
      include: { currency: true },
      orderBy: { createdAt: 'asc' },
    });
    const ids = accounts.map((a) => a.id);
    const [balances, held] = await Promise.all([
      this.ledger.balances(ids),
      this.ledger.heldForWithdrawals(ids),
    ]);

    return accounts.map((a) => {
      const balance = balances.get(a.id) ?? Money.zero();
      // What the saver can still ask to withdraw.
      const available = balance.minus(held.get(a.id) ?? Money.zero());
      return {
        id: a.id,
        accountNumber: a.accountNumber,
        currency: a.currencyCode,
        status: a.status,
        balance: Money.toApi(balance, a.currency.decimalPlaces),
        balanceFormatted: Money.format(balance, a.currency.decimalPlaces),
        available: Money.toApi(available, a.currency.decimalPlaces),
        availableFormatted: Money.format(available, a.currency.decimalPlaces),
      };
    });
  }

  /**
   * Transaction history for one of the owner's accounts, newest first.
   * The owner is part of the query, so another person's account is simply
   * "not found".
   */
  async history(
    ownerId: string,
    accountId: string,
    cursor: string | undefined,
    limit: number,
  ) {
    const account = await this.prisma.account.findFirst({
      where: { id: accountId, ownerId },
      include: { currency: true },
    });
    if (!account) throw new NotFoundException('Account not found');

    const rows = await this.prisma.ledgerEntry.findMany({
      where: { accountId: account.id, status: { not: 'REJECTED' } },
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      select: {
        id: true,
        type: true,
        direction: true,
        amount: true,
        status: true,
        receiptNumber: true,
        description: true,
        occurredAt: true,
      },
    });

    const page = toPage(rows, limit);
    return {
      currency: account.currencyCode,
      nextCursor: page.nextCursor,
      items: page.items.map((e) => ({
        ...e,
        amount: Money.toApi(e.amount, account.currency.decimalPlaces),
        amountFormatted: Money.format(e.amount, account.currency.decimalPlaces),
      })),
    };
  }
}
