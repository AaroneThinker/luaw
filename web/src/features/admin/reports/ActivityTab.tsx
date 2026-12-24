import { lazy, Suspense } from 'react';
import { ListSkeleton, LoadError } from '@/components/states';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { shortDay } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { useActivity, type Activity } from './api';
import { useReportFilters } from './filters';
import { ReportFilterBar } from './ReportFilters';

const ActivityChart = lazy(() => import('./ActivityChart'));

const plural = (n: number, one: string, many: string) =>
  `${n.toLocaleString('en')} ${n === 1 ? one : many}`;

export function ActivityTab() {
  const { isSuper, filters } = useReportFilters();
  const report = useActivity(filters);

  return (
    <div className="space-y-6">
      <ReportFilterBar range={report.data} maxDays={366} />
      <p className="text-sm text-muted-foreground">
        {isSuper
          ? 'Cash collected from savers and withdrawals paid out, per day.'
          : 'The cash you collected and the withdrawals you paid out, per day.'}{' '}
        Rejected collections are left out; ones waiting for approval are
        counted, and shown on their own.
      </p>
      {report.isPending ? (
        <ListSkeleton rows={6} />
      ) : report.isError ? (
        <LoadError error={report.error} />
      ) : report.data.currencies.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No collections or payouts in these days.
        </p>
      ) : (
        report.data.currencies.map((series) => (
          <CurrencyActivity key={series.currency} series={series} />
        ))
      )}
    </div>
  );
}

function CurrencyActivity({
  series,
}: {
  series: Activity['currencies'][number];
}) {
  const { currency, totals } = series;
  // Newest first, and only the days something happened.
  const days = series.days
    .filter((d) => d.collectionsCount > 0 || d.withdrawalsCount > 0)
    .reverse();
  const net = Number(totals.net);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{currency}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        <dl className="grid gap-4 sm:grid-cols-3">
          <Stat
            label="Collected"
            value={`${currency} ${totals.collectionsFormatted}`}
            note={
              plural(totals.collectionsCount, 'collection', 'collections') +
              (Number(totals.pendingCollections) > 0
                ? `, ${currency} ${totals.pendingCollectionsFormatted} waiting for approval`
                : '')
            }
          />
          <Stat
            label="Paid out"
            value={`${currency} ${totals.withdrawalsFormatted}`}
            note={plural(totals.withdrawalsCount, 'withdrawal', 'withdrawals')}
          />
          <Stat
            label="Net cash in"
            value={`${currency} ${totals.netFormatted}`}
            note="Collected less paid out"
            className={net < 0 ? 'text-destructive' : undefined}
          />
        </dl>

        {days.length > 0 && (
          <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <ActivityChart series={series} />
          </Suspense>
        )}

        {days.length > 0 && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Day</TableHead>
                <TableHead className="text-right">Collections</TableHead>
                <TableHead className="text-right">Collected</TableHead>
                <TableHead className="text-right">Withdrawals</TableHead>
                <TableHead className="text-right">Paid out</TableHead>
                <TableHead className="text-right">Net</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {days.map((d) => (
                <TableRow key={d.date}>
                  <TableCell className="font-medium">
                    {shortDay(d.date)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {d.collectionsCount}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {d.collectionsFormatted}
                    {Number(d.pendingCollections) > 0 && (
                      <div className="text-xs text-muted-foreground">
                        {d.pendingCollectionsFormatted} waiting
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {d.withdrawalsCount}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {d.withdrawalsFormatted}
                  </TableCell>
                  <TableCell
                    className={cn(
                      'text-right font-medium tabular-nums',
                      Number(d.net) < 0 && 'text-destructive',
                    )}
                  >
                    {d.netFormatted}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        <p className="text-xs text-muted-foreground">
          {days.length === 0
            ? 'Nothing happened in these days.'
            : `Days with nothing collected or paid out are left out (${plural(series.days.length - days.length, 'day', 'days')}).`}
        </p>
      </CardContent>
    </Card>
  );
}

export function Stat({
  label,
  value,
  note,
  className,
}: {
  label: string;
  value: string;
  note?: string;
  className?: string;
}) {
  return (
    <div className="rounded-lg border p-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          'mt-1 text-xl font-semibold tracking-tight tabular-nums',
          className,
        )}
      >
        {value}
      </dd>
      {note && <dd className="mt-1 text-xs text-muted-foreground">{note}</dd>}
    </div>
  );
}
