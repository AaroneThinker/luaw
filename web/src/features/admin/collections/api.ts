import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { api } from '@/lib/api';

/** The ledger entry's status: PENDING means held above the limits. */
export type CollectionStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export const COLLECTION_STATUS_LABELS: Record<CollectionStatus, string> = {
  PENDING: 'Waiting for approval',
  APPROVED: 'Counted',
  REJECTED: 'Rejected',
};

/** A collection receipt (GET /collections/:id). */
export interface Collection {
  id: string;
  receiptNumber: string | null;
  status: CollectionStatus | null;
  /** Why it is waiting, e.g. above the daily limit. */
  note: string | null;
  rejectionReason: string | null;
  reversal: { id: string; status: string; receiptNumber: string } | null;
  currency: string;
  amount: string;
  amountFormatted: string;
  /** The balance printed on the receipt, not today's. */
  balanceAfter: string;
  balanceAfterFormatted: string;
  saver: { id: string; fullName: string; customerNumber: string | null };
  accountNumber: string;
  agent: { id: string; fullName: string };
  collectedAt: string;
  syncedAt: string | null;
  deviceId: string | null;
  latitude: string | null;
  longitude: string | null;
}

export interface CollectionFilters {
  status?: CollectionStatus;
  agentId?: string;
  /** ISO times: on or after `from`, before `to`. */
  from?: string;
  to?: string;
}

/** GET /collections/limits */
export interface CollectionLimit {
  id: string;
  currency: string;
  /** null: the default for every Admin. */
  agentId: string | null;
  perTxnMax: string;
  perTxnMaxFormatted: string;
  perDayMax: string;
  perDayMaxFormatted: string;
  updatedAt: string;
}

/** A row of GET /users (staff). */
export interface StaffMember {
  id: string;
  role: 'SUPER_ADMIN' | 'ADMIN';
  status: string;
  fullName: string;
  username: string;
}

const KEY = ['collections'] as const;
const PAGE_SIZE = 25;

export function useCollections(filters: CollectionFilters) {
  return useInfiniteQuery({
    queryKey: [...KEY, 'list', filters],
    queryFn: async ({ pageParam }) =>
      (
        await api.get<{ items: Collection[]; nextCursor: string | null }>(
          '/collections',
          { params: { ...filters, limit: PAGE_SIZE, cursor: pageParam } },
        )
      ).data,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function useCollection(id: string) {
  return useQuery({
    queryKey: [...KEY, 'one', id],
    queryFn: async () => (await api.get<Collection>(`/collections/${id}`)).data,
  });
}

function useReviewed() {
  const queryClient = useQueryClient();
  return (c: Collection) => {
    queryClient.setQueryData([...KEY, 'one', c.id], c);
    void queryClient.invalidateQueries({ queryKey: [...KEY, 'list'] });
    void queryClient.invalidateQueries({ queryKey: ['reports'] });
  };
}

/** Super Admin: count a collection held above the limits. The saver gets an SMS. */
export function useApproveCollection(id: string) {
  const reviewed = useReviewed();
  return useMutation({
    mutationFn: async () =>
      (await api.post<Collection>(`/collections/${id}/approve`)).data,
    onSuccess: reviewed,
  });
}

/** Super Admin: it never counts; the saver gets an SMS with the reason. */
export function useRejectCollection(id: string) {
  const reviewed = useReviewed();
  return useMutation({
    mutationFn: async (reason: string) =>
      (await api.post<Collection>(`/collections/${id}/reject`, { reason }))
        .data,
    onSuccess: reviewed,
  });
}

export function useLimits() {
  return useQuery({
    queryKey: [...KEY, 'limits'],
    queryFn: async () =>
      (await api.get<CollectionLimit[]>('/collections/limits')).data,
  });
}

export interface NewLimit {
  currencyCode: string;
  agentId?: string;
  perTxnMax: string;
  perDayMax: string;
}

/** Super Admin: set a currency's limits, as the default or for one Admin. */
export function useSetLimit() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: NewLimit) =>
      (await api.put<CollectionLimit[]>('/collections/limits', body)).data,
    onSuccess: (limits) => queryClient.setQueryData([...KEY, 'limits'], limits),
  });
}

/** Super Admin: the Admins, A to Z, for filters and per-Admin limits. */
export function useAdmins(enabled: boolean) {
  return useQuery({
    queryKey: ['users', 'admins'],
    queryFn: async () =>
      (
        await api.get<{ items: StaffMember[]; nextCursor: string | null }>(
          '/users',
          { params: { role: 'ADMIN', limit: 100 } },
        )
      ).data.items,
    enabled,
    staleTime: 5 * 60_000,
  });
}

/**
 * The API stamps every collection with when it arrived. Arriving more than
 * two minutes after it was recorded means the phone had no signal and sent
 * it later; online ones arrive within seconds.
 */
export function sentLater(collectedAt: string, syncedAt: string | null) {
  if (!syncedAt) return false;
  return Date.parse(syncedAt) - Date.parse(collectedAt) > 2 * 60_000;
}
