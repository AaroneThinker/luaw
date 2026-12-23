import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { api } from '@/lib/api';

interface Agent {
  id: string;
  fullName: string | null;
}

/** GET /cash-in-hand: one Admin and currency. */
export interface CashRow {
  agent: Agent;
  currency: string;
  collected: string;
  collectedFormatted: string;
  handedOver: string;
  handedOverFormatted: string;
  /** Handed over, not yet confirmed by the Super Admin. */
  awaitingConfirmation: string;
  awaitingConfirmationFormatted: string;
  collectionsReversed: string;
  collectionsReversedFormatted: string;
  cashInHand: string;
  cashInHandFormatted: string;
}

export type HandoverStatus = 'SUBMITTED' | 'CONFIRMED' | 'FLAGGED';

export const HANDOVER_STATUS_LABELS: Record<HandoverStatus, string> = {
  SUBMITTED: 'Waiting for confirmation',
  CONFIRMED: 'Confirmed',
  FLAGGED: 'Flagged',
};

export interface BankAccount {
  id: string;
  currencyCode: string;
  bankName: string;
  branch: string | null;
  accountName: string;
  accountNumber: string;
  isActive: boolean;
}

export interface Handover {
  id: string;
  status: HandoverStatus;
  agent: { id: string; fullName: string };
  currency: string;
  amount: string;
  amountFormatted: string;
  method: 'CASH' | 'BANK';
  bankAccount: {
    id: string;
    bankName: string;
    branch: string | null;
    accountNumber: string;
  } | null;
  /** Deposit slip number for BANK. */
  reference: string | null;
  handedOverAt: string;
  reviewedAt: string | null;
  /** The Super Admin's note when confirming or flagging. */
  note: string | null;
  createdAt: string;
}

export type DayEndStatus =
  'NOT_SUBMITTED' | 'OPEN' | 'SUBMITTED' | 'RECONCILED' | 'FLAGGED';

export const DAY_END_STATUS_LABELS: Record<DayEndStatus, string> = {
  NOT_SUBMITTED: 'Not declared',
  OPEN: 'Not declared',
  SUBMITTED: 'Declared',
  RECONCILED: 'Reconciled',
  FLAGGED: 'Flagged',
};

/** GET /day-end: one Admin and currency for the day. */
export interface DayEndRow {
  summaryId: string | null;
  agent: Agent;
  currency: string;
  status: DayEndStatus;
  collected: string;
  collectedFormatted: string;
  handedOver: string;
  handedOverFormatted: string;
  collectionsReversed: string;
  collectionsReversedFormatted: string;
  /** What the records say they should hold at the end of the day. */
  expected: string;
  expectedFormatted: string;
  declared: string | null;
  declaredFormatted: string | null;
  /** declared - expected; negative is a shortage. */
  difference: string | null;
  differenceFormatted: string | null;
  /** `expected` moved after they declared, e.g. a late sync. */
  changedSinceSubmitted: boolean;
  agentNote: string | null;
  submittedAt: string | null;
  reviewNote: string | null;
  reviewedAt: string | null;
}

export interface DayEnd {
  /** YYYY-MM-DD, in `timeZone`. */
  date: string;
  timeZone: string;
  rows: DayEndRow[];
}

const PAGE_SIZE = 25;

/**
 * Everything a handover or day-end change can move. `keepDay` names a day
 * whose fresh answer is already saved, so it is not loaded again.
 */
function useCashChanged() {
  const queryClient = useQueryClient();
  return (keepDay?: string) => {
    for (const key of [['cash-in-hand'], ['cash-handovers'], ['reports']]) {
      void queryClient.invalidateQueries({ queryKey: key });
    }
    void queryClient.invalidateQueries({
      queryKey: ['day-end'],
      predicate: (query) => query.queryKey[1] !== keepDay,
    });
  };
}

export function useCashInHand() {
  return useQuery({
    queryKey: ['cash-in-hand', 'all'],
    queryFn: async () => (await api.get<CashRow[]>('/cash-in-hand')).data,
  });
}

export function useHandovers(status: HandoverStatus | undefined) {
  return useInfiniteQuery({
    queryKey: ['cash-handovers', 'list', status ?? 'ALL'],
    queryFn: async ({ pageParam }) =>
      (
        await api.get<{ items: Handover[]; nextCursor: string | null }>(
          '/cash-handovers',
          { params: { status, limit: PAGE_SIZE, cursor: pageParam } },
        )
      ).data,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function useBankAccounts(currency: string, enabled: boolean) {
  return useQuery({
    queryKey: ['bank-accounts', currency],
    queryFn: async () =>
      (
        await api.get<BankAccount[]>('/bank-accounts', {
          params: { currency },
        })
      ).data,
    enabled: enabled && !!currency,
  });
}

export interface NewHandover {
  idempotencyKey: string;
  currencyCode: string;
  amount: string;
  method: 'CASH' | 'BANK';
  bankAccountId?: string;
  reference?: string;
  handedOverAt: string;
}

export function useRecordHandover() {
  const changed = useCashChanged();
  return useMutation({
    mutationFn: async (body: NewHandover) =>
      (await api.post<Handover>('/cash-handovers', body)).data,
    onSuccess: () => changed(),
  });
}

export function useConfirmHandover() {
  const changed = useCashChanged();
  return useMutation({
    mutationFn: async (id: string) =>
      (await api.post<Handover>(`/cash-handovers/${id}/confirm`, {})).data,
    onSuccess: () => changed(),
  });
}

export function useFlagHandover() {
  const changed = useCashChanged();
  return useMutation({
    mutationFn: async ({ id, note }: { id: string; note: string }) =>
      (await api.post<Handover>(`/cash-handovers/${id}/flag`, { note })).data,
    onSuccess: () => changed(),
  });
}

/** `date` empty: today, as the server counts days. */
export function useDayEnd(date: string) {
  return useQuery({
    queryKey: ['day-end', date || 'today'],
    queryFn: async () =>
      (
        await api.get<DayEnd>('/day-end', {
          params: { date: date || undefined },
        })
      ).data,
  });
}

/** Saves the answer for the day it was for, and refreshes the rest. */
function useDayEndChanged() {
  const queryClient = useQueryClient();
  const changed = useCashChanged();
  return (day: DayEnd) => {
    queryClient.setQueryData(['day-end', day.date], day);
    changed(day.date);
  };
}

export function useDeclareDayEnd() {
  const done = useDayEndChanged();
  return useMutation({
    mutationFn: async (body: {
      date: string;
      declared: { currencyCode: string; amount: string }[];
      note?: string;
    }) => (await api.post<DayEnd>('/day-end', body)).data,
    onSuccess: done,
  });
}

export function useReconcileDayEnd() {
  // The answer holds only that Admin's rows, so reload the whole day.
  const changed = useCashChanged();
  return useMutation({
    mutationFn: async (summaryId: string) =>
      (await api.post<DayEnd>(`/day-end/${summaryId}/reconcile`, {})).data,
    onSuccess: () => changed(),
  });
}

export function useFlagDayEnd() {
  // The answer holds only that Admin's rows, so reload the whole day.
  const changed = useCashChanged();
  return useMutation({
    mutationFn: async ({ id, note }: { id: string; note: string }) =>
      (await api.post<DayEnd>(`/day-end/${id}/flag`, { note })).data,
    onSuccess: () => changed(),
  });
}
