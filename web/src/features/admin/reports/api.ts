import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { DayEndStatus } from '@/features/admin/cash-reconciliation/api';
import type { SavingsTotals } from '@/features/admin/dashboard/api';
import { api } from '@/lib/api';

const KEY = ['reports'] as const;

/** The filters every report takes. Left out, the API picks the last 30 days. */
export interface ReportFilters {
  from?: string;
  to?: string;
  currencyCode?: string;
  /** Super Admin only: one Admin. */
  agentId?: string;
}

interface Range {
  from: string;
  to: string;
  timeZone: string;
}

interface Person {
  id: string;
  fullName: string | null;
}

/** One day, or the total, of GET /reports/activity. */
export interface ActivityFigures {
  collectionsCount: number;
  withdrawalsCount: number;
  collections: string;
  collectionsFormatted: string;
  pendingCollections: string;
  pendingCollectionsFormatted: string;
  withdrawals: string;
  withdrawalsFormatted: string;
  /** Collections less withdrawals paid out. */
  net: string;
  netFormatted: string;
}

/** GET /reports/activity */
export interface Activity extends Range {
  agentId: string | null;
  currencies: {
    currency: string;
    totals: ActivityFigures;
    days: (ActivityFigures & { date: string })[];
  }[];
}

export interface AgentFigures {
  currency: string;
  collectionsCount: number;
  withdrawalsPaidCount: number;
  collections: string;
  collectionsFormatted: string;
  pendingCollections: string;
  pendingCollectionsFormatted: string;
  withdrawalsPaid: string;
  withdrawalsPaidFormatted: string;
  /** Now, not at the end of the range. */
  cashInHand: string;
  cashInHandFormatted: string;
}

/** GET /reports/agents (Super Admin) */
export interface AgentsReport extends Range {
  agents: {
    agent: Person & { username: string; status: string };
    currencies: (AgentFigures & { saversServed: number })[];
  }[];
  totals: AgentFigures[];
}

/** GET /reports/reconciliation */
export interface Reconciliation extends Range {
  agentId: string | null;
  totals: {
    agent: Person;
    currency: string;
    daysDeclared: number;
    daysShort: number;
    daysOver: number;
    awaitingReview: number;
    flagged: number;
    reconciled: number;
    shortage: string;
    shortageFormatted: string;
    overage: string;
    overageFormatted: string;
    /** Overage less shortage: below 0, cash is missing overall. */
    net: string;
    netFormatted: string;
  }[];
  days: {
    summaryId: string;
    date: string;
    agent: Person;
    currency: string;
    status: DayEndStatus;
    expected: string;
    expectedFormatted: string;
    declared: string | null;
    declaredFormatted: string | null;
    difference: string | null;
    differenceFormatted: string | null;
    agentNote: string | null;
    reviewNote: string | null;
  }[];
  flaggedHandovers: {
    id: string;
    agent: Person;
    currency: string;
    amount: string;
    amountFormatted: string;
    method: 'CASH' | 'BANK';
    reference: string | null;
    note: string | null;
    handedOverAt: string;
  }[];
}

export type ReconciliationStatus = 'SUBMITTED' | 'RECONCILED' | 'FLAGGED';

export interface MapPoint {
  id: string;
  receiptNumber: string | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | null;
  currency: string;
  amount: string;
  amountFormatted: string;
  collectedAt: string;
  latitude: number;
  longitude: number;
  saver: {
    id: string;
    fullName: string;
    customerNumber: string | null;
    area: string | null;
  };
  agent: Person;
}

/** GET /reports/collection-map */
export interface CollectionMap extends Range {
  agentId: string | null;
  /** More collections than asked for: only the newest are here. */
  truncated: boolean;
  points: MapPoint[];
}

/** GET /reports/accounts/:accountId/statement */
export interface Statement {
  organisation: string;
  month: string;
  from: string;
  to: string;
  timeZone: string;
  /** The month is still running: the closing balance is "so far". */
  partial: boolean;
  generatedAt: string;
  saver: {
    id: string;
    fullName: string;
    customerNumber: string | null;
    phone: string;
  };
  account: {
    id: string;
    accountNumber: string;
    currency: string;
    currencyName: string;
    status: string;
  };
  openingBalanceFormatted: string;
  moneyInFormatted: string;
  moneyOutFormatted: string;
  closingBalanceFormatted: string;
  lines: {
    date: string;
    time: string;
    receiptNumber: string;
    type: 'COLLECTION' | 'WITHDRAWAL' | 'REVERSAL';
    description: string;
    moneyInFormatted: string | null;
    moneyOutFormatted: string | null;
    balanceFormatted: string;
  }[];
}

/** Drops empty filters so they aren't sent. */
function params<T extends object>(filters: T) {
  return Object.fromEntries(
    Object.entries(filters).filter(([, v]) => v !== undefined && v !== ''),
  );
}

function useReport<T>(path: string, filters: object, enabled = true) {
  return useQuery({
    queryKey: [...KEY, path, params(filters)],
    queryFn: async () =>
      (await api.get<T>(`/reports/${path}`, { params: params(filters) })).data,
    // Keep the figures on screen while new filters load.
    placeholderData: keepPreviousData,
    enabled,
  });
}

export const useActivity = (filters: ReportFilters) =>
  useReport<Activity>('activity', filters);

export const useAgentsReport = (filters: ReportFilters) =>
  useReport<AgentsReport>('agents', { ...filters, agentId: undefined });

export const useReconciliation = (
  filters: ReportFilters & { status?: ReconciliationStatus },
) => useReport<Reconciliation>('reconciliation', filters);

export const useCollectionMap = (filters: ReportFilters) =>
  useReport<CollectionMap>('collection-map', { ...filters, limit: 1000 });

/** Super Admin: savings as at the end of a day, or now. */
export const useSavingsAt = (date: string) =>
  useReport<SavingsTotals>('savings-totals', { date });

/** Staff read any account's statement; a saver reads their own under /me. */
const statementPath = (accountId: string, mine: boolean) =>
  `/reports${mine ? '/me' : ''}/accounts/${accountId}/statement`;

export function useStatement(accountId: string, month: string, mine = false) {
  return useQuery({
    queryKey: [
      ...(mine ? ['my'] : KEY),
      'statement',
      accountId,
      month || 'now',
    ],
    queryFn: async () =>
      (
        await api.get<Statement>(statementPath(accountId, mine), {
          params: params({ month }),
        })
      ).data,
    placeholderData: keepPreviousData,
  });
}

/**
 * Fetches the statement PDF with the token and saves it. The error comes
 * back as a Blob too, so its message is read out of it.
 */
export async function downloadStatementPdf(
  accountId: string,
  month: string,
  filename: string,
  mine = false,
) {
  let blob: Blob;
  try {
    blob = (
      await api.get<Blob>(`${statementPath(accountId, mine)}/pdf`, {
        params: params({ month }),
        responseType: 'blob',
      })
    ).data;
  } catch (error) {
    // Turn the JSON error back into data, so errorMessage can read it.
    const response = (error as { response?: { data?: unknown } }).response;
    if (response?.data instanceof Blob) {
      try {
        response.data = JSON.parse(await response.data.text());
      } catch {
        // Not JSON: keep the generic message.
      }
    }
    throw error;
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
