import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { api } from '@/lib/api';

export type WithdrawalStatus =
  'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'PAID';

interface Person {
  id: string;
  fullName: string;
}

/** One withdrawal as staff see it (GET /withdrawals/:id). */
export interface Withdrawal {
  id: string;
  status: WithdrawalStatus;
  saver: {
    id: string;
    fullName: string;
    phone: string;
    customerNumber: string | null;
  };
  accountId: string;
  accountNumber: string;
  currency: string;
  amount: string;
  amountFormatted: string;
  note: string | null;
  /** Staff who asked for the saver; null when the saver asked from the app. */
  requestedBy: Person | null;
  createdAt: string;
  reviewedBy: Person | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
  cancelledAt: string | null;
  payout: {
    receiptNumber: string | null;
    reversal: { id: string; status: string; receiptNumber: string } | null;
    paidOutBy: Person | null;
    paidOutAt: string | null;
    balanceAfter: string | null;
    balanceAfterFormatted: string | null;
    confirmedWithCode: boolean;
    codeSkippedReason: string | null;
  } | null;
}

export interface WithdrawalPage {
  items: Withdrawal[];
  nextCursor: string | null;
}

/** What each status is called on screen. */
export const STATUS_LABELS: Record<WithdrawalStatus, string> = {
  PENDING: 'Waiting for approval',
  APPROVED: 'Approved, to pay out',
  PAID: 'Paid out',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled by saver',
};

const KEY = ['withdrawals'] as const;
const PAGE_SIZE = 25;

export function useWithdrawals(status: WithdrawalStatus | undefined) {
  return useInfiniteQuery({
    queryKey: [...KEY, 'list', status ?? 'ALL'],
    queryFn: async ({ pageParam }) =>
      (
        await api.get<WithdrawalPage>('/withdrawals', {
          params: { status, limit: PAGE_SIZE, cursor: pageParam },
        })
      ).data,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function useWithdrawal(id: string) {
  return useQuery({
    queryKey: [...KEY, 'one', id],
    queryFn: async () => (await api.get<Withdrawal>(`/withdrawals/${id}`)).data,
  });
}

/** After any change: refresh the lists, this request and the dashboard count. */
function useRefresh() {
  const queryClient = useQueryClient();
  return (updated?: Withdrawal) => {
    // The API answers with the updated request, so only the lists reload.
    if (updated) queryClient.setQueryData([...KEY, 'one', updated.id], updated);
    void queryClient.invalidateQueries({ queryKey: [...KEY, 'list'] });
    void queryClient.invalidateQueries({
      queryKey: ['reports', 'pending-approvals'],
    });
  };
}

export function useApprove(id: string) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async () =>
      (await api.post<Withdrawal>(`/withdrawals/${id}/approve`)).data,
    onSuccess: refresh,
  });
}

export function useReject(id: string) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async (reason: string) =>
      (await api.post<Withdrawal>(`/withdrawals/${id}/reject`, { reason }))
        .data,
    onSuccess: refresh,
  });
}

/** Texts the saver a code to collect this request; valid for 10 minutes. */
export function useSendPayoutCode(id: string) {
  return useMutation({
    mutationFn: async () =>
      (
        await api.post<{ sentTo: string; expiresAt: string }>(
          `/withdrawals/${id}/payout-code`,
        )
      ).data,
  });
}

export type PayOut = { code: string } | { skipCodeReason: string };

export function usePayOut(id: string) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async (body: PayOut) =>
      (await api.post<Withdrawal>(`/withdrawals/${id}/pay`, body)).data,
    onSuccess: refresh,
  });
}
