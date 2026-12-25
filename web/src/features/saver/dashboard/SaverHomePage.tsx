import { ArrowDownToLine, ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import { CardsSkeleton, LoadError } from '@/components/states';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { useMe } from '@/features/auth/auth';
import { StatusBadge } from '@/features/admin/withdrawals/StatusBadge';
import { timeAgo } from '@/lib/dates';
import { useMyAccounts, useMyWithdrawals } from '../api';

/** The saver's home: each account's balance, and requests still open. */
export function SaverHomePage() {
  const user = useMe().data!;
  const accounts = useMyAccounts();
  const withdrawals = useMyWithdrawals();
  const open =
    withdrawals.data?.pages
      .flatMap((p) => p.items)
      .filter((w) => w.status === 'PENDING' || w.status === 'APPROVED') ?? [];

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">
        Hello, {user.fullName.split(/\s+/)[0]}
      </h1>

      {accounts.isPending && <CardsSkeleton />}
      {accounts.isError && <LoadError error={accounts.error} />}
      {accounts.data &&
        (accounts.data.length === 0 ? (
          <Alert>
            <AlertDescription>
              You have no savings account yet. Ask at the office to open one.
            </AlertDescription>
          </Alert>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {accounts.data.map((a) => (
              <Card key={a.id}>
                <CardHeader>
                  <CardDescription>
                    {a.currency} savings · {a.accountNumber}
                  </CardDescription>
                  <CardTitle>
                    <p className="text-3xl font-semibold tabular-nums">
                      {a.currency} {a.balanceFormatted}
                    </p>
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  {a.status !== 'ACTIVE' ? (
                    <p className="text-sm text-muted-foreground">
                      This account is{' '}
                      {a.status === 'FROZEN' ? 'frozen' : 'closed'}. Ask at the
                      office.
                    </p>
                  ) : (
                    a.available !== a.balance && (
                      <p className="text-sm text-muted-foreground">
                        {a.currency} {a.availableFormatted} can be withdrawn;
                        the rest is held for requests not yet paid out.
                      </p>
                    )
                  )}
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" asChild>
                      <Link
                        to={`/my/accounts/${a.id}`}
                        aria-label={`History of ${a.accountNumber}`}
                      >
                        History
                        <ChevronRight aria-hidden />
                      </Link>
                    </Button>
                    {a.status === 'ACTIVE' && Number(a.available) > 0 && (
                      <Button size="sm" asChild>
                        <Link
                          to={`/my/withdrawals/new?account=${a.id}`}
                          aria-label={`Withdraw from ${a.accountNumber}`}
                        >
                          <ArrowDownToLine aria-hidden />
                          Withdraw
                        </Link>
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        ))}

      {open.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Your withdrawal requests</h2>
            </CardTitle>
            <CardDescription>
              Once approved, collect the cash at the office. Staff send a code
              to your phone; give it to them only when they hand you the money.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {open.map((w) => (
                <li
                  key={w.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                >
                  <span>
                    <span className="font-medium tabular-nums">
                      {w.currency} {w.amountFormatted}
                    </span>
                    <span className="text-muted-foreground">
                      {' '}
                      · asked {timeAgo(w.createdAt)}
                    </span>
                  </span>
                  <StatusBadge status={w.status} />
                </li>
              ))}
            </ul>
            <Link
              to="/my/withdrawals"
              className="mt-2 inline-block text-sm underline"
            >
              All your requests
            </Link>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
