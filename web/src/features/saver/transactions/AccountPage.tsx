import { ArrowLeft, FileText } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { ListSkeleton, LoadError } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { dateTime } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { useMyAccounts, useMyTransactions, type Transaction } from '../api';

const TYPE_LABELS: Record<Transaction['type'], string> = {
  COLLECTION: 'Saved',
  WITHDRAWAL: 'Withdrawn',
  REVERSAL: 'Correction',
};

/** One of the saver's accounts: its balance and every entry, newest first. */
export function AccountPage() {
  const { accountId } = useParams<{ accountId: string }>();
  const accounts = useMyAccounts();
  const history = useMyTransactions(accountId!);
  const account = accounts.data?.find((a) => a.id === accountId);
  const rows = history.data?.pages.flatMap((p) => p.items) ?? [];
  const currency = history.data?.pages[0]?.currency ?? account?.currency ?? '';

  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" asChild>
        <Link to="/my">
          <ArrowLeft aria-hidden />
          Home
        </Link>
      </Button>

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {account ? `${account.currency} savings` : 'Account'}
          </h1>
          {account && (
            <p className="text-sm text-muted-foreground">
              {account.accountNumber} · balance{' '}
              <span className="font-medium text-foreground tabular-nums">
                {account.currency} {account.balanceFormatted}
              </span>
            </p>
          )}
        </div>
        <Button variant="outline" size="sm" asChild>
          <Link to={`/my/accounts/${accountId}/statement`}>
            <FileText aria-hidden />
            Monthly statement
          </Link>
        </Button>
      </div>

      {history.isPending && <ListSkeleton rows={6} />}
      {history.isError && <LoadError error={history.error} />}
      {history.data &&
        (rows.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              Nothing has gone in or out of this account yet.
            </CardContent>
          </Card>
        ) : (
          <Card className="py-0">
            <ul aria-label="Transactions" className="divide-y">
              {rows.map((t) => {
                const credit = t.direction === 'CREDIT';
                return (
                  <li
                    key={t.id}
                    className="flex items-start justify-between gap-4 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 font-medium">
                        {TYPE_LABELS[t.type]}
                        {t.status === 'PENDING' && (
                          <Badge
                            variant="secondary"
                            className="bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200"
                          >
                            Waiting for approval
                          </Badge>
                        )}
                      </div>
                      <div className="text-sm text-muted-foreground">
                        {dateTime(t.occurredAt)}
                        {t.receiptNumber && (
                          <span className="font-mono text-xs">
                            {' '}
                            · {t.receiptNumber}
                          </span>
                        )}
                      </div>
                      {t.description && (
                        <div className="text-sm text-muted-foreground">
                          {t.description}
                        </div>
                      )}
                    </div>
                    <div
                      className={cn(
                        'shrink-0 text-right font-medium whitespace-nowrap tabular-nums',
                        credit ? 'text-primary' : '',
                        t.status === 'PENDING' && 'text-muted-foreground',
                      )}
                    >
                      <span className="sr-only">
                        {credit ? 'In: ' : 'Out: '}
                      </span>
                      <span aria-hidden>{credit ? '+' : '−'}</span>
                      {currency} {t.amountFormatted}
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>
        ))}
      {rows.some((t) => t.status === 'PENDING') && (
        <p className="text-xs text-muted-foreground">
          An amount waiting for approval isn&apos;t in your balance yet.
        </p>
      )}

      {history.hasNextPage && (
        <div className="flex justify-center">
          <Button
            variant="outline"
            onClick={() => void history.fetchNextPage()}
            disabled={history.isFetchingNextPage}
          >
            {history.isFetchingNextPage ? 'Loading…' : 'Show older'}
          </Button>
        </div>
      )}
    </div>
  );
}
