import { NativeSelect } from '@/components/native-select';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAdmins } from '@/features/admin/collections/api';
import { useCurrencies } from '@/features/admin/savers/api';
import { dayWithYear } from '@/lib/dates';
import { RECONCILIATION_STATUSES, useReportFilters, zoneCity } from './filters';

/**
 * From, to, currency and (Super Admin) Admin. `range` is what the API used,
 * shown when no dates are picked (the last 30 days).
 */
export function ReportFilterBar({
  range,
  showAgent = true,
  showStatus = false,
  maxDays,
}: {
  range?: { from: string; to: string; timeZone: string };
  showAgent?: boolean;
  showStatus?: boolean;
  /** A note on the longest range the report takes. */
  maxDays?: number;
}) {
  const { isSuper, params, setParam, clear } = useReportFilters();
  const admins = useAdmins(isSuper && showAgent);
  const currencies = useCurrencies();
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const currency = params.get('currency') ?? '';
  const agent = params.get('agent') ?? '';
  const status = params.get('status') ?? '';
  const anySet = from || to || currency || (showAgent && agent) || status;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="report-from">From</Label>
          <Input
            id="report-from"
            type="date"
            className="w-40"
            value={from || range?.from || ''}
            max={to || range?.to || undefined}
            onChange={(e) => setParam('from', e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="report-to">To</Label>
          <Input
            id="report-to"
            type="date"
            className="w-40"
            value={to || range?.to || ''}
            min={from || range?.from || undefined}
            onChange={(e) => setParam('to', e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="report-currency">Currency</Label>
          <NativeSelect
            id="report-currency"
            className="w-36"
            value={currency}
            onChange={(e) => setParam('currency', e.target.value)}
          >
            <option value="">All</option>
            {currencies.data?.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code}
              </option>
            ))}
          </NativeSelect>
        </div>
        {isSuper && showAgent && (
          <div className="space-y-1">
            <Label htmlFor="report-agent">Admin</Label>
            <NativeSelect
              id="report-agent"
              className="w-56"
              value={agent}
              onChange={(e) => setParam('agent', e.target.value)}
            >
              <option value="">Everyone</option>
              {admins.data?.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.fullName}
                </option>
              ))}
            </NativeSelect>
          </div>
        )}
        {showStatus && (
          <div className="space-y-1">
            <Label htmlFor="report-status">Review</Label>
            <NativeSelect
              id="report-status"
              className="w-40"
              value={status}
              onChange={(e) => setParam('status', e.target.value)}
            >
              <option value="">Any</option>
              {RECONCILIATION_STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </NativeSelect>
          </div>
        )}
        {anySet && (
          <Button variant="ghost" size="sm" onClick={clear}>
            Clear filters
          </Button>
        )}
      </div>
      {range && (
        <p className="text-xs text-muted-foreground">
          {dayWithYear(range.from)} to {dayWithYear(range.to)}, business days in{' '}
          {zoneCity(range.timeZone)} time.
          {maxDays && ` Up to ${maxDays} days at a time.`}
        </p>
      )}
    </div>
  );
}
