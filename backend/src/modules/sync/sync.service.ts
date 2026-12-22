import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate, type ValidationError } from 'class-validator';
import { toPage } from '../../common/dto/page-query.dto.js';
import type { AuthUser } from '../../common/types/auth-user.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { CollectionsService } from '../collections/collections.service.js';
import { CreateSaverDto } from '../savers/dto/saver.dto.js';
import { photoUrl } from '../savers/saver-photos.service.js';
import { SaversService } from '../savers/savers.service.js';
import {
  SyncCollectionDto,
  type SyncItemDto,
  type SyncLogsQueryDto,
  type SyncPushDto,
  type SyncSaversQueryDto,
} from './dto/sync.dto.js';

/**
 * What happened to one queued record:
 * - ACCEPTED: saved now.
 * - DUPLICATE: saved by an earlier sync; the same result comes back.
 * - REJECTED: can't be saved as it is (the error says why). Show it to the
 *   Admin; sending it again unchanged won't help.
 * - RETRY: not saved this time (server trouble, or it depends on a
 *   registration not synced yet). Keep it queued and send it again.
 */
export type SyncItemStatus = 'ACCEPTED' | 'DUPLICATE' | 'REJECTED' | 'RETRY';

export interface SyncItemResult {
  idempotencyKey: string;
  type: SyncItemDto['type'];
  status: SyncItemStatus;
  error?: string;
  /** The saver (registrations) or receipt (collections), when saved. */
  result?: unknown;
}

/** Thrown for an item that should stay in the device's queue. */
class RetryLater extends Error {}

/**
 * Offline sync for phones and POS terminals.
 *
 * push(): the device sends its offline queue; each record is saved on its
 * own (one bad record doesn't stop the rest) through the same services as
 * online requests, so the rules are identical. Every outcome except RETRY is
 * written to sync_logs.
 *
 * savers(): what the device keeps for working offline.
 */
@Injectable()
export class SyncService {
  private readonly logger = new Logger(SyncService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly savers: SaversService,
    private readonly collections: CollectionsService,
  ) {}

  async push(dto: SyncPushDto, actor: AuthUser) {
    const deviceId = this.requireDevice(actor);
    const results: SyncItemResult[] = [];
    // In order: a collection may need a registration earlier in the batch.
    for (const item of dto.items) {
      const result = await this.processItem(item, actor);
      results.push(result);
      if (result.status !== 'RETRY') {
        await this.prisma.syncLog.create({
          data: {
            deviceId,
            agentId: actor.id,
            idempotencyKey: item.idempotencyKey,
            entityType: item.type,
            status: result.status,
            error: result.error?.slice(0, 500),
          },
        });
      }
    }

    const count = (s: SyncItemStatus) =>
      results.filter((r) => r.status === s).length;
    return {
      serverTime: new Date(),
      accepted: count('ACCEPTED'),
      duplicates: count('DUPLICATE'),
      rejected: count('REJECTED'),
      retry: count('RETRY'),
      results,
    };
  }

  /**
   * Savers for offline search and card lookup, with their accounts (no
   * balances: they would be stale offline). Includes savers who were
   * deactivated, so the device can drop them. Page through with nextCursor;
   * keep serverTime from the first page as `since` for the next download.
   */
  async saversForDevice(query: SyncSaversQueryDto, actor: AuthUser) {
    this.requireDevice(actor);
    const serverTime = new Date();
    const where: Prisma.UserWhereInput = { role: 'SAVER' };
    if (query.since) {
      const since = new Date(query.since);
      where.OR = [
        { updatedAt: { gte: since } },
        { saverProfile: { updatedAt: { gte: since } } },
        { accounts: { some: { updatedAt: { gte: since } } } },
      ];
    }

    const rows = await this.prisma.user.findMany({
      where,
      orderBy: { id: 'asc' },
      take: query.limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      select: {
        id: true,
        status: true,
        fullName: true,
        phone: true,
        saverProfile: {
          select: {
            customerNumber: true,
            qrCode: true,
            nfcCardUid: true,
            area: true,
            idempotencyKey: true,
            photoKey: true,
          },
        },
        accounts: {
          select: {
            id: true,
            accountNumber: true,
            currencyCode: true,
            status: true,
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    const page = toPage(rows, query.limit);
    return {
      serverTime,
      nextCursor: page.nextCursor,
      items: page.items.map(({ saverProfile: p, accounts, ...u }) => ({
        ...u,
        customerNumber: p?.customerNumber ?? null,
        qrCode: p?.qrCode ?? null,
        nfcCardUid: p?.nfcCardUid ?? null,
        area: p?.area ?? null,
        // So collectors can see who they are serving; the app fetches and
        // caches it while online. The URL changes when the photo does.
        photoUrl: photoUrl(u.id, 'photo', p?.photoKey),
        // Lets the device match a saver it registered offline.
        registrationKey: p?.idempotencyKey ?? null,
        accounts: accounts.map((a) => ({
          id: a.id,
          accountNumber: a.accountNumber,
          currency: a.currencyCode,
          status: a.status,
        })),
      })),
    };
  }

  /** Sync history, newest first. Admins see only their own. */
  async logs(query: SyncLogsQueryDto, actor: AuthUser) {
    const rows = await this.prisma.syncLog.findMany({
      where: {
        agentId: actor.role === 'SUPER_ADMIN' ? query.agentId : actor.id,
        deviceId: query.deviceId,
        status: query.status,
      },
      orderBy: [{ receivedAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    return toPage(rows, query.limit);
  }

  // ---------- one item ----------

  private async processItem(
    item: SyncItemDto,
    actor: AuthUser,
  ): Promise<SyncItemResult> {
    const base = { idempotencyKey: item.idempotencyKey, type: item.type };
    try {
      const outcome =
        item.type === 'saver_registration'
          ? await this.syncRegistration(item, actor)
          : await this.syncCollection(item, actor);
      return { ...base, ...outcome };
    } catch (e) {
      if (e instanceof RetryLater) {
        return { ...base, status: 'RETRY', error: e.message };
      }
      if (e instanceof HttpException && e.getStatus() < 500) {
        return { ...base, status: 'REJECTED', error: messageOf(e) };
      }
      this.logger.error(
        `Sync item ${item.idempotencyKey} (${item.type}) failed`,
        e instanceof Error ? e.stack : String(e),
      );
      return {
        ...base,
        status: 'RETRY',
        error: 'Could not be saved right now; it will be sent again',
      };
    }
  }

  private async syncRegistration(item: SyncItemDto, actor: AuthUser) {
    const dto = await validated(CreateSaverDto, {
      ...item.data,
      idempotencyKey: item.idempotencyKey,
    });
    const existed = await this.prisma.saverProfile.findUnique({
      where: { idempotencyKey: item.idempotencyKey },
      select: { id: true },
    });
    const saver = await this.savers.register(dto, actor);
    return {
      status: existed ? ('DUPLICATE' as const) : ('ACCEPTED' as const),
      result: saver,
    };
  }

  private async syncCollection(item: SyncItemDto, actor: AuthUser) {
    const dto = await validated(SyncCollectionDto, {
      ...item.data,
      idempotencyKey: item.idempotencyKey,
    });
    const accountId = await this.resolveAccount(dto);
    const existed = await this.prisma.collection.findUnique({
      where: { idempotencyKey: item.idempotencyKey },
      select: { id: true },
    });
    const receipt = await this.collections.record(
      {
        idempotencyKey: dto.idempotencyKey,
        accountId,
        amount: dto.amount,
        collectedAt: dto.collectedAt,
        latitude: dto.latitude,
        longitude: dto.longitude,
      },
      actor,
    );
    return {
      status: existed ? ('DUPLICATE' as const) : ('ACCEPTED' as const),
      result: receipt,
    };
  }

  /**
   * The account a queued collection is for: given directly, or found from
   * the offline registration it belongs to and the currency.
   */
  private async resolveAccount(dto: SyncCollectionDto): Promise<string> {
    if (dto.accountId && dto.saverKey) {
      throw new BadRequestException('Send accountId or saverKey, not both');
    }
    if (dto.accountId) return dto.accountId;
    if (!dto.saverKey || !dto.currency) {
      throw new BadRequestException(
        'A collection needs accountId, or saverKey with currency',
      );
    }

    const profile = await this.prisma.saverProfile.findUnique({
      where: { idempotencyKey: dto.saverKey },
      select: {
        user: {
          select: {
            accounts: {
              where: { currencyCode: dto.currency },
              select: { id: true },
            },
          },
        },
      },
    });
    if (profile) {
      const account = profile.user.accounts[0];
      if (!account) {
        throw new BadRequestException(
          `This saver has no ${dto.currency} account`,
        );
      }
      return account.id;
    }

    // Not registered (yet). If the registration was refused, the collection
    // can't be saved either; otherwise it may just not have arrived.
    const refused = await this.prisma.syncLog.findFirst({
      where: {
        idempotencyKey: dto.saverKey,
        entityType: 'saver_registration',
        status: 'REJECTED',
      },
      orderBy: { receivedAt: 'desc' },
      select: { error: true },
    });
    if (refused) {
      throw new BadRequestException(
        `The saver registration was refused (${refused.error ?? 'no reason given'}), so this collection can't be saved. Record it again for the right saver.`,
      );
    }
    throw new RetryLater(
      'The saver registration for this collection has not been synced yet',
    );
  }

  private requireDevice(actor: AuthUser): string {
    if (!actor.deviceId) {
      throw new ForbiddenException(
        'Sync from your registered phone or POS terminal',
      );
    }
    return actor.deviceId;
  }
}

/**
 * Validates a queued record with the same rules as the online endpoint
 * (unknown fields refused). Failures become a 400 the item is rejected with.
 */
async function validated<T extends object>(
  cls: new () => T,
  data: object,
): Promise<T> {
  const dto = plainToInstance(cls, data);
  const errors = await validate(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  if (errors.length > 0) {
    throw new BadRequestException(errors.flatMap(messagesOf).join('; '));
  }
  return dto;
}

function messagesOf(error: ValidationError): string[] {
  return [
    ...Object.values(error.constraints ?? {}),
    ...(error.children ?? []).flatMap(messagesOf),
  ];
}

/** The message a client would have got for this error. */
function messageOf(e: HttpException): string {
  const body = e.getResponse();
  if (typeof body === 'string') return body;
  const message = (body as { message?: unknown }).message;
  if (Array.isArray(message)) return message.join('; ');
  return typeof message === 'string' ? message : e.message;
}
