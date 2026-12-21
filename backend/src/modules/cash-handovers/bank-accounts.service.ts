import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../../common/types/auth-user.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import type {
  CreateBankAccountDto,
  UpdateBankAccountDto,
} from './dto/cash.dto.js';

const DUPLICATE = 'That bank already has an account with this number';

/**
 * The organisation's bank accounts that Admins bank collected cash into.
 * The Super Admin keeps the list; Admins see only the active ones.
 */
@Injectable()
export class BankAccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogsService,
  ) {}

  list(actor: AuthUser, currency?: string) {
    return this.prisma.bankAccount.findMany({
      where: {
        currencyCode: currency,
        ...(actor.role === 'SUPER_ADMIN' ? {} : { isActive: true }),
      },
      orderBy: [{ currencyCode: 'asc' }, { bankName: 'asc' }],
    });
  }

  async create(dto: CreateBankAccountDto, actor: AuthUser) {
    const currency = await this.prisma.currency.findUnique({
      where: { code: dto.currencyCode },
      select: { isActive: true },
    });
    if (!currency?.isActive) {
      throw new BadRequestException(`Unknown currency ${dto.currencyCode}`);
    }
    try {
      return await this.prisma.$transaction(async (tx) => {
        const account = await tx.bankAccount.create({
          data: {
            currencyCode: dto.currencyCode,
            bankName: dto.bankName,
            branch: dto.branch,
            accountName: dto.accountName,
            accountNumber: dto.accountNumber,
          },
        });
        await this.audit.record(
          {
            actorId: actor.id,
            action: 'bank_account.create',
            entityType: 'bank_account',
            entityId: account.id,
            after: account,
          },
          tx,
        );
        return account;
      });
    } catch (e) {
      if (isUniqueViolation(e)) throw new ConflictException(DUPLICATE);
      throw e;
    }
  }

  async update(id: string, dto: UpdateBankAccountDto, actor: AuthUser) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const before = await tx.bankAccount.findUnique({ where: { id } });
        if (!before) throw new NotFoundException('Bank account not found');
        const account = await tx.bankAccount.update({
          where: { id },
          data: {
            bankName: dto.bankName,
            branch: dto.branch,
            accountName: dto.accountName,
            accountNumber: dto.accountNumber,
            isActive: dto.isActive,
          },
        });
        await this.audit.record(
          {
            actorId: actor.id,
            action: 'bank_account.update',
            entityType: 'bank_account',
            entityId: id,
            before,
            after: account,
          },
          tx,
        );
        return account;
      });
    } catch (e) {
      if (isUniqueViolation(e)) throw new ConflictException(DUPLICATE);
      throw e;
    }
  }
}

function isUniqueViolation(e: unknown): boolean {
  return (
    e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002'
  );
}
