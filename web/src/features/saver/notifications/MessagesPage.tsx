import { Link } from 'react-router';
import { ListSkeleton, LoadError } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { dateTime } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { useMarkAllRead, useMarkRead, useMessages, type Message } from '../api';

/** Where a message leads, from what it carries. */
function linkFor(m: Message): { to: string; label: string } | null {
  const data = m.data ?? {};
  const accountId = typeof data.accountId === 'string' ? data.accountId : null;
  const month = typeof data.month === 'string' ? data.month : null;
  if (typeof data.withdrawalId === 'string') {
    return { to: '/my/withdrawals', label: 'See your requests' };
  }
  if (accountId && month) {
    return {
      to: `/my/accounts/${accountId}/statement?month=${month}`,
      label: 'Open the statement',
    };
  }
  if (accountId) {
    return { to: `/my/accounts/${accountId}`, label: 'See the account' };
  }
  return null;
}

/** The saver's messages: receipts, approvals, statements, announcements. */
export function MessagesPage() {
  const messages = useMessages();
  const markRead = useMarkRead();
  const markAll = useMarkAllRead();
  const rows = messages.data?.pages.flatMap((p) => p.items) ?? [];
  const unread = messages.data?.pages[0]?.unread ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Messages</h1>
          <p className="text-sm text-muted-foreground">
            {unread > 0
              ? `${unread} unread`
              : 'Receipts, approvals and news from the office.'}
          </p>
        </div>
        {unread > 0 && (
          <Button
            variant="outline"
            size="sm"
            disabled={markAll.isPending}
            onClick={() => markAll.mutate()}
          >
            Mark all as read
          </Button>
        )}
      </div>

      {messages.isPending && <ListSkeleton rows={5} />}
      {messages.isError && <LoadError error={messages.error} />}
      {messages.data &&
        (rows.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              No messages yet.
            </CardContent>
          </Card>
        ) : (
          <Card className="py-0">
            <ul aria-label="Messages" className="divide-y">
              {rows.map((m) => {
                const link = linkFor(m);
                const isUnread = m.readAt === null;
                return (
                  <li
                    key={m.id}
                    className={cn(
                      'space-y-1 px-4 py-3',
                      isUnread && 'bg-primary/5',
                    )}
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h2
                        className={cn('text-sm', isUnread && 'font-semibold')}
                      >
                        {isUnread && <span className="sr-only">Unread:</span>}
                        {isUnread && ' '}
                        {m.title}
                      </h2>
                      <span className="text-xs text-muted-foreground">
                        {dateTime(m.createdAt)}
                      </span>
                    </div>
                    <p className="text-sm text-muted-foreground">{m.body}</p>
                    <div className="flex flex-wrap gap-3 text-sm">
                      {link && (
                        <Link
                          to={link.to}
                          className="underline"
                          onClick={() => isUnread && markRead.mutate(m.id)}
                        >
                          {link.label}
                        </Link>
                      )}
                      {isUnread && (
                        <button
                          type="button"
                          className="text-muted-foreground underline hover:text-foreground"
                          onClick={() => markRead.mutate(m.id)}
                        >
                          Mark as read
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>
        ))}

      {messages.hasNextPage && (
        <div className="flex justify-center">
          <Button
            variant="outline"
            onClick={() => void messages.fetchNextPage()}
            disabled={messages.isFetchingNextPage}
          >
            {messages.isFetchingNextPage ? 'Loading…' : 'Show older'}
          </Button>
        </div>
      )}
    </div>
  );
}
