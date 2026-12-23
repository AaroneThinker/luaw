import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

/** GET /reports/pending-approvals */
export interface PendingApprovals {
  total: number;
  items: { kind: string; count: number; oldest: string | null }[];
}

/** GET /reports/savings-totals (Super Admin) */
export interface SavingsTotals {
  asOf: string | null;
  timeZone: string;
  savers: {
    PENDING: number;
    ACTIVE: number;
    SUSPENDED: number;
    DEACTIVATED: number;
  };
  currencies: {
    currency: string;
    name: string;
    isActive: boolean;
    accounts: { ACTIVE: number; FROZEN: number; CLOSED: number; total: number };
    balance: string;
    balanceFormatted: string;
    heldForWithdrawals: string | null;
    heldForWithdrawalsFormatted: string | null;
    cashWithAdmins: string;
    cashWithAdminsFormatted: string;
  }[];
}

/** GET /cash-in-hand: an Admin gets only their own rows. */
export interface CashInHandRow {
  agent: { id: string; fullName: string | null };
  currency: string;
  cashInHand: string;
  cashInHandFormatted: string;
  awaitingConfirmation: string;
  awaitingConfirmationFormatted: string;
}

export function usePendingApprovals() {
  return useQuery({
    queryKey: ['reports', 'pending-approvals'],
    queryFn: async () =>
      (await api.get<PendingApprovals>('/reports/pending-approvals')).data,
    refetchInterval: 60_000,
  });
}

export function useSavingsTotals(enabled: boolean) {
  return useQuery({
    queryKey: ['reports', 'savings-totals'],
    queryFn: async () =>
      (await api.get<SavingsTotals>('/reports/savings-totals')).data,
    enabled,
  });
}

export function useMyCashInHand(enabled: boolean) {
  return useQuery({
    queryKey: ['cash-in-hand', 'mine'],
    queryFn: async () => (await api.get<CashInHandRow[]>('/cash-in-hand')).data,
    enabled,
  });
}

/** What each kind of waiting item is called, and where it is handled. */
export const PENDING_KINDS: Record<string, { label: string; to: string }> = {
  saver_registrations: {
    label: 'Saver sign-ups to approve',
    to: '/admin/approvals',
  },
  withdrawals_to_approve: {
    label: 'Withdrawals to approve',
    to: '/admin/withdrawals?status=PENDING',
  },
  withdrawals_to_pay: {
    label: 'Withdrawals to pay out',
    to: '/admin/withdrawals?status=APPROVED',
  },
  collections_above_limit: {
    label: 'Collections above the limit',
    to: '/admin/collections?status=PENDING',
  },
  reversals: { label: 'Reversals to decide', to: '/admin/reversals' },
  handovers_to_confirm: {
    label: 'Cash handovers to confirm',
    to: '/admin/cash?tab=handovers&status=SUBMITTED',
  },
  day_ends_to_review: {
    label: 'End-of-day counts to review',
    to: '/admin/cash?tab=day-end',
  },
};
