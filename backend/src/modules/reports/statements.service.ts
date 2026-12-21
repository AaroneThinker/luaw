import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Money } from '../../common/money/money.js';
import { businessDay } from '../../common/time/business-day.js';
import { Prisma } from '../../generated/prisma/client.js';
import type { EntryType } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { monthPeriod } from './report-period.js';
import { renderStatementPdf } from './statement-pdf.js';

/** One line of a statement. Amounts are strings, as everywhere in the API. */
export interface StatementLine {
  /** Business date, YYYY-MM-DD. */
  date: string;
  /** Local time, HH:mm. */
  time: string;
  occurredAt: Date;
  receiptNumber: string;
  type: EntryType;
  description: string;
  moneyIn: string | null;
  moneyInFormatted: string | null;
  moneyOut: string | null;
  moneyOutFormatted: string | null;
  balance: string;
  balanceFormatted: string;
}

export interface Statement {
  organisation: string;
  month: string;
  /** First and last day of the month, YYYY-MM-DD. */
  from: string;
  to: string;
  timeZone: string;
  /** True for the month still running: the closing balance is "so far". */
  partial: boolean;
  generatedAt: Date;
  saver: {
    id: string;
    fullName: string;
    customerNumber: string | null;
    phone: string;
  };
  account: {
    id: string;
    accountNumber: string;
    currency: string;
    currencyName: string;
    status: string;
  };
  openingBalance: string;
  openingBalanceFormatted: string;
  moneyIn: string;
  moneyInFormatted: string;
  moneyOut: string;
  moneyOutFormatted: string;
  closingBalance: string;
  closingBalanceFormatted: string;
  lines: StatementLine[];
}

const LABELS: Record<EntryType, string> = {
  COLLECTION: 'Cash collection',
  WITHDRAWAL: 'Withdrawal',
  REVERSAL: 'Reversal',
};

/**
 * Monthly account statements: the opening balance, every approved entry
 * in the month with a running balance, and the closing balance. Built from
 * the ledger each time it is asked for, as JSON or as a PDF. Entries
 * waiting for approval or rejected aren't on it, as they aren't in the balance.
 */
@Injectable()
export class StatementsService {
  private readonly timeZone: string;
  private readonly organisation: string;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
  ) {
    this.timeZone = config.get<string>('BUSINESS_TIMEZONE', 'Africa/Kampala');
    this.organisation = config.get<string>('ORGANISATION_NAME', 'LUAW Savings');
  }

  /**
   * One account's statement for a month (default: this month). Pass
   * `ownerId` for a saver asking for their own: someone else's account is
   * then "not found".
   */
  async build(
    accountId: string,
    month: string | undefined,
    ownerId?: string,
  ): Promise<Statement> {
    const now = new Date();
    const period = monthPeriod(
      month ?? businessDay(now, this.timeZone).date.slice(0, 7),
      this.timeZone,
    );
    if (period.start.getTime() > now.getTime()) {
      throw new BadRequestException("That month hasn't started yet");
    }

    const account = await this.prisma.account.findFirst({
      where: { id: accountId, ...(ownerId ? { ownerId } : {}) },
      include: {
        currency: true,
        owner: {
          select: {
            id: true,
            fullName: true,
            phone: true,
            saverProfile: { select: { customerNumber: true } },
          },
        },
      },
    });
    if (!account) throw new NotFoundException('Account not found');

    const [before, entries] = await Promise.all([
      this.prisma.ledgerEntry.groupBy({
        by: ['direction'],
        where: {
          accountId,
          status: 'APPROVED',
          occurredAt: { lt: period.start },
        },
        _sum: { amount: true },
      }),
      this.prisma.ledgerEntry.findMany({
        where: {
          accountId,
          status: 'APPROVED',
          occurredAt: { gte: period.start, lt: period.end },
        },
        orderBy: [{ occurredAt: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
        select: {
          type: true,
          direction: true,
          amount: true,
          receiptNumber: true,
          description: true,
          reason: true,
          occurredAt: true,
        },
      }),
    ]);

    const dp = account.currency.decimalPlaces;
    const show = (v: Prisma.Decimal) => ({
      value: Money.toApi(v, dp),
      formatted: Money.format(v, dp),
    });
    let balance = Money.zero();
    for (const row of before) {
      const sum = row._sum.amount ?? Money.zero();
      balance =
        row.direction === 'CREDIT' ? balance.plus(sum) : balance.minus(sum);
    }
    const opening = balance;
    let moneyIn = Money.zero();
    let moneyOut = Money.zero();
    const local = localTime(this.timeZone);

    const lines = entries.map((e): StatementLine => {
      const credit = e.direction === 'CREDIT';
      if (credit) {
        balance = balance.plus(e.amount);
        moneyIn = moneyIn.plus(e.amount);
      } else {
        balance = balance.minus(e.amount);
        moneyOut = moneyOut.plus(e.amount);
      }
      const amount = show(e.amount);
      const after = show(balance);
      const { date, time } = local(e.occurredAt);
      return {
        date,
        time,
        occurredAt: e.occurredAt,
        receiptNumber: e.receiptNumber,
        type: e.type,
        description: describe(e),
        moneyIn: credit ? amount.value : null,
        moneyInFormatted: credit ? amount.formatted : null,
        moneyOut: credit ? null : amount.value,
        moneyOutFormatted: credit ? null : amount.formatted,
        balance: after.value,
        balanceFormatted: after.formatted,
      };
    });

    const o = show(opening);
    const i = show(moneyIn);
    const out = show(moneyOut);
    const c = show(balance);
    return {
      organisation: this.organisation,
      month: period.month,
      from: period.from,
      to: period.to,
      timeZone: this.timeZone,
      partial: period.end.getTime() > now.getTime(),
      generatedAt: now,
      saver: {
        id: account.owner.id,
        fullName: account.owner.fullName,
        customerNumber: account.owner.saverProfile?.customerNumber ?? null,
        phone: account.owner.phone,
      },
      account: {
        id: account.id,
        accountNumber: account.accountNumber,
        currency: account.currencyCode,
        currencyName: account.currency.name,
        status: account.status,
      },
      openingBalance: o.value,
      openingBalanceFormatted: o.formatted,
      moneyIn: i.value,
      moneyInFormatted: i.formatted,
      moneyOut: out.value,
      moneyOutFormatted: out.formatted,
      closingBalance: c.value,
      closingBalanceFormatted: c.formatted,
      lines,
    };
  }

  /** The same statement as a PDF, with a file name for the download. */
  async pdf(accountId: string, month: string | undefined, ownerId?: string) {
    const statement = await this.build(accountId, month, ownerId);
    const file = await renderStatementPdf(statement);
    const safe = statement.account.accountNumber.replace(/[^A-Za-z0-9-]/g, '-');
    return { file, filename: `statement-${safe}-${statement.month}.pdf` };
  }
}

/**
 * Collections always read "Cash collection": the stored text of one that
 * waited for approval still says so. Others keep their own text, and a
 * reversal shows why it was made.
 */
function describe(e: {
  type: EntryType;
  description: string | null;
  reason: string | null;
}) {
  if (e.type === 'COLLECTION') return LABELS.COLLECTION;
  if (e.type === 'REVERSAL' && e.reason) return `Reversal: ${e.reason}`;
  return e.description ?? LABELS[e.type];
}

/** Date (YYYY-MM-DD) and time (HH:mm) of an instant in the time zone. */
function localTime(timeZone: string) {
  const format = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
  return (at: Date) => {
    const p = Object.fromEntries(
      format.formatToParts(at).map((x) => [x.type, x.value]),
    );
    return {
      date: `${p.year}-${p.month}-${p.day}`,
      time: `${p.hour}:${p.minute}`,
    };
  };
}
