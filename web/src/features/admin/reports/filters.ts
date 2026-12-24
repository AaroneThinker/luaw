import { useSearchParams } from 'react-router';
import { useMe } from '@/features/auth/auth';
import type { ReconciliationStatus, ReportFilters } from './api';

/** "Africa/Kampala" as "Kampala". */
export const zoneCity = (timeZone: string) =>
  (timeZone.split('/').pop() ?? timeZone).replace(/_/g, ' ');

export const RECONCILIATION_STATUSES: {
  value: ReconciliationStatus;
  label: string;
}[] = [
  { value: 'SUBMITTED', label: 'To review' },
  { value: 'FLAGGED', label: 'Flagged' },
  { value: 'RECONCILED', label: 'Reconciled' },
];

/** The report filters, read from the link so a report can be shared. */
export function useReportFilters() {
  const me = useMe().data!;
  const isSuper = me.role === 'SUPER_ADMIN';
  const [params, setParams] = useSearchParams();
  const status = RECONCILIATION_STATUSES.find(
    (s) => s.value === params.get('status'),
  )?.value;

  const filters: ReportFilters = {
    from: params.get('from') || undefined,
    to: params.get('to') || undefined,
    currencyCode: params.get('currency') || undefined,
    agentId: (isSuper && params.get('agent')) || undefined,
  };

  const setParam = (name: string, value: string) =>
    setParams((old) => {
      const p = new URLSearchParams(old);
      if (value) p.set(name, value);
      else p.delete(name);
      return p;
    });

  const clear = () =>
    setParams((old) => {
      const p = new URLSearchParams();
      const tab = old.get('tab');
      if (tab) p.set('tab', tab);
      return p;
    });

  return { isSuper, filters, status, params, setParam, clear };
}
