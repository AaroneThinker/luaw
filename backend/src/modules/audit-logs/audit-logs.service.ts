import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { AuditLogQueryDto } from './dto/audit-log-query.dto.js';

export interface AuditEntry {
  actorId?: string | null;
  action: string;
  entityType?: string;
  entityId?: string;
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
  ipAddress?: string;
  deviceId?: string;
  latitude?: string;
  longitude?: string;
}

/** Writes the audit trail: who did what, when, on which device and where. */
@Injectable()
export class AuditLogsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Pass `tx` to write the log inside the same database transaction as the change. */
  async record(entry: AuditEntry, tx: Prisma.TransactionClient = this.prisma) {
    await tx.auditLog.create({ data: entry });
  }

  /**
   * The audit trail for the Super Admin, newest first. Pages with a cursor:
   * pass the last page's `nextCursor`. An action ending in a dot
   * ("withdrawal.") matches every action that starts with it.
   */
  async list(query: AuditLogQueryDto) {
    const action = query.action?.endsWith('.')
      ? { startsWith: query.action }
      : query.action;
    const rows = await this.prisma.auditLog.findMany({
      where: {
        actorId: query.actorId,
        action,
        entityType: query.entityType,
        entityId: query.entityId,
        createdAt:
          query.from || query.to
            ? {
                ...(query.from ? { gte: new Date(query.from) } : {}),
                ...(query.to ? { lt: new Date(query.to) } : {}),
              }
            : undefined,
        ...(query.cursor ? { id: { lt: BigInt(query.cursor) } } : {}),
      },
      orderBy: { id: 'desc' },
      take: query.limit + 1,
      include: {
        actor: { select: { id: true, fullName: true, role: true } },
      },
    });

    const hasMore = rows.length > query.limit;
    const items = hasMore ? rows.slice(0, query.limit) : rows;
    return {
      // Ids are BIGINT; JSON numbers can't hold all of them.
      nextCursor: hasMore ? items[items.length - 1].id.toString() : null,
      items: items.map((r) => ({
        id: r.id.toString(),
        createdAt: r.createdAt,
        actor: r.actor,
        action: r.action,
        entityType: r.entityType,
        entityId: r.entityId,
        before: r.before,
        after: r.after,
        ipAddress: r.ipAddress,
        deviceId: r.deviceId,
        latitude: r.latitude?.toString() ?? null,
        longitude: r.longitude?.toString() ?? null,
      })),
    };
  }
}
