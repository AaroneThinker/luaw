import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { Account } from '../admin/savers/api';
import type { WithdrawalStatus } from '../admin/withdrawals/api';

export type { Account, WithdrawalStatus };

/** Everything here is the signed-in saver's own; the API takes the owner from the token. */
const KEY = ['my'] as const;

/** One line of GET /accounts/me/:accountId/transactions. */
export interface Transaction {
  id: string;
  type: 'COLLECTION' | 'WITHDRAWAL' | 'REVERSAL';
  direction: 'CREDIT' | 'DEBIT';
  amount: string;
  amountFormatted: string;
  /** PENDING: a collection waiting for approval; it isn't in the balance yet. */
  status: 'PENDING' | 'APPROVED';
  receiptNumber: string | null;
  description: string | null;
  occurredAt: string;
}

/** One of GET /withdrawals/me. */
export interface MyWithdrawal {
  id: string;
  status: WithdrawalStatus;
  accountId: string;
  accountNumber: string;
  currency: string;
  amount: string;
  amountFormatted: string;
  note: string | null;
  /** Staff who asked for the saver; null when the saver asked. */
  requestedBy: { id: string; fullName: string } | null;
  createdAt: string;
  reviewedAt: string | null;
  rejectionReason: string | null;
  cancelledAt: string | null;
  payout: {
    receiptNumber: string | null;
    paidOutAt: string | null;
    balanceAfterFormatted: string | null;
  } | null;
}

/** One message of GET /notifications/me. */
export interface Message {
  id: string;
  type: string;
  title: string;
  body: string;
  data: Record<string, unknown> | null;
  readAt: string | null;
  createdAt: string;
}

/** GET /savers/me: the saver's card. `qrCode` only finds them; it moves no money. */
export interface MyCard {
  fullName: string;
  customerNumber: string | null;
  qrCode: string;
}

export function useMyCard() {
  return useQuery({
    queryKey: [...KEY, 'card'],
    queryFn: async () => (await api.get<MyCard>('/savers/me')).data,
    staleTime: Infinity,
  });
}

export function useMyAccounts() {
  return useQuery({
    queryKey: [...KEY, 'accounts'],
    queryFn: async () => (await api.get<Account[]>('/accounts/me')).data,
  });
}

export function useMyTransactions(accountId: string) {
  return useInfiniteQuery({
    queryKey: [...KEY, 'transactions', accountId],
    queryFn: async ({ pageParam }) =>
      (
        await api.get<{
          currency: string;
          items: Transaction[];
          nextCursor: string | null;
        }>(`/accounts/me/${accountId}/transactions`, {
          params: { limit: 25, cursor: pageParam },
        })
      ).data,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/** Decimals per currency, for the amount box. */
export function useDecimalPlaces() {
  const currencies = useQuery({
    queryKey: ['currencies'],
    queryFn: async () =>
      (await api.get<{ code: string; decimalPlaces: number }[]>('/currencies'))
        .data,
    staleTime: 5 * 60_000,
  });
  return (code: string) =>
    currencies.data?.find((c) => c.code === code)?.decimalPlaces;
}

export function useMyWithdrawals() {
  return useInfiniteQuery({
    queryKey: [...KEY, 'withdrawals'],
    queryFn: async ({ pageParam }) =>
      (
        await api.get<{ items: MyWithdrawal[]; nextCursor: string | null }>(
          '/withdrawals/me',
          { params: { limit: 20, cursor: pageParam } },
        )
      ).data,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/** A request holds money back from what is available, so balances reload too. */
function useWithdrawalsChanged() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: [...KEY, 'withdrawals'] });
    void queryClient.invalidateQueries({ queryKey: [...KEY, 'accounts'] });
  };
}

export function useRequestMyWithdrawal() {
  const changed = useWithdrawalsChanged();
  return useMutation({
    mutationFn: async (body: {
      accountId: string;
      amount: string;
      note?: string;
    }) => (await api.post<MyWithdrawal>('/withdrawals/me', body)).data,
    onSuccess: changed,
  });
}

export function useCancelMyWithdrawal() {
  const changed = useWithdrawalsChanged();
  return useMutation({
    mutationFn: async (id: string) =>
      (await api.post<MyWithdrawal>(`/withdrawals/me/${id}/cancel`)).data,
    onSuccess: changed,
  });
}

export function useMessages() {
  return useInfiniteQuery({
    queryKey: [...KEY, 'messages'],
    queryFn: async ({ pageParam }) =>
      (
        await api.get<{
          items: Message[];
          nextCursor: string | null;
          unread: number;
        }>('/notifications/me', { params: { limit: 20, cursor: pageParam } })
      ).data,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/** How many messages are unread, for the menu. Checked every minute. */
export function useUnreadCount() {
  return useQuery({
    queryKey: [...KEY, 'messages', 'unread'],
    queryFn: async () =>
      (
        await api.get<{ unread: number }>('/notifications/me', {
          params: { limit: 1 },
        })
      ).data.unread,
    refetchInterval: 60_000,
  });
}

function useMessagesChanged() {
  const queryClient = useQueryClient();
  return () =>
    void queryClient.invalidateQueries({ queryKey: [...KEY, 'messages'] });
}

export function useMarkRead() {
  const changed = useMessagesChanged();
  return useMutation({
    mutationFn: async (id: string) => {
      await api.post(`/notifications/me/${id}/read`);
    },
    onSuccess: changed,
  });
}

export function useMarkAllRead() {
  const changed = useMessagesChanged();
  return useMutation({
    mutationFn: async () => {
      await api.post('/notifications/me/read-all');
    },
    onSuccess: changed,
  });
}
