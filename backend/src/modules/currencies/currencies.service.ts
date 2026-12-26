import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import type {
  CreateCurrencyDto,
  UpdateCurrencyDto,
} from './dto/currency.dto.js';

@Injectable()
export class CurrenciesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogsService,
  ) {}

  /**
   * The currencies, active ones only unless `includeInactive`. With it (the
   * Super Admin's settings) each also says whether savings accounts use it,
   * since its decimal places are then fixed.
   */
  async list(includeInactive: boolean) {
    if (!includeInactive) {
      return this.prisma.currency.findMany({
        where: { isActive: true },
        orderBy: { code: 'asc' },
      });
    }
    const rows = await this.prisma.currency.findMany({
      orderBy: { code: 'asc' },
      include: { _count: { select: { accounts: true } } },
    });
    return rows.map(({ _count, ...currency }) => ({
      ...currency,
      hasAccounts: _count.accounts > 0,
    }));
  }

  /** For signing up, before anyone is signed in: active ones, no settings. */
  listPublic() {
    return this.prisma.currency.findMany({
      where: { isActive: true },
      orderBy: { code: 'asc' },
      select: { code: true, name: true, symbol: true, decimalPlaces: true },
    });
  }

  async create(dto: CreateCurrencyDto, actorId: string) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const currency = await tx.currency.create({ data: dto });
        await this.audit.record(
          {
            actorId,
            action: 'currency.create',
            entityType: 'currency',
            entityId: currency.code,
            after: dto as any,
          },
          tx,
        );
        return currency;
      });
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        throw new ConflictException(`Currency ${dto.code} already exists`);
      }
      throw e;
    }
  }

  async update(code: string, dto: UpdateCurrencyDto, actorId: string) {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.currency.findUnique({ where: { code } });
      if (!before) throw new NotFoundException(`Currency ${code} not found`);
      // Every balance, limit and receipt in it was checked and written with
      // these decimals: they can't change under existing accounts.
      if (
        dto.decimalPlaces !== undefined &&
        dto.decimalPlaces !== before.decimalPlaces &&
        (await tx.account.count({ where: { currencyCode: code } })) > 0
      ) {
        throw new ConflictException(
          `${code} has savings accounts, so its decimal places stay at ${before.decimalPlaces}`,
        );
      }
      const after = await tx.currency.update({ where: { code }, data: dto });
      await this.audit.record(
        {
          actorId,
          action: 'currency.update',
          entityType: 'currency',
          entityId: code,
          before: {
            name: before.name,
            symbol: before.symbol,
            decimalPlaces: before.decimalPlaces,
            isActive: before.isActive,
          },
          after: dto as any,
        },
        tx,
      );
      return after;
    });
  }
}
