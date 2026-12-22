import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useMe } from '@/features/auth/auth';
import { errorMessage } from '@/lib/api';
import { longDate, timeAgo } from '@/lib/dates';
import { formatNumber } from '@/lib/format';
import {
  PENDING_KINDS,
  useMyCashInHand,
  usePendingApprovals,
  useSavingsTotals,
} from './api';

export function DashboardPage() {
  const user = useMe().data!;
  const isSuper = user.role === 'SUPER_ADMIN';
  const firstName = user.fullName.split(/\s+/)[0];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Welcome, {firstName}
        </h1>
        <p className="text-sm text-muted-foreground">{longDate()}</p>
      </div>
      <PendingCard />
      {isSuper ? <SavingsTotalsSection /> : <MyCashSection />}
    </div>
  );
}

function PendingCard() {
  const pending = usePendingApprovals();
  const waiting = pending.data?.items.filter((i) => i.count > 0) ?? [];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Waiting for you</CardTitle>
        <CardDescription>
          {pending.data
            ? pending.data.total === 0
              ? 'Nothing is waiting. All caught up.'
              : `${formatNumber(pending.data.total)} ${pending.data.total === 1 ? 'item' : 'items'} to handle`
            : 'Approvals, payouts and reviews'}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {pending.isPending && <ListSkeleton rows={3} />}
        {pending.isError && <LoadError error={pending.error} />}
        {waiting.length > 0 && (
          <ul className="divide-y rounded-md border">
            {waiting.map((item) => {
              const kind = PENDING_KINDS[item.kind] ?? {
                label: item.kind,
                to: '/admin',
              };
              return (
                <li key={item.kind}>
                  <Link
                    to={kind.to}
                    className="flex items-center gap-3 px-4 py-3 hover:bg-muted/50"
                  >
                    <Badge className="min-w-8 justify-center tabular-nums">
                      {formatNumber(item.count)}
                    </Badge>
                    <span className="flex-1 text-sm font-medium">
                      {kind.label}
                    </span>
                    {item.oldest && (
                      <span className="text-xs text-muted-foreground">
                        oldest {timeAgo(item.oldest)}
                      </span>
                    )}
                    <ChevronRight
                      className="size-4 text-muted-foreground"
                      aria-hidden
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function SavingsTotalsSection() {
  const totals = useSavingsTotals(true);

  return (
    <section className="space-y-3" aria-labelledby="savings-heading">
      <h2 id="savings-heading" className="text-lg font-semibold">
        Savings
      </h2>
      {totals.isPending && <CardsSkeleton />}
      {totals.isError && <LoadError error={totals.error} />}
      {totals.data && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {totals.data.currencies
              .filter((c) => c.isActive || c.accounts.total > 0)
              .map((c) => (
                <Card key={c.currency}>
                  <CardHeader>
                    <CardDescription>
                      {c.name} ({c.currency})
                    </CardDescription>
                    <CardTitle className="text-2xl tabular-nums">
                      {c.currency} {c.balanceFormatted}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-1 text-sm">
                    <Row
                      label="Active accounts"
                      value={formatNumber(c.accounts.ACTIVE)}
                    />
                    {c.heldForWithdrawalsFormatted !== null && (
                      <Row
                        label="Held for withdrawals"
                        value={`${c.currency} ${c.heldForWithdrawalsFormatted}`}
                      />
                    )}
                    <Row
                      label="Cash with Admins"
                      value={`${c.currency} ${c.cashWithAdminsFormatted}`}
                    />
                  </CardContent>
                </Card>
              ))}
          </div>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Savers</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                {(
                  [
                    ['Active', totals.data.savers.ACTIVE],
                    ['Waiting for approval', totals.data.savers.PENDING],
                    ['Suspended', totals.data.savers.SUSPENDED],
                    ['Deactivated', totals.data.savers.DEACTIVATED],
                  ] as const
                ).map(([label, count]) => (
                  <div key={label}>
                    <dt className="text-xs text-muted-foreground">{label}</dt>
                    <dd className="text-xl font-semibold tabular-nums">
                      {formatNumber(count)}
                    </dd>
                  </div>
                ))}
              </dl>
            </CardContent>
          </Card>
        </>
      )}
    </section>
  );
}

function MyCashSection() {
  const cash = useMyCashInHand(true);

  return (
    <section className="space-y-3" aria-labelledby="cash-heading">
      <h2 id="cash-heading" className="text-lg font-semibold">
        Cash you hold
      </h2>
      {cash.isPending && <CardsSkeleton />}
      {cash.isError && <LoadError error={cash.error} />}
      {cash.data &&
        (cash.data.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            You hold no collected cash.
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {cash.data.map((row) => (
              <Card key={row.currency}>
                <CardHeader>
                  <CardDescription>Cash in hand</CardDescription>
                  <CardTitle className="text-2xl tabular-nums">
                    {row.currency} {row.cashInHandFormatted}
                  </CardTitle>
                </CardHeader>
                {row.awaitingConfirmation !== '0' && (
                  <CardContent className="text-sm">
                    <Row
                      label="Handed over, not yet confirmed"
                      value={`${row.currency} ${row.awaitingConfirmationFormatted}`}
                    />
                  </CardContent>
                )}
              </Card>
            ))}
          </div>
        ))}
    </section>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-muted-foreground">{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}

function LoadError({ error }: { error: unknown }) {
  return (
    <Alert variant="destructive">
      <AlertDescription>{errorMessage(error)}</AlertDescription>
    </Alert>
  );
}

function ListSkeleton({ rows }: { rows: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-10 w-full" />
      ))}
    </div>
  );
}

function CardsSkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: 3 }, (_, i) => (
        <Skeleton key={i} className="h-36 w-full" />
      ))}
    </div>
  );
}
