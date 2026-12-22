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
import { useMe } from '@/features/auth/auth';
import { dateTime } from '@/lib/dates';
import { useReversals, type ReversalStatus } from './api';
import { ReversalStatusBadge } from './ReversalStatusBadge';
import { ReverseDialog } from './ReverseDialog';

const FILTERS: { value: ReversalStatus | 'ALL'; label: string }[] = [
  { value: 'PENDING', label: 'Waiting' },
  { value: 'APPROVED', label: 'Reversed' },
  { value: 'REJECTED', label: 'Not approved' },
  { value: 'ALL', label: 'All' },
];

export function ReversalsPage() {
  const me = useMe().data!;
  const isSuper = me.role === 'SUPER_ADMIN';
  const [params, setParams] = useSearchParams();
  const filter =
    FILTERS.find((f) => f.value === params.get('status'))?.value ?? 'PENDING';
  const list = useReversals(filter === 'ALL' ? undefined : filter);
  const rows = list.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Reversals</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            A mistake in a collection or payout is cancelled by a reversal for
            the same amount; nothing is ever changed or deleted.{' '}
            {isSuper
              ? 'Admins’ requests wait here for you. Yours apply at once.'
              : 'You can reverse your own collections and payouts; the Super Admin approves each one.'}
          </p>
        </div>
        <ReverseDialog trigger="Reverse a receipt" />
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

      {list.isPending && <ListSkeleton rows={4} />}
      {list.isError && <LoadError error={list.error} />}
      {list.data &&
        (rows.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              {filter === 'PENDING'
                ? 'No reversals are waiting.'
                : 'No reversals here.'}
            </CardContent>
          </Card>
        ) : (
          <Card className="py-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Reversal</TableHead>
                  <TableHead>Cancels</TableHead>
                  <TableHead>Saver</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Asked</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id} className="relative">
                    <TableCell>
                      <Link
                        to={`/admin/reversals/${r.id}`}
                        className="font-medium after:absolute after:inset-0 hover:underline"
                      >
                        {r.receiptNumber}
                      </Link>
                    </TableCell>
                    <TableCell>
                      {r.reverses?.receiptNumber ?? '—'}
                      <div className="text-xs text-muted-foreground">
                        {r.reverses?.type === 'COLLECTION'
                          ? 'Collection'
                          : 'Payout'}
                      </div>
                    </TableCell>
                    <TableCell>{r.saver.fullName}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {r.currency} {r.amountFormatted}
                    </TableCell>
                    <TableCell>
                      <ReversalStatusBadge status={r.status} />
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {dateTime(r.requestedAt)}
                      {r.requestedBy?.fullName && (
                        <div className="text-xs">
                          by {r.requestedBy.fullName}
                        </div>
                      )}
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
