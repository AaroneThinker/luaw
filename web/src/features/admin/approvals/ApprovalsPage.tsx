import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import { ListSkeleton, LoadError } from '@/components/states';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { useSavers } from '@/features/admin/savers/api';
import { dateTime, timeAgo } from '@/lib/dates';
import { formatNumber } from '@/lib/format';

/**
 * Saver sign-ups from the app, waiting for staff. Each opens on the saver's
 * page, where the photo and ID can be checked before approving.
 */
export function ApprovalsPage() {
  const list = useSavers('', 'PENDING');
  const rows = list.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Approvals</h1>
        <p className="text-sm text-muted-foreground">
          Savers who signed up in the app wait here until someone approves them.
          Open each one to check their photo and national ID first.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Sign-ups to review</CardTitle>
          <CardDescription>
            {list.data
              ? rows.length === 0
                ? 'Nothing is waiting. All caught up.'
                : `${formatNumber(rows.length)}${list.hasNextPage ? '+' : ''} waiting, newest first`
              : 'Newest first'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {list.isPending && <ListSkeleton rows={4} />}
          {list.isError && <LoadError error={list.error} />}
          {rows.length > 0 && (
            <ul className="divide-y rounded-md border">
              {rows.map((s) => (
                <li key={s.id}>
                  <Link
                    to={`/admin/savers/${s.id}`}
                    aria-label={`Review ${s.fullName}, signed up ${timeAgo(s.createdAt)}`}
                    className="flex items-center gap-4 px-4 py-3 hover:bg-muted/50"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{s.fullName}</p>
                      <p className="truncate text-sm text-muted-foreground">
                        {s.phone}
                        {s.area && ` · ${s.area}`}
                        {s.username && ` · ${s.username}`}
                      </p>
                    </div>
                    <time
                      dateTime={s.createdAt}
                      title={dateTime(s.createdAt)}
                      className="shrink-0 text-xs text-muted-foreground"
                    >
                      {timeAgo(s.createdAt)}
                    </time>
                    <ChevronRight
                      className="size-4 shrink-0 text-muted-foreground"
                      aria-hidden
                    />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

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
