import { Link, useSearchParams } from 'react-router';
import { ListSkeleton, LoadError } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { dateTime } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { useWithdrawals, type WithdrawalStatus } from './api';
import { StatusBadge } from './StatusBadge';

/** The filters across the top; "ALL" means no status filter. */
const FILTERS: { value: WithdrawalStatus | 'ALL'; label: string }[] = [
  { value: 'PENDING', label: 'To approve' },
  { value: 'APPROVED', label: 'To pay out' },
  { value: 'PAID', label: 'Paid out' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'CANCELLED', label: 'Cancelled' },
  { value: 'ALL', label: 'All' },
];

const EMPTY: Record<WithdrawalStatus | 'ALL', string> = {
  PENDING: 'No withdrawals are waiting for approval.',
  APPROVED: 'No approved withdrawals are waiting to be paid out.',
  PAID: 'No withdrawals have been paid out yet.',
  REJECTED: 'No withdrawals have been rejected.',
  CANCELLED: 'No withdrawals have been cancelled.',
  ALL: 'No withdrawals yet.',
};

export function WithdrawalsPage() {
  const [params, setParams] = useSearchParams();
  const requested = params.get('status');
  const filter = FILTERS.find((f) => f.value === requested)?.value ?? 'PENDING';
  const list = useWithdrawals(filter === 'ALL' ? undefined : filter);
  const rows = list.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Withdrawals</h1>
        <p className="text-sm text-muted-foreground">
          Savers collect their cash at the office. Approve requests, then pay
          them out with the code sent to the saver&apos;s phone.
        </p>
      </div>

      <nav aria-label="Filter by status" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Button
            key={f.value}
            size="sm"
            variant={f.value === filter ? 'default' : 'outline'}
            aria-current={f.value === filter ? 'page' : undefined}
            onClick={() => setParams({ status: f.value })}
          >
            {f.label}
          </Button>
        ))}
      </nav>

      {list.isPending && <ListSkeleton rows={5} />}
      {list.isError && <LoadError error={list.error} />}
      {list.data &&
        (rows.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              {EMPTY[filter]}
            </CardContent>
          </Card>
        ) : (
          <Card className="py-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Saver</TableHead>
                  <TableHead>Account</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Asked</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((w) => (
                  <TableRow key={w.id} className="relative">
                    <TableCell>
                      <Link
                        to={`/admin/withdrawals/${w.id}`}
                        className="font-medium after:absolute after:inset-0 hover:underline"
                      >
                        {w.saver.fullName}
                      </Link>
                      {w.saver.customerNumber && (
                        <div className="text-xs text-muted-foreground">
                          {w.saver.customerNumber}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {w.accountNumber}
                    </TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {w.currency} {w.amountFormatted}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={w.status} />
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {dateTime(w.createdAt)}
                      <div
                        className={cn('text-xs', !w.requestedBy && 'sr-only')}
                      >
                        {w.requestedBy
                          ? `by ${w.requestedBy.fullName} for the saver`
                          : 'by the saver'}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        ))}

      {list.hasNextPage && (
        <div className="flex justify-center">
          <Button
            variant="outline"
            onClick={() => void list.fetchNextPage()}
            disabled={list.isFetchingNextPage}
          >
            {list.isFetchingNextPage ? 'Loading…' : 'Show more'}
          </Button>
        </div>
      )}
    </div>
  );
}
