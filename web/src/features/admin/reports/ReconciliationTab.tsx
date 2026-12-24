import { Link } from 'react-router';
import { ListSkeleton, LoadError } from '@/components/states';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { DayEndStatusBadge } from '@/features/admin/cash-reconciliation/DayEndBits';
import {
  differenceClass,
  differenceText,
} from '@/features/admin/cash-reconciliation/difference';
import { dateTime, shortDay } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { useReconciliation, type Reconciliation } from './api';
import { useReportFilters } from './filters';
import { ReportFilterBar } from './ReportFilters';

/** End-of-day shortages and overages, and handovers that were flagged. */
export function ReconciliationTab() {
  const { isSuper, filters, status } = useReportFilters();
  const report = useReconciliation({ ...filters, status });

  return (
    <div className="space-y-6">
      <ReportFilterBar range={report.data} showStatus maxDays={366} />
      {report.isPending ? (
        <ListSkeleton rows={6} />
      ) : report.isError ? (
        <LoadError error={report.error} />
      ) : (
        <>
          <Totals rows={report.data.totals} isSuper={isSuper} />
          <Days rows={report.data.days} isSuper={isSuper} />
          <FlaggedHandovers
            rows={report.data.flaggedHandovers}
            isSuper={isSuper}
          />
        </>
      )}
    </div>
  );
}

function Totals({
  rows,
  isSuper,
}: {
  rows: Reconciliation['totals'];
  isSuper: boolean;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Counts declared</CardTitle>
        <CardDescription>
          {isSuper ? 'Per Admin and currency' : 'Per currency'}: the days
          declared, and how much was short or over in all. Days never declared
          are on the Cash &amp; day end screen.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No counts declared in these days.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                {isSuper && <TableHead>Admin</TableHead>}
                <TableHead>Currency</TableHead>
                <TableHead className="text-right">Days declared</TableHead>
                <TableHead className="text-right">Short</TableHead>
                <TableHead className="text-right">Over</TableHead>
                <TableHead className="text-right">Net</TableHead>
                <TableHead>Review</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={`${r.agent.id}-${r.currency}`}>
                  {isSuper && (
                    <TableCell className="font-medium">
                      {r.agent.fullName ?? '—'}
                    </TableCell>
                  )}
                  <TableCell>{r.currency}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {r.daysDeclared}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {r.daysShort > 0 ? (
                      <span className="text-destructive">
                        {r.shortageFormatted}
                        <span className="block text-xs">
                          {r.daysShort} {r.daysShort === 1 ? 'day' : 'days'}
                        </span>
                      </span>
                    ) : (
                      '—'
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {r.daysOver > 0 ? (
                      <span className="text-amber-700 dark:text-amber-300">
                        {r.overageFormatted}
                        <span className="block text-xs">
                          {r.daysOver} {r.daysOver === 1 ? 'day' : 'days'}
                        </span>
                      </span>
                    ) : (
                      '—'
                    )}
                  </TableCell>
                  <TableCell
                    className={cn(
                      'text-right font-medium tabular-nums',
                      differenceClass(r.net),
                    )}
                  >
                    {differenceText(r.net, r.netFormatted)}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {[
                      r.awaitingReview && `${r.awaitingReview} to review`,
                      r.flagged && `${r.flagged} flagged`,
                      r.reconciled && `${r.reconciled} reconciled`,
                    ]
                      .filter(Boolean)
                      .join(', ') || '—'}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

function Days({
  rows,
  isSuper,
}: {
  rows: Reconciliation['days'];
  isSuper: boolean;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Days that didn&apos;t balance</CardTitle>
        <CardDescription>
          Each count that was short or over, or was flagged. Open a day to
          review it.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Every count in these days balanced.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Day</TableHead>
                {isSuper && <TableHead>Admin</TableHead>}
                <TableHead>Currency</TableHead>
                <TableHead className="text-right">Expected</TableHead>
                <TableHead className="text-right">Declared</TableHead>
                <TableHead className="text-right">Difference</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.summaryId}>
                  <TableCell className="font-medium">
                    <Link
                      to={`/admin/cash?tab=day-end&date=${r.date}`}
                      className="hover:underline"
                    >
                      {shortDay(r.date)}
                    </Link>
                  </TableCell>
                  {isSuper && <TableCell>{r.agent.fullName ?? '—'}</TableCell>}
                  <TableCell>{r.currency}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {r.expectedFormatted}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {r.declaredFormatted ?? '—'}
                  </TableCell>
                  <TableCell
                    className={cn(
                      'text-right font-medium tabular-nums',
                      differenceClass(r.difference),
                    )}
                  >
                    {differenceText(r.difference, r.differenceFormatted)}
                  </TableCell>
                  <TableCell>
                    <DayEndStatusBadge status={r.status} />
                    {r.agentNote && (
                      <div className="mt-1 max-w-56 text-xs text-muted-foreground">
                        Admin: {r.agentNote}
                      </div>
                    )}
                    {r.reviewNote && (
                      <div className="mt-1 max-w-56 text-xs text-muted-foreground">
                        Review: {r.reviewNote}
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

function FlaggedHandovers({
  rows,
  isSuper,
}: {
  rows: Reconciliation['flaggedHandovers'];
  isSuper: boolean;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Flagged handovers</CardTitle>
        <CardDescription>
          Cash handed over that the Super Admin couldn&apos;t confirm.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No handovers flagged in these days.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Handed over</TableHead>
                {isSuper && <TableHead>Admin</TableHead>}
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>How</TableHead>
                <TableHead>Why it was flagged</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((h) => (
                <TableRow key={h.id}>
                  <TableCell>{dateTime(h.handedOverAt)}</TableCell>
                  {isSuper && <TableCell>{h.agent.fullName ?? '—'}</TableCell>}
                  <TableCell className="text-right tabular-nums">
                    {h.currency} {h.amountFormatted}
                  </TableCell>
                  <TableCell>
                    {h.method === 'BANK' ? 'Bank deposit' : 'At the office'}
                    {h.reference && (
                      <div className="text-xs text-muted-foreground">
                        Slip {h.reference}
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="max-w-72 text-sm">
                    {h.note ?? '—'}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
