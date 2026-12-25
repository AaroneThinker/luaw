import { Search, UserPlus } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { NativeSelect } from '@/components/native-select';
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
import {
  ROLE_LABELS,
  STAFF_STATUS_LABELS,
  useStaffList,
  type StaffRole,
  type StaffStatus,
} from './api';
import { LockedBadge, StaffStatusBadge } from './StaffBadges';

const FILTERS: { value: StaffStatus | 'ALL'; label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'SUSPENDED', label: 'Suspended' },
  { value: 'DEACTIVATED', label: 'Deactivated' },
];

const ROLES: StaffRole[] = ['ADMIN', 'SUPER_ADMIN'];

const MIN_SEARCH = 2;

/** Super Admin: everyone who works in the portal, A to Z. */
export function StaffPage() {
  const [params, setParams] = useSearchParams();
  const filter =
    FILTERS.find((f) => f.value === params.get('status'))?.value ?? 'ALL';
  const role = ROLES.find((r) => r === params.get('role'));
  const { q, typed, setTyped } = useSearchBox(MIN_SEARCH);

  const setParam = (name: string, value: string | undefined) =>
    setParams((old) => {
      const p = new URLSearchParams(old);
      if (value) p.set(name, value);
      else p.delete(name);
      return p;
    });

  const list = useStaffList(q, filter === 'ALL' ? undefined : filter, role);
  const rows = list.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Staff</h1>
          <p className="text-sm text-muted-foreground">
            Add Admins, change their details, reset passwords and suspend or
            deactivate accounts. Nobody is deleted: a deactivated Admin&apos;s
            records stay.
          </p>
        </div>
        <Button asChild>
          <Link to="/admin/users/new">
            <UserPlus aria-hidden />
            Add an Admin
          </Link>
        </Button>
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative lg:w-72">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            aria-label="Search staff"
            placeholder="Name, username, phone or email"
            className="pl-8"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
        </div>
        <NativeSelect
          aria-label="Role"
          className="lg:w-40"
          value={role ?? ''}
          onChange={(e) => setParam('role', e.target.value || undefined)}
        >
          <option value="">All roles</option>
          <option value="ADMIN">Admins</option>
          <option value="SUPER_ADMIN">Super Admins</option>
        </NativeSelect>
        <nav aria-label="Filter by status" className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <Button
              key={f.value}
              size="sm"
              variant={f.value === filter ? 'default' : 'outline'}
              aria-current={f.value === filter ? 'page' : undefined}
              onClick={() => setParam('status', f.value)}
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
                ? `No staff match “${q}”.`
                : filter === 'ALL'
                  ? 'No staff found.'
                  : `No staff are ${STAFF_STATUS_LABELS[filter as StaffStatus].toLowerCase()}.`}
            </CardContent>
          </Card>
        ) : (
          <Card className="py-0">
            <Table aria-busy={list.isPlaceholderData}>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Phone</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Devices</TableHead>
                  <TableHead>Last signed in</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((s) => (
                  <TableRow key={s.id} className="relative">
                    <TableCell>
                      <Link
                        to={`/admin/users/${s.id}`}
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
                    <TableCell>{ROLE_LABELS[s.role]}</TableCell>
                    <TableCell>{s.phone}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        <StaffStatusBadge status={s.status} />
                        {s.locked && <LockedBadge />}
                      </div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {s.activeDevices}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {s.lastLoginAt ? dateTime(s.lastLoginAt) : 'Never'}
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
