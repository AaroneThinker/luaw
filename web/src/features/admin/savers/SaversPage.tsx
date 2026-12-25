import { Search, UserPlus } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { ListSkeleton, LoadError } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { dateTime } from '@/lib/dates';
import { useSearchBox } from '@/lib/use-search-box';
import { SAVER_STATUS_LABELS, useSavers, type SaverStatus } from './api';
import { SaverStatusBadge } from './SaverStatusBadge';

const FILTERS: { value: SaverStatus | 'ALL'; label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'PENDING', label: 'Waiting for approval' },
  { value: 'SUSPENDED', label: 'Suspended' },
  { value: 'DEACTIVATED', label: 'Deactivated' },
];

/** The API searches from 2 characters. */
const MIN_SEARCH = 2;

export function SaversPage() {
  const [params, setParams] = useSearchParams();
  const filter =
    FILTERS.find((f) => f.value === params.get('status'))?.value ?? 'ALL';
  const { q, typed, setTyped } = useSearchBox(MIN_SEARCH);

  const list = useSavers(q, filter === 'ALL' ? undefined : filter);
  const rows = list.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Savers</h1>
          <p className="text-sm text-muted-foreground">
            Find a saver by name, phone, username or email, or by their exact
            customer or account number.
          </p>
        </div>
        <Button asChild>
          <Link to="/admin/savers/new">
            <UserPlus aria-hidden />
            Register a saver
          </Link>
        </Button>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative sm:w-80">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            aria-label="Search savers"
            placeholder="Search savers"
            className="pl-8"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
        </div>
        <nav aria-label="Filter by status" className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <Button
              key={f.value}
              size="sm"
              variant={f.value === filter ? 'default' : 'outline'}
              aria-current={f.value === filter ? 'page' : undefined}
              onClick={() =>
                setParams((old) => {
                  const p = new URLSearchParams(old);
                  p.set('status', f.value);
                  return p;
                })
              }
            >
              {f.label}
            </Button>
          ))}
        </nav>
      </div>

      {list.isPending && <ListSkeleton rows={5} />}
      {list.isError && <LoadError error={list.error} />}
      {list.data &&
        (rows.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              {q
                ? `No savers match “${q}”.`
                : filter === 'ALL'
                  ? 'No savers yet. Register the first one.'
                  : `No savers are ${SAVER_STATUS_LABELS[filter as SaverStatus].toLowerCase()}.`}
            </CardContent>
          </Card>
        ) : (
          <Card className="py-0">
            <Table aria-busy={list.isPlaceholderData}>
              <TableHeader>
                <TableRow>
                  <TableHead>Saver</TableHead>
                  <TableHead>Customer no.</TableHead>
                  <TableHead>Phone</TableHead>
                  <TableHead>Area</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Registered</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((s) => (
                  <TableRow key={s.id} className="relative">
                    <TableCell>
                      <Link
                        to={`/admin/savers/${s.id}`}
                        className="font-medium after:absolute after:inset-0 hover:underline"
                      >
                        {s.fullName}
                      </Link>
                      {s.username && (
                        <div className="text-xs text-muted-foreground">
                          {s.username}
                        </div>
                      )}
                    </TableCell>
                    <TableCell>{s.customerNumber ?? '—'}</TableCell>
                    <TableCell>{s.phone}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {s.area ?? '—'}
                    </TableCell>
                    <TableCell>
                      <SaverStatusBadge status={s.status} />
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {dateTime(s.createdAt)}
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
