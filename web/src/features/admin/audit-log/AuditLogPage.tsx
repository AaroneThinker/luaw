import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, ExternalLink } from 'lucide-react';
import { Fragment, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { NativeSelect } from '@/components/native-select';
import { ListSkeleton, LoadError } from '@/components/states';
import { Alert, AlertDescription } from '@/components/ui/alert';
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
import { api } from '@/lib/api';
import { dateTime } from '@/lib/dates';
import { ROLE_LABELS, type StaffSummary } from '../users/api';
import {
  AREAS,
  actionLabel,
  entityLabel,
  kampalaDayEnd,
  kampalaDayStart,
  recordPage,
} from './actions';
import { useAuditLog, type AuditEntry, type AuditQuery } from './api';
import { EntryDetails } from './EntryDetails';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f-]{36}$/i;
const ENTITY_TYPE = /^[a-z_]+$/;

/** Everyone on the staff list, for "Who". */
function useStaffForFilter() {
  return useQuery({
    queryKey: ['staff', 'list', 'all-for-audit'],
    queryFn: async () =>
      (
        await api.get<{ items: StaffSummary[] }>('/users', {
          params: { limit: 100 },
        })
      ).data.items,
    staleTime: 60_000,
  });
}

/**
 * Super Admin: who did what, when, on which device and where. Newest
 * first. Filters live in the link, so a record's history can be linked to.
 */
export function AuditLogPage() {
  const [params, setParams] = useSearchParams();
  const area = AREAS.find((a) => a.prefix === params.get('area'))?.prefix;
  const actor = UUID.test(params.get('actor') ?? '')
    ? params.get('actor')!
    : undefined;
  const from = DAY.test(params.get('from') ?? '') ? params.get('from')! : '';
  const to = DAY.test(params.get('to') ?? '') ? params.get('to')! : '';
  const entityType = ENTITY_TYPE.test(params.get('entityType') ?? '')
    ? params.get('entityType')!
    : undefined;
  const entityId = params.get('entityId')?.slice(0, 36) || undefined;
  const staff = useStaffForFilter();

  const setParam = (name: string, value: string | undefined) =>
    setParams((old) => {
      const p = new URLSearchParams(old);
      if (value) p.set(name, value);
      else p.delete(name);
      return p;
    });
  /** A link to this page with one filter changed. */
  const withParams = (changes: Record<string, string | undefined>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    const search = p.toString();
    return search ? `?${search}` : '/admin/audit-log';
  };

  const query: AuditQuery = {
    action: area ? `${area}.` : undefined,
    actorId: actor,
    from: from ? kampalaDayStart(from) : undefined,
    to: to ? kampalaDayEnd(to) : undefined,
    entityType,
    entityId,
  };
  const badRange = !!from && !!to && from > to;
  const log = useAuditLog(query, !badRange);
  const rows = log.data?.pages.flatMap((p) => p.items) ?? [];
  const filtered = Object.values(query).some(Boolean);
  const actorName =
    staff.data?.find((s) => s.id === actor)?.fullName ??
    rows.find((r) => r.actor?.id === actor)?.actor?.fullName;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Audit log</h1>
        <p className="text-sm text-muted-foreground">
          Every change and sign-in, newest first: who did it, when, and from
          which device and place. Nothing here can be changed or deleted.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="audit-area">Area</Label>
          <NativeSelect
            id="audit-area"
            className="w-48"
            value={area ?? ''}
            onChange={(e) => setParam('area', e.target.value || undefined)}
          >
            <option value="">Everything</option>
            {AREAS.map((a) => (
              <option key={a.prefix} value={a.prefix}>
                {a.label}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1">
          <Label htmlFor="audit-actor">Who</Label>
          <NativeSelect
            id="audit-actor"
            className="w-56"
            value={actor ?? ''}
            onChange={(e) => setParam('actor', e.target.value || undefined)}
          >
            <option value="">Anyone</option>
            {staff.data?.map((s) => (
              <option key={s.id} value={s.id}>
                {s.fullName}
              </option>
            ))}
            {/* A saver, or someone not on the first page of staff. */}
            {actor && !staff.data?.some((s) => s.id === actor) && (
              <option value={actor}>{actorName ?? 'The chosen person'}</option>
            )}
          </NativeSelect>
        </div>
        <div className="space-y-1">
          <Label htmlFor="audit-from">From</Label>
          <Input
            id="audit-from"
            type="date"
            className="w-40"
            value={from}
            max={to || undefined}
            onChange={(e) => setParam('from', e.target.value || undefined)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="audit-to">To</Label>
          <Input
            id="audit-to"
            type="date"
            className="w-40"
            value={to}
            min={from || undefined}
            onChange={(e) => setParam('to', e.target.value || undefined)}
          />
        </div>
        {filtered && (
          <Button variant="ghost" onClick={() => setParams({})}>
            Clear filters
          </Button>
        )}
      </div>
      <p className="-mt-3 text-xs text-muted-foreground">
        Days are in Kampala time.
      </p>

      {entityType && entityId && (
        <Alert>
          <AlertDescription>
            The history of one {entityLabel(entityType).toLowerCase()} (
            <span className="font-mono">{entityId.slice(0, 8)}</span>).{' '}
            <Link
              to={withParams({ entityType: undefined, entityId: undefined })}
              className="underline"
            >
              Show everything
            </Link>
          </AlertDescription>
        </Alert>
      )}

      {badRange ? (
        <Alert variant="destructive">
          <AlertDescription>
            &ldquo;From&rdquo; is after &ldquo;To&rdquo;. Choose a From day on
            or before the To day.
          </AlertDescription>
        </Alert>
      ) : (
        <>
          {log.isPending && <ListSkeleton rows={8} />}
          {log.isError && <LoadError error={log.error} />}
          {log.data &&
            (rows.length === 0 ? (
              <Card>
                <CardContent className="py-10 text-center text-sm text-muted-foreground">
                  {filtered
                    ? 'Nothing matches these filters.'
                    : 'Nothing has been recorded yet.'}
                </CardContent>
              </Card>
            ) : (
              <Card className="py-0">
                <Table aria-busy={log.isPlaceholderData}>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-8">
                        <span className="sr-only">Details</span>
                      </TableHead>
                      <TableHead>When</TableHead>
                      <TableHead>Who</TableHead>
                      <TableHead>What</TableHead>
                      <TableHead>Record</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((entry) => (
                      <EntryRow
                        key={entry.id}
                        entry={entry}
                        withParams={withParams}
                      />
                    ))}
                  </TableBody>
                </Table>
              </Card>
            ))}

          {log.hasNextPage && (
            <div className="flex justify-center">
              <Button
                variant="outline"
                onClick={() => void log.fetchNextPage()}
                disabled={log.isFetchingNextPage}
              >
                {log.isFetchingNextPage ? 'Loading…' : 'Show older'}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function EntryRow({
  entry,
  withParams,
}: {
  entry: AuditEntry;
  withParams: (changes: Record<string, string | undefined>) => string;
}) {
  const [open, setOpen] = useState(false);
  const page =
    entry.entityType && entry.entityId
      ? recordPage(entry.entityType, entry.entityId)
      : null;
  const detailsId = `audit-${entry.id}`;

  return (
    <Fragment>
      <TableRow>
        <TableCell>
          <Button
            variant="ghost"
            size="icon"
            className="size-7"
            aria-expanded={open}
            aria-controls={open ? detailsId : undefined}
            aria-label={`Details of ${actionLabel(entry.action).toLowerCase()}, ${dateTime(entry.createdAt)}`}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <ChevronDown aria-hidden /> : <ChevronRight aria-hidden />}
          </Button>
        </TableCell>
        <TableCell className="whitespace-nowrap text-muted-foreground">
          {dateTime(entry.createdAt)}
        </TableCell>
        <TableCell>
          {entry.actor ? (
            <>
              <Link
                to={withParams({ actor: entry.actor.id })}
                className="hover:underline"
                title={`Only what ${entry.actor.fullName} did`}
              >
                {entry.actor.fullName}
              </Link>
              <div className="text-xs text-muted-foreground">
                {entry.actor.role === 'SAVER'
                  ? 'Saver'
                  : ROLE_LABELS[entry.actor.role]}
              </div>
            </>
          ) : (
            <span className="text-muted-foreground">Not signed in</span>
          )}
        </TableCell>
        <TableCell>
          {actionLabel(entry.action)}
          <div className="font-mono text-xs text-muted-foreground">
            {entry.action}
          </div>
        </TableCell>
        <TableCell>
          {entry.entityType && entry.entityId ? (
            <div className="flex items-center gap-2">
              <Link
                to={withParams({
                  entityType: entry.entityType,
                  entityId: entry.entityId,
                })}
                className="hover:underline"
                title="Its whole history"
              >
                {entityLabel(entry.entityType)}{' '}
                <span className="font-mono text-xs text-muted-foreground">
                  {entry.entityId.slice(0, 8)}
                </span>
              </Link>
              {page && (
                <Link
                  to={page}
                  aria-label={`Open the ${entityLabel(entry.entityType).toLowerCase()}`}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <ExternalLink className="size-3.5" aria-hidden />
                </Link>
              )}
            </div>
          ) : (
            <span className="text-muted-foreground">—</span>
          )}
        </TableCell>
      </TableRow>
      {open && (
        <TableRow id={detailsId} className="bg-muted/40 hover:bg-muted/40">
          <TableCell />
          <TableCell colSpan={4} className="whitespace-normal">
            <EntryDetails entry={entry} />
          </TableCell>
        </TableRow>
      )}
    </Fragment>
  );
}
