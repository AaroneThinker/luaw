import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Interval } from '@nestjs/schedule';
import { businessDay, businessDayOf } from '../../common/time/business-day.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { monthPeriod } from './report-period.js';
import { StatementsService } from './statements.service.js';

/** Accounts handled per round. */
export const STATEMENT_BATCH = 50;
/** Statements for a month go out from this hour on the 1st, local time. */
export const STATEMENT_HOUR = 8;
/**
 * Days after that a server that was down still sends them. Later, the
 * statement is only in the app: a first start mid-month doesn't text
 * every saver last month's statement.
 */
export const CATCH_UP_DAYS = 7;

/**
 * The month whose statements are due at `now`: last month, from 08:00 on
 * the 1st (business time zone) for CATCH_UP_DAYS; otherwise none.
 */
export function dueMonth(now: Date, timeZone: string): string | null {
  const today = businessDay(now, timeZone).date;
  const [y, m] = today.split('-').map(Number);
  const sendFrom =
    businessDayOf(`${today.slice(0, 7)}-01`, timeZone).start.getTime() +
    STATEMENT_HOUR * 60 * 60_000;
  const t = now.getTime();
  if (t < sendFrom || t >= sendFrom + CATCH_UP_DAYS * 24 * 60 * 60_000) {
    return null;
  }
  return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
}

/** 2026-11 -> "Nov 2026". */
export function shortMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return new Intl.DateTimeFormat('en-GB', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, 1)));
}

/**
 * Sends each saver last month's statement on the 1st from 08:00, local
 * time: an SMS summary per account (opening, in, out, closing) that also
 * lands in their inbox and as a push, pointing to the full statement and
 * PDF in the app. Every active account of an active saver gets one, even
 * with nothing in the month, if it was opened before the month ended.
 *
 * It checks every 15 minutes, so a server that was down at 08:00 catches up
 * when it is back (within CATCH_UP_DAYS). A StatementSend row is saved with each notice, so nothing
 * goes twice, even with several servers running this side by side.
 */
@Injectable()
export class StatementSender {
  private readonly logger = new Logger('StatementSender');
  private readonly timeZone: string;
  private running = false;
  /** The last month found fully sent, to skip the query until the next one. */
  private doneMonth?: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly statements: StatementsService,
    private readonly notifications: NotificationsService,
    config: ConfigService,
  ) {
    this.timeZone = config.get<string>('BUSINESS_TIMEZONE', 'Africa/Kampala');
  }

  @Interval('monthly-statements', 15 * 60_000)
  async tick() {
    if (this.running) return;
    this.running = true;
    try {
      await this.sendDue();
    } catch (err) {
      this.logger.error(`Statement round failed: ${(err as Error).message}`);
    } finally {
      this.running = false;
    }
  }

  /** Sends what is due at `now`. Returns how many statements went out. */
  async sendDue(now = new Date()): Promise<number> {
    const month = dueMonth(now, this.timeZone);
    if (!month || month === this.doneMonth) return 0;
    const { end } = monthPeriod(month, this.timeZone);

    let sent = 0;
    // Accounts that failed this round, so they don't hold up the rest.
    const failed: string[] = [];
    for (;;) {
      const due = await this.prisma.account.findMany({
        where: {
          status: 'ACTIVE',
          createdAt: { lt: end },
          owner: { role: 'SAVER', status: 'ACTIVE' },
          statementSends: { none: { month } },
          ...(failed.length ? { id: { notIn: failed } } : {}),
        },
        orderBy: { id: 'asc' },
        take: STATEMENT_BATCH,
        select: { id: true },
      });
      for (const { id } of due) {
        try {
          if (await this.sendOne(id, month)) sent++;
        } catch (err) {
          failed.push(id);
          this.logger.error(
            `Statement for account ${id}, ${month} not sent: ${(err as Error).message}`,
          );
        }
      }
      if (due.length < STATEMENT_BATCH) break;
    }
    if (failed.length === 0) this.doneMonth = month;
    if (sent > 0) this.logger.log(`Sent ${sent} statements for ${month}`);
    return sent;
  }

  /** False when another server sent it first. */
  private async sendOne(accountId: string, month: string) {
    const s = await this.statements.build(accountId, month);
    const body = `${shortMonth(month)} statement, ${s.account.accountNumber}: opening ${s.account.currency} ${s.openingBalanceFormatted}, in ${s.account.currency} ${s.moneyInFormatted}, out ${s.account.currency} ${s.moneyOutFormatted}, closing ${s.account.currency} ${s.closingBalanceFormatted}. Full statement in the app.`;
    try {
      await this.prisma.$transaction(async (tx) => {
        // First, so a second server stops here before anything is queued.
        await tx.statementSend.create({
          data: { accountId, month, closingBalance: s.closingBalance },
        });
        await this.notifications.notify(
          {
            userId: s.saver.id,
            type: 'monthly_statement',
            title: `Your ${shortMonth(month)} statement`,
            body,
            data: { accountId, month },
            sms: true,
          },
          tx,
        );
      });
      return true;
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        return false;
      }
      throw e;
    }
  }
}
