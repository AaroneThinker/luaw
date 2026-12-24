import { useSearchParams } from 'react-router';
import { ListSkeleton, LoadError } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { dayWithYear } from '@/lib/dates';
import { useSavingsAt } from './api';
import { zoneCity } from './filters';
import { Stat } from './ActivityTab';

/** Super Admin: savings per currency, now or at the end of a past day. */
export function SavingsTab() {
  const [params, setParams] = useSearchParams();
  const date = params.get('date') ?? '';
  const report = useSavingsAt(date);

  const setDate = (value: string) =>
    setParams((old) => {
      const p = new URLSearchParams(old);
      if (value) p.set('date', value);
      else p.delete('date');
      return p;
    });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="savings-date">As at the end of</Label>
          <Input
            id="savings-date"
            type="date"
            className="w-44"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
        {date && (
          <Button variant="ghost" size="sm" onClick={() => setDate('')}>
            Show now
          </Button>
        )}
      </div>
      {report.isPending ? (
        <ListSkeleton rows={4} />
      ) : report.isError ? (
        <LoadError error={report.error} />
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {report.data.asOf
              ? `Balances at the end of ${dayWithYear(report.data.asOf)}, ${zoneCity(report.data.timeZone)} time. What savers had asked to withdraw is only known for now, and savers are counted as they are now.`
              : 'Balances now. Asked to withdraw is still part of the savings until it is paid out; so is the cash Admins hold.'}{' '}
            Only approved entries count; nothing waiting for approval does.
          </p>
          <Card className="py-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Currency</TableHead>
                  <TableHead className="text-right">Savings</TableHead>
                  <TableHead className="text-right">
                    Asked to withdraw
                  </TableHead>
                  <TableHead className="text-right">Cash with Admins</TableHead>
                  <TableHead className="text-right">Accounts</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.data.currencies.map((c) => (
                  <TableRow key={c.currency}>
                    <TableCell>
                      <span className="font-medium">{c.currency}</span>
                      <span className="ml-2 text-muted-foreground">
                        {c.name}
                      </span>
                    </TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">
                      {c.balanceFormatted}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {c.heldForWithdrawalsFormatted ?? '—'}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {c.cashWithAdminsFormatted}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {c.accounts.ACTIVE.toLocaleString('en')} active
                      {(c.accounts.FROZEN > 0 || c.accounts.CLOSED > 0) && (
                        <div className="text-xs text-muted-foreground">
                          {c.accounts.FROZEN} frozen, {c.accounts.CLOSED} closed
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
          <dl className="grid gap-4 sm:grid-cols-4">
            <Stat
              label="Active savers"
              value={report.data.savers.ACTIVE.toLocaleString('en')}
            />
            <Stat
              label="Waiting for approval"
              value={report.data.savers.PENDING.toLocaleString('en')}
            />
            <Stat
              label="Suspended"
              value={report.data.savers.SUSPENDED.toLocaleString('en')}
            />
            <Stat
              label="Deactivated"
              value={report.data.savers.DEACTIVATED.toLocaleString('en')}
            />
          </dl>
        </>
      )}
    </div>
  );
}
