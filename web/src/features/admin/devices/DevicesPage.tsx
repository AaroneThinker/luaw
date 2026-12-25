import { Plus } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { NativeSelect } from '@/components/native-select';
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
import { timeAgo } from '@/lib/dates';
import {
  DEVICE_TYPE_LABELS,
  deviceName,
  useActiveStaff,
  useDevices,
  type DeviceStatus,
  type DeviceType,
} from './api';
import { DeviceStateBadge } from './DeviceBits';

const FILTERS: { value: DeviceStatus | 'ALL'; label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'DEACTIVATED', label: 'Deactivated' },
];

const TYPES: DeviceType[] = ['PHONE', 'POS_TERMINAL'];
const UUID = /^[0-9a-f-]{36}$/i;

/** Super Admin: the phones and POS terminals Admins sign in and collect with. */
export function DevicesPage() {
  const [params, setParams] = useSearchParams();
  const filter =
    FILTERS.find((f) => f.value === params.get('status'))?.value ?? 'ALL';
  const type = TYPES.find((t) => t === params.get('type'));
  const agentParam = params.get('agent') ?? '';
  const agentId = UUID.test(agentParam) ? agentParam : undefined;
  const staff = useActiveStaff();

  const setParam = (name: string, value: string | undefined) =>
    setParams((old) => {
      const p = new URLSearchParams(old);
      if (value) p.set(name, value);
      else p.delete(name);
      return p;
    });

  const list = useDevices({
    status: filter === 'ALL' ? undefined : filter,
    type,
    agentId,
  });
  const rows = list.data?.pages.flatMap((p) => p.items) ?? [];
  const filtered = filter !== 'ALL' || !!type || !!agentId;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Devices</h1>
          <p className="text-sm text-muted-foreground">
            Admins collect only on a phone or POS terminal registered to them.
            Deactivate a lost one at once: it is signed out and can&apos;t
            record anything.
          </p>
        </div>
        <Button asChild>
          <Link
            to={
              agentId
                ? `/admin/devices/new?agent=${agentId}`
                : '/admin/devices/new'
            }
          >
            <Plus aria-hidden />
            Register a device
          </Link>
        </Button>
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <NativeSelect
          aria-label="Admin"
          className="lg:w-64"
          value={agentId ?? ''}
          onChange={(e) => setParam('agent', e.target.value || undefined)}
        >
          <option value="">Everyone</option>
          {staff.data?.map((s) => (
            <option key={s.id} value={s.id}>
              {s.fullName}
            </option>
          ))}
          {/* Someone no longer active, from a link. */}
          {agentId &&
            staff.data &&
            !staff.data.some((s) => s.id === agentId) && (
              <option value={agentId}>
                {rows[0]?.agent.fullName ?? 'The chosen Admin'}
              </option>
            )}
        </NativeSelect>
        <NativeSelect
          aria-label="Type"
          className="lg:w-44"
          value={type ?? ''}
          onChange={(e) => setParam('type', e.target.value || undefined)}
        >
          <option value="">All types</option>
          {TYPES.map((t) => (
            <option key={t} value={t}>
              {DEVICE_TYPE_LABELS[t]}
            </option>
          ))}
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
              {filtered
                ? 'No devices match these filters.'
                : 'No devices yet. Register the first one.'}
            </CardContent>
          </Card>
        ) : (
          <Card className="py-0">
            <Table aria-busy={list.isPlaceholderData}>
              <TableHeader>
                <TableRow>
                  <TableHead>Device</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Admin</TableHead>
                  <TableHead>State</TableHead>
                  <TableHead>Last seen</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((d) => (
                  <TableRow key={d.id}>
                    <TableCell>
                      <Link
                        to={`/admin/devices/${d.id}`}
                        className="font-medium hover:underline"
                      >
                        {deviceName(d)}
                      </Link>
                      {d.label && (
                        <div className="text-xs text-muted-foreground">
                          {d.serialNumber}
                        </div>
                      )}
                    </TableCell>
                    <TableCell>{DEVICE_TYPE_LABELS[d.type]}</TableCell>
                    <TableCell>
                      <Link
                        to={`/admin/users/${d.agent.id}`}
                        className="hover:underline"
                      >
                        {d.agent.fullName}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <DeviceStateBadge device={d} />
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {d.lastSeenAt ? timeAgo(d.lastSeenAt) : 'Never'}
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
