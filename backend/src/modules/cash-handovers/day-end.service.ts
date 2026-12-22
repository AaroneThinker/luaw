import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Money } from '../../common/money/money.js';
import { businessDay, businessDayOf } from '../../common/time/business-day.js';
import type { AuthUser } from '../../common/types/auth-user.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import {
  amounts,
  cashInHand,
  CashInHandService,
  type CashTotals,
} from './cash-in-hand.service.js';
import type { DayEndQueryDto, SubmitDayEndDto } from './dto/cash.dto.js';

/** The status shown for an Admin who held or moved cash but hasn't declared. */
export const NOT_SUBMITTED = 'NOT_SUBMITTED';

/**
 * End of day: the Admin counts the cash they hold and declares it per
 * currency. The server works out what the records say they should hold at
 * the end of that business day (cash in hand), and keeps the difference
 * (declared - expected; negative is a shortage). The Super Admin reviews
 * each day per Admin and currency, and reconciles or flags it.
 */
@Injectable()
export class DayEndService {
  private readonly timeZone: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly cash: CashInHandService,
    private readonly audit: AuditLogsService,
    private readonly notifications: NotificationsService,
    config: ConfigService,
  ) {
    this.timeZone = config.get<string>('BUSINESS_TIMEZONE', 'Africa/Kampala');
  }

  /**
   * The Admin declares the cash they counted. Can be sent again to correct
   * it until the Super Admin reconciles the day.
   */
  async submit(dto: SubmitDayEndDto, actor: AuthUser) {
    const day = this.day(dto.date);
    if (day.start.getTime() > Date.now()) {
      throw new BadRequestException(
        "You can't declare a day that hasn't started",
      );
    }
    const codes = dto.declared.map((d) => d.currencyCode);
    if (new Set(codes).size !== codes.length) {
      throw new BadRequestException('Declare each currency once');
    }
    const places = await this.cash.decimalPlaces();
    for (const d of dto.declared) {
      const dp = places.get(d.currencyCode);
      if (dp === undefined) {
        throw new BadRequestException(`Unknown currency ${d.currencyCode}`);
      }
      if (Money.of(d.amount).decimalPlaces() > dp) {
        throw new BadRequestException(
          `${d.currencyCode} amounts have at most ${dp} decimals`,
        );
      }
    }

    const businessDate = asDbDate(day.date);
    await this.prisma.$transaction(async (tx) => {
      const closing = await this.cash.totals(
        { agentId: actor.id, to: day.end },
        tx,
      );
      const recorded = [];
      for (const d of dto.declared) {
        const key = {
          agentId: actor.id,
          businessDate,
          currencyCode: d.currencyCode,
        };
        const existing = await tx.agentDailySummary.findUnique({
          where: { agentId_businessDate_currencyCode: key },
          select: { status: true },
        });
        if (existing?.status === 'RECONCILED') {
          throw new ConflictException(
            `${d.currencyCode} for ${day.date} is already reconciled and can't be changed`,
          );
        }
        const expected = held(closing, actor.id, d.currencyCode);
        const declared = Money.of(d.amount);
        const values = {
          expectedAmount: expected,
          declaredAmount: declared,
          difference: declared.minus(expected),
          status: 'SUBMITTED' as const,
          agentNote: dto.note,
          submittedAt: new Date(),
          reviewedById: null,
          reviewedAt: null,
          note: null,
        };
        await tx.agentDailySummary.upsert({
          where: { agentId_businessDate_currencyCode: key },
          create: { ...key, ...values },
          update: values,
        });
        recorded.push({
          currency: d.currencyCode,
          expected: expected.toString(),
          declared: declared.toString(),
          difference: declared.minus(expected).toString(),
        });
      }
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'day_end.submit',
          entityType: 'user',
          entityId: actor.id,
          after: { date: day.date, declared: recorded },
          deviceId: actor.deviceId,
        },
        tx,
      );
    });
    return this.view({ date: day.date }, actor);
  }

  /**
   * One business day per Admin and currency: collected and handed over that
   * day, the cash in hand expected at its end, what was declared and the
   * difference. Includes Admins who held or moved cash but didn't declare
   * (status NOT_SUBMITTED). Admins only ever get their own.
   */
  async view(query: DayEndQueryDto, actor: AuthUser) {
    const day = this.day(query.date);
    const agentId = actor.role === 'SUPER_ADMIN' ? query.agentId : actor.id;

    const [activity, closing, summaries, places] = await Promise.all([
      this.cash.totals({ agentId, from: day.start, to: day.end }),
      this.cash.totals({ agentId, to: day.end }),
      this.prisma.agentDailySummary.findMany({
        where: { agentId, businessDate: asDbDate(day.date) },
      }),
      this.cash.decimalPlaces(),
    ]);

    const keys = new Set<string>();
    for (const t of activity) {
      if (
        !t.collected.isZero() ||
        !t.handedOver.isZero() ||
        !t.paidOut.isZero() ||
        !t.collectionsReversed.isZero() ||
        !t.payoutsReversed.isZero()
      ) {
        keys.add(`${t.agentId}|${t.currencyCode}`);
      }
    }
    for (const t of closing) {
      if (!cashInHand(t).isZero()) {
        keys.add(`${t.agentId}|${t.currencyCode}`);
      }
    }
    for (const s of summaries) keys.add(`${s.agentId}|${s.currencyCode}`);

    const agentIds = [...new Set([...keys].map((k) => k.split('|')[0]))];
    const agents = await this.prisma.user.findMany({
      where: { id: { in: agentIds } },
      select: { id: true, fullName: true },
    });
    const names = new Map(agents.map((a) => [a.id, a.fullName]));

    const rows = [...keys].map((key) => {
      const [rowAgent, currency] = key.split('|');
      const dp = places.get(currency) ?? 2;
      const today = activity.find(
        (t) => t.agentId === rowAgent && t.currencyCode === currency,
      );
      const expected = held(closing, rowAgent, currency);
      const summary = summaries.find(
        (s) => s.agentId === rowAgent && s.currencyCode === currency,
      );
      const declared = summary?.declaredAmount ?? null;
      return {
        summaryId: summary?.id ?? null,
        agent: { id: rowAgent, fullName: names.get(rowAgent) ?? null },
        currency,
        status: summary?.status ?? NOT_SUBMITTED,
        ...amounts(
          {
            collected: today?.collected ?? Money.zero(),
            handedOver: today?.handedOver ?? Money.zero(),
            paidOut: today?.paidOut ?? Money.zero(),
            collectionsReversed: today?.collectionsReversed ?? Money.zero(),
            payoutsReversed: today?.payoutsReversed ?? Money.zero(),
            expected,
            declared,
            difference: declared ? declared.minus(expected) : null,
          },
          dp,
        ),
        // A collection synced late, or a handover flagged, after the Admin
        // declared: the expected amount is no longer what they saw.
        changedSinceSubmitted: summary
          ? !summary.expectedAmount.equals(expected)
          : false,
        agentNote: summary?.agentNote ?? null,
        submittedAt: summary?.submittedAt ?? null,
        reviewNote: summary?.note ?? null,
        reviewedAt: summary?.reviewedAt ?? null,
      };
    });
    rows.sort(
      (a, b) =>
        (a.agent.fullName ?? '').localeCompare(b.agent.fullName ?? '') ||
        a.currency.localeCompare(b.currency),
    );
    return { date: day.date, timeZone: this.timeZone, rows };
  }

  /** Super Admin accepts a declared day (also clears a flag). Final. */
  async reconcile(id: string, note: string | undefined, actor: AuthUser) {
    const summary = await this.review(
      id,
      'RECONCILED',
      ['SUBMITTED', 'FLAGGED'],
      note,
      actor,
    );
    return this.view(
      { date: toDateString(summary.businessDate), agentId: summary.agentId },
      actor,
    );
  }

  /** Super Admin flags a declared day; the Admin is told why and can declare again. */
  async flag(id: string, note: string, actor: AuthUser) {
    const summary = await this.review(
      id,
      'FLAGGED',
      ['SUBMITTED'],
      note,
      actor,
    );
    const date = toDateString(summary.businessDate);
    await this.notifications.notify({
      userId: summary.agentId,
      type: 'day_end_flagged',
      title: 'End of day flagged',
      body: `Your ${summary.currencyCode} cash for ${date} was flagged: ${note}`,
      data: { summaryId: id, date },
    });
    return this.view({ date, agentId: summary.agentId }, actor);
  }

  // ---------- helpers ----------

  private async review(
    id: string,
    status: 'RECONCILED' | 'FLAGGED',
    from: ('SUBMITTED' | 'FLAGGED')[],
    note: string | undefined,
    actor: AuthUser,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const summary = await tx.agentDailySummary.findUnique({ where: { id } });
      if (!summary) throw new NotFoundException('End-of-day summary not found');
      const { count } = await tx.agentDailySummary.updateMany({
        where: { id, status: { in: from } },
        data: { status, note, reviewedById: actor.id, reviewedAt: new Date() },
      });
      if (count === 0) {
        throw new ConflictException(
          `This day is ${summary.status} and can't be ${status.toLowerCase()}`,
        );
      }
      await this.audit.record(
        {
          actorId: actor.id,
          action:
            status === 'RECONCILED' ? 'day_end.reconcile' : 'day_end.flag',
          entityType: 'agent_daily_summary',
          entityId: id,
          before: { status: summary.status },
          after: note ? { status, note } : { status },
        },
        tx,
      );
      return summary;
    });
  }

  /** The business day asked for, or today. */
  private day(date?: string) {
    return date
      ? businessDayOf(date, this.timeZone)
      : businessDay(new Date(), this.timeZone);
  }
}

function held(totals: CashTotals[], agentId: string, currency: string) {
  const t = totals.find(
    (x) => x.agentId === agentId && x.currencyCode === currency,
  );
  return t ? cashInHand(t) : Money.zero();
}

/** A YYYY-MM-DD business date as the DATE column stores it. */
const asDbDate = (date: string) => new Date(`${date}T00:00:00.000Z`);
const toDateString = (date: Date) => date.toISOString().slice(0, 10);
