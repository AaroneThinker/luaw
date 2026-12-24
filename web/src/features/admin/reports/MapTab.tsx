import { lazy, Suspense, useState } from 'react';
import { Link } from 'react-router';
import { ListSkeleton, LoadError } from '@/components/states';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { dateTime } from '@/lib/dates';
import { useCollectionMap } from './api';
import { useReportFilters } from './filters';
import { ReportFilterBar } from './ReportFilters';

const CollectionMap = lazy(() => import('./CollectionMap'));

/** Rows listed under the map before "Show all". */
const LIST_SIZE = 50;

export function MapTab() {
  const { isSuper, filters } = useReportFilters();
  const report = useCollectionMap(filters);
  const [showAll, setShowAll] = useState(false);
  const points = report.data?.points ?? [];
  const listed = showAll ? points : points.slice(0, LIST_SIZE);

  return (
    <div className="space-y-6">
      <ReportFilterBar range={report.data} maxDays={92} />
      <p className="text-sm text-muted-foreground">
        Where {isSuper ? 'cash was' : 'you'} collected, from the phone&apos;s
        location when the collection was recorded. Collections recorded without
        a location aren&apos;t on the map.
      </p>
      {report.isPending ? (
        <Skeleton className="h-[28rem] w-full" />
      ) : report.isError ? (
        <LoadError error={report.error} />
      ) : (
        <>
          {report.data.truncated && (
            <Alert>
              <AlertDescription>
                Only the newest {points.length.toLocaleString('en')} collections
                are shown. Pick fewer days to see the rest.
              </AlertDescription>
            </Alert>
          )}
          <Suspense fallback={<Skeleton className="h-[28rem] w-full" />}>
            <CollectionMap points={points} />
          </Suspense>
          <div className="flex items-center gap-4 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-emerald-500" />
              Approved
            </span>
            <span className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-amber-500" />
              Waiting for approval
            </span>
            <span>
              {points.length.toLocaleString('en')}{' '}
              {points.length === 1 ? 'collection' : 'collections'}
            </span>
          </div>
        </>
      )}

      {report.isPending ? (
        <ListSkeleton rows={4} />
      ) : (
        points.length > 0 && (
          <Card className="py-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Receipt</TableHead>
                  <TableHead>When</TableHead>
                  <TableHead>Saver</TableHead>
                  {isSuper && <TableHead>Admin</TableHead>}
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Location</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {listed.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="font-medium">
                      <Link
                        to={`/admin/collections/${p.id}`}
                        className="hover:underline"
                      >
                        {p.receiptNumber ?? 'Receipt'}
                      </Link>
                      {p.status === 'PENDING' && (
                        <Badge variant="secondary" className="ml-2">
                          Waiting
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>{dateTime(p.collectedAt)}</TableCell>
                    <TableCell>
                      {p.saver.fullName}
                      {p.saver.area && (
                        <div className="text-xs text-muted-foreground">
                          {p.saver.area}
                        </div>
                      )}
                    </TableCell>
                    {isSuper && (
                      <TableCell>{p.agent.fullName ?? '—'}</TableCell>
                    )}
                    <TableCell className="text-right tabular-nums">
                      {p.currency} {p.amountFormatted}
                    </TableCell>
                    <TableCell className="text-xs tabular-nums text-muted-foreground">
                      {p.latitude.toFixed(5)}, {p.longitude.toFixed(5)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {points.length > LIST_SIZE && (
              <div className="border-t p-3 text-center">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowAll((v) => !v)}
                >
                  {showAll
                    ? `Show the newest ${LIST_SIZE}`
                    : `Show all ${points.length.toLocaleString('en')}`}
                </Button>
              </div>
            )}
          </Card>
        )
      )}
    </div>
  );
}
