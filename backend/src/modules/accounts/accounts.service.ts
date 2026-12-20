import { Injectable } from '@nestjs/common';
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
    const balances = await this.ledger.balances(accounts.map((a) => a.id));

    return accounts.map((a) => ({
      id: a.id,
      accountNumber: a.accountNumber,
      currency: a.currencyCode,
      status: a.status,
      balance: Money.toApi(
        balances.get(a.id) ?? Money.zero(),
        a.currency.decimalPlaces,
      ),
    }));
  }
}
