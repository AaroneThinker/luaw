import { Gauge } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { NativeSelect } from '@/components/native-select';
import { ListSkeleton, LoadError } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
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
import { useMe } from '@/features/auth/auth';
import { dateTime } from '@/lib/dates';
import {
  useAdmins,
  useCollections,
  type CollectionFilters,
  type CollectionStatus,
} from './api';
import { CollectionStatusBadge } from './CollectionStatusBadge';

const FILTERS: { value: CollectionStatus | 'ALL'; label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'PENDING', label: 'Waiting for approval' },
  { value: 'APPROVED', label: 'Counted' },
  { value: 'REJECTED', label: 'Rejected' },
];

/** "2026-12-22" (a date box) -> the start of that day here, as ISO. */
function startOfDay(day: string): string | undefined {
  const [y, m, d] = day.split('-').map(Number);
  if (!y || !m || !d) return undefined;
  return new Date(y, m - 1, d).toISOString();
}

function startOfNextDay(day: string): string | undefined {
  const [y, m, d] = day.split('-').map(Number);
  if (!y || !m || !d) return undefined;
  return new Date(y, m - 1, d + 1).toISOString();
}

export function CollectionsPage() {
  const me = useMe().data!;
  const isSuper = me.role === 'SUPER_ADMIN';
  const [params, setParams] = useSearchParams();
  const status =
    FILTERS.find((f) => f.value === params.get('status'))?.value ?? 'ALL';
  const agentId = isSuper ? (params.get('agent') ?? '') : '';
  const fromDay = params.get('from') ?? '';
  const toDay = params.get('to') ?? '';
  const admins = useAdmins(isSuper);

  const filters: CollectionFilters = {
    status: status === 'ALL' ? undefined : status,
    agentId: agentId || undefined,
    from: fromDay ? startOfDay(fromDay) : undefined,
    to: toDay ? startOfNextDay(toDay) : undefined,
  };
  const list = useCollections(filters);
  const rows = list.data?.pages.flatMap((p) => p.items) ?? [];

  const setParam = (name: string, value: string) =>
    setParams((old) => {
      const p = new URLSearchParams(old);
      if (value) p.set(name, value);
      else p.delete(name);
      return p;
    });

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Collections</h1>
          <p className="text-sm text-muted-foreground">
            {isSuper
              ? 'Cash collected from savers by every Admin. Collections above the limits wait for you to approve them.'
              : 'Cash you collected from savers. Collections above your limits wait for the Super Admin.'}
          </p>
        </div>
        <Button variant="outline" asChild>
          <Link to="/admin/collections/limits">
            <Gauge aria-hidden />
            Limits
          </Link>
        </Button>
      </div>

      <div className="space-y-3">
        <nav aria-label="Filter by status" className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <Button
              key={f.value}
              size="sm"
              variant={f.value === status ? 'default' : 'outline'}
              aria-current={f.value === status ? 'page' : undefined}
              onClick={() => setParam('status', f.value)}
            >
              {f.label}
            </Button>
          ))}
        </nav>
        <div className="flex flex-wrap items-end gap-3">
          {isSuper && (
            <div className="space-y-1">
              <Label htmlFor="filter-agent">Admin</Label>
              <NativeSelect
                id="filter-agent"
                className="w-56"
                value={agentId}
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
          <div className="space-y-1">
            <Label htmlFor="filter-from">From</Label>
            <Input
              id="filter-from"
              type="date"
              className="w-40"
              value={fromDay}
              max={toDay || undefined}
              onChange={(e) => setParam('from', e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="filter-to">To</Label>
            <Input
              id="filter-to"
              type="date"
              className="w-40"
              value={toDay}
              min={fromDay || undefined}
              onChange={(e) => setParam('to', e.target.value)}
            />
          </div>
          {(agentId || fromDay || toDay) && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                setParams((old) => {
                  const p = new URLSearchParams(old);
                  p.delete('agent');
                  p.delete('from');
                  p.delete('to');
                  return p;
                })
              }
            >
              Clear
            </Button>
          )}
        </div>
      </div>

      {list.isPending && <ListSkeleton rows={5} />}
      {list.isError && <LoadError error={list.error} />}
      {list.data &&
        (rows.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              {status === 'PENDING'
                ? 'No collections are waiting for approval.'
                : 'No collections match.'}
            </CardContent>
          </Card>
        ) : (
          <Card className="py-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Receipt</TableHead>
                  <TableHead>Saver</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Status</TableHead>
                  {isSuper && <TableHead>Collected by</TableHead>}
                  <TableHead>Collected</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((c) => (
                  <TableRow key={c.id} className="relative">
                    <TableCell>
                      <Link
                        to={`/admin/collections/${c.id}`}
                        className="font-medium after:absolute after:inset-0 hover:underline"
                      >
                        {c.receiptNumber ?? 'No receipt'}
                      </Link>
                    </TableCell>
                    <TableCell>
                      {c.saver.fullName}
                      <div className="text-xs text-muted-foreground">
                        {c.accountNumber}
                      </div>
                    </TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {c.currency} {c.amountFormatted}
                    </TableCell>
                    <TableCell>
                      <CollectionStatusBadge
                        status={c.status}
                        reversed={c.reversal?.status === 'APPROVED'}
                      />
                    </TableCell>
                    {isSuper && <TableCell>{c.agent.fullName}</TableCell>}
                    <TableCell className="text-muted-foreground">
                      {dateTime(c.collectedAt)}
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
