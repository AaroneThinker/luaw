import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

/** One row of GET /audit-logs. */
export interface AuditEntry {
  /** A big number, as text. */
  id: string;
  createdAt: string;
  /** Null when nobody was signed in, e.g. a failed sign-in or the system. */
  actor: {
    id: string;
    fullName: string;
    role: 'SUPER_ADMIN' | 'ADMIN' | 'SAVER';
  } | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  before: unknown;
  after: unknown;
  ipAddress: string | null;
  deviceId: string | null;
  latitude: string | null;
  longitude: string | null;
}

/** What GET /audit-logs is asked for. */
export interface AuditQuery {
  actorId?: string;
  /** An exact action, or a prefix ending in a dot. */
  action?: string;
  entityType?: string;
  entityId?: string;
  /** ISO instants: on or after, and before. */
  from?: string;
  to?: string;
}

const PAGE_SIZE = 50;

export function useAuditLog(query: AuditQuery, enabled = true) {
  return useInfiniteQuery({
    enabled,
    queryKey: ['audit-log', query],
    queryFn: async ({ pageParam }) =>
      (
        await api.get<{ items: AuditEntry[]; nextCursor: string | null }>(
          '/audit-logs',
          { params: { ...query, limit: PAGE_SIZE, cursor: pageParam } },
        )
      ).data,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });
}
