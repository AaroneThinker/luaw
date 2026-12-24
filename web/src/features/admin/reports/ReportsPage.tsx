import { useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { useMe } from '@/features/auth/auth';
import { ActivityTab } from './ActivityTab';
import { AgentsTab } from './AgentsTab';
import { MapTab } from './MapTab';
import { ReconciliationTab } from './ReconciliationTab';
import { SavingsTab } from './SavingsTab';

const TABS = [
  { value: 'activity', label: 'Collections & payouts', superOnly: false },
  { value: 'admins', label: 'By Admin', superOnly: true },
  { value: 'reconciliation', label: 'Reconciliation', superOnly: false },
  { value: 'map', label: 'Collection map', superOnly: false },
  { value: 'savings', label: 'Savings', superOnly: true },
] as const;
type Tab = (typeof TABS)[number]['value'];

/** Filters a tab doesn't take are dropped when switching to it. */
const KEEP: Record<Tab, string[]> = {
  activity: ['from', 'to', 'currency', 'agent'],
  admins: ['from', 'to', 'currency'],
  reconciliation: ['from', 'to', 'currency', 'agent', 'status'],
  map: ['from', 'to', 'currency', 'agent'],
  savings: ['date'],
};

export function ReportsPage() {
  const me = useMe().data!;
  const isSuper = me.role === 'SUPER_ADMIN';
  const [params, setParams] = useSearchParams();
  const tabs = TABS.filter((t) => isSuper || !t.superOnly);
  const tab: Tab =
    tabs.find((t) => t.value === params.get('tab'))?.value ?? 'activity';

  const open = (next: Tab) =>
    setParams((old) => {
      const p = new URLSearchParams({ tab: next });
      for (const name of KEEP[next]) {
        const value = old.get(name);
        if (value) p.set(name, value);
      }
      return p;
    });

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Reports</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          {isSuper
            ? 'Collections, payouts and end-of-day counts for every Admin, where cash was collected, and the savings held. A saver’s monthly statement is on their page, per account.'
            : 'Your collections, payouts and end-of-day counts, and where you collected. A saver’s monthly statement is on their page, per account.'}
        </p>
      </div>

      <nav aria-label="Reports" className="flex flex-wrap gap-2 border-b pb-3">
        {tabs.map((t) => (
          <Button
            key={t.value}
            size="sm"
            variant={t.value === tab ? 'default' : 'ghost'}
            aria-current={t.value === tab ? 'page' : undefined}
            onClick={() => open(t.value)}
          >
            {t.label}
          </Button>
        ))}
      </nav>

      {tab === 'activity' && <ActivityTab />}
      {tab === 'admins' && <AgentsTab />}
      {tab === 'reconciliation' && <ReconciliationTab />}
      {tab === 'map' && <MapTab />}
      {tab === 'savings' && <SavingsTab />}
    </div>
  );
}
