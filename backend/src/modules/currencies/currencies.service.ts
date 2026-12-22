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

  list(includeInactive: boolean) {
    return this.prisma.currency.findMany({
      where: includeInactive ? undefined : { isActive: true },
      orderBy: { code: 'asc' },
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
