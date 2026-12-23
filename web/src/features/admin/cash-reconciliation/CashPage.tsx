import { useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { useMe } from '@/features/auth/auth';
import { CashInHandTab } from './CashInHandTab';
import { DayEndTab } from './DayEndTab';
import { HandoversTab } from './HandoversTab';

const TABS = [
  { value: 'held', label: 'Cash in hand' },
  { value: 'handovers', label: 'Handovers' },
  { value: 'day-end', label: 'End of day' },
] as const;
type Tab = (typeof TABS)[number]['value'];

export function CashPage() {
  const me = useMe().data!;
  const isSuper = me.role === 'SUPER_ADMIN';
  const [params, setParams] = useSearchParams();
  const tab: Tab =
    TABS.find((t) => t.value === params.get('tab'))?.value ?? 'held';

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Cash &amp; day end
        </h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          {isSuper
            ? 'The cash each Admin collected and still holds. Confirm the cash they hand over, and review their count at the end of each day.'
            : 'The cash you collected and still hold. Hand it over at the office or bank it, and declare what you hold at the end of each day.'}{' '}
          Withdrawals are paid from office cash, so they don&apos;t change
          anyone&apos;s cash in hand.
        </p>
      </div>

      <nav aria-label="Sections" className="flex flex-wrap gap-2 border-b pb-3">
        {TABS.map((t) => (
          <Button
            key={t.value}
            size="sm"
            variant={t.value === tab ? 'default' : 'ghost'}
            aria-current={t.value === tab ? 'page' : undefined}
            onClick={() => setParams({ tab: t.value })}
          >
            {t.label}
          </Button>
        ))}
      </nav>

      {tab === 'held' && <CashInHandTab isSuper={isSuper} />}
      {tab === 'handovers' && <HandoversTab isSuper={isSuper} />}
      {tab === 'day-end' && <DayEndTab isSuper={isSuper} />}
    </div>
  );
}
