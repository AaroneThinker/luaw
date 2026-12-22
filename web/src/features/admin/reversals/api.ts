import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { api } from '@/lib/api';

export type ReversalStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export const REVERSAL_STATUS_LABELS: Record<ReversalStatus, string> = {
  PENDING: 'Waiting for the Super Admin',
  APPROVED: 'Reversed',
  REJECTED: 'Not approved',
};

interface Person {
  id: string;
  fullName: string | null;
}

/** GET /reversals/:id */
export interface Reversal {
  id: string;
  /** RV-... */
  receiptNumber: string;
  status: ReversalStatus;
  direction: 'CREDIT' | 'DEBIT';
  currency: string;
  amount: string;
  amountFormatted: string;
  reason: string | null;
  requestedBy: Person | null;
  requestedAt: string;
  reviewedBy: Person | null;
  reviewedAt: string | null;
  /** Why the Super Admin turned it down. */
  reviewNote: string | null;
  /** When it changed the balance; null until approved. */
  effectiveAt: string | null;
  saver: { id: string; fullName: string; customerNumber: string | null };
  accountId: string;
  /** The collection or payout it cancels. */
  reverses: {
    id: string;
    type: 'COLLECTION' | 'WITHDRAWAL' | string;
    receiptNumber: string | null;
    amount: string;
    amountFormatted: string;
    occurredAt: string;
    collectionId: string | null;
    withdrawalId: string | null;
  } | null;
}

/** Collections (RC-) and payouts (WD-), as the API numbers them. */
export const RECEIPT_PATTERN = /^(RC|WD)-\d{8}-[A-Z0-9]{6}$/;

const KEY = ['reversals'] as const;
const PAGE_SIZE = 25;

export function useReversals(status: ReversalStatus | undefined) {
  return useInfiniteQuery({
    queryKey: [...KEY, 'list', status ?? 'ALL'],
    queryFn: async ({ pageParam }) =>
      (
        await api.get<{ items: Reversal[]; nextCursor: string | null }>(
          '/reversals',
          { params: { status, limit: PAGE_SIZE, cursor: pageParam } },
        )
      ).data,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function useReversal(id: string) {
  return useQuery({
    queryKey: [...KEY, 'one', id],
    queryFn: async () => (await api.get<Reversal>(`/reversals/${id}`)).data,
  });
}

/**
 * After a reversal is asked for or decided: the receipts it touches, the
 * savers' balances, cash and the dashboard can all change.
 */
function useChanged() {
  const queryClient = useQueryClient();
  return (r: Reversal) => {
    queryClient.setQueryData([...KEY, 'one', r.id], r);
    for (const key of [
      [...KEY, 'list'],
      ['collections'],
      ['withdrawals'],
      ['savers'],
      ['reports'],
      ['cash-in-hand'],
    ]) {
      void queryClient.invalidateQueries({ queryKey: key });
    }
  };
}

/** An Admin's request waits for the Super Admin; the Super Admin's applies at once. */
export function useRequestReversal() {
  const changed = useChanged();
  return useMutation({
    mutationFn: async (body: { receiptNumber: string; reason: string }) =>
      (await api.post<Reversal>('/reversals', body)).data,
    onSuccess: changed,
  });
}

export function useApproveReversal(id: string) {
  const changed = useChanged();
  return useMutation({
    mutationFn: async () =>
      (await api.post<Reversal>(`/reversals/${id}/approve`)).data,
    onSuccess: changed,
  });
}

export function useRejectReversal(id: string) {
  const changed = useChanged();
  return useMutation({
    mutationFn: async (reason: string) =>
      (await api.post<Reversal>(`/reversals/${id}/reject`, { reason })).data,
    onSuccess: changed,
  });
}
