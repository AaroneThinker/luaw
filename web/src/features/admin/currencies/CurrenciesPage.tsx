import { toast } from 'sonner';
import { ListSkeleton, LoadError } from '@/components/states';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { errorMessage } from '@/lib/api';
import {
  useAllBankAccounts,
  useAllCurrencies,
  useUpdateBankAccount,
  useUpdateCurrency,
  type BankAccount,
  type Currency,
} from './api';
import { BankAccountDialog } from './BankAccountDialog';
import { CurrencyDialog } from './CurrencyDialog';

/** Super Admin: the currencies savers save in, and the bank accounts Admins bank cash into. */
export function CurrenciesPage() {
  const currencies = useAllCurrencies();
  const accounts = useAllBankAccounts();
  const active = currencies.data?.filter((c) => c.isActive) ?? [];

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Currencies and bank accounts
        </h1>
        <p className="text-sm text-muted-foreground">
          Savers have one account per currency. Admins hand collected cash to
          the office or bank it into one of the accounts below.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Currencies</h2>
          </CardTitle>
          <CardDescription>
            A currency that is no longer used can&apos;t get new accounts.
            Accounts already open in it carry on as before.
          </CardDescription>
          <CardAction>
            <CurrencyDialog />
          </CardAction>
        </CardHeader>
        <CardContent>
          {currencies.isPending && <ListSkeleton rows={2} />}
          {currencies.isError && <LoadError error={currencies.error} />}
          {currencies.data &&
            (currencies.data.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No currencies yet. Add the first one.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Code</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Symbol</TableHead>
                    <TableHead className="text-right">Decimals</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {currencies.data.map((c) => (
                    <CurrencyRow key={c.code} currency={c} />
                  ))}
                </TableBody>
              </Table>
            ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Bank accounts</h2>
          </CardTitle>
          <CardDescription>
            Admins choose one of these when they record a bank deposit. A hidden
            account stays on past handovers but can&apos;t be chosen.
          </CardDescription>
          <CardAction>
            <BankAccountDialog currencies={active} />
          </CardAction>
        </CardHeader>
        <CardContent>
          {accounts.isPending && <ListSkeleton rows={2} />}
          {accounts.isError && <LoadError error={accounts.error} />}
          {accounts.data &&
            (accounts.data.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No bank accounts yet. Until one is added, Admins can only hand
                cash over at the office.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Currency</TableHead>
                    <TableHead>Bank</TableHead>
                    <TableHead>Account name</TableHead>
                    <TableHead>Account number</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {accounts.data.map((a) => (
                    <BankAccountRow
                      key={a.id}
                      account={a}
                      currencies={active}
                    />
                  ))}
                </TableBody>
              </Table>
            ))}
        </CardContent>
      </Card>
    </div>
  );
}

function StatusBadge({ on, offLabel }: { on: boolean; offLabel: string }) {
  return on ? (
    <Badge variant="secondary" className="bg-primary/10 text-primary">
      In use
    </Badge>
  ) : (
    <Badge variant="secondary" className="bg-muted text-muted-foreground">
      {offLabel}
    </Badge>
  );
}

function CurrencyRow({ currency }: { currency: Currency }) {
  const update = useUpdateCurrency(currency.code);
  const turnOn = !currency.isActive;

  return (
    <>
      <TableRow>
        <TableCell className="font-medium">{currency.code}</TableCell>
        <TableCell>{currency.name}</TableCell>
        <TableCell>{currency.symbol}</TableCell>
        <TableCell className="text-right tabular-nums">
          {currency.decimalPlaces}
        </TableCell>
        <TableCell>
          <StatusBadge on={currency.isActive} offLabel="Not used" />
        </TableCell>
        <TableCell>
          <div className="flex justify-end gap-2">
            <CurrencyDialog currency={currency} />
            <Button
              variant="ghost"
              size="sm"
              disabled={update.isPending}
              onClick={() =>
                update.mutate(
                  { isActive: turnOn },
                  {
                    onSuccess: () =>
                      toast.success(
                        turnOn
                          ? `${currency.code} is in use again.`
                          : `${currency.code} is no longer used for new accounts.`,
                      ),
                  },
                )
              }
            >
              {turnOn
                ? `Use ${currency.code} again`
                : `Stop using ${currency.code}`}
            </Button>
          </div>
        </TableCell>
      </TableRow>
      {update.isError && (
        <TableRow>
          <TableCell colSpan={6}>
            <Alert variant="destructive">
              <AlertDescription>{errorMessage(update.error)}</AlertDescription>
            </Alert>
          </TableCell>
        </TableRow>
      )}
    </>
  );
}

function BankAccountRow({
  account,
  currencies,
}: {
  account: BankAccount;
  currencies: Currency[];
}) {
  const update = useUpdateBankAccount(account.id);
  const turnOn = !account.isActive;

  return (
    <>
      <TableRow>
        <TableCell className="font-medium">{account.currencyCode}</TableCell>
        <TableCell>
          {account.bankName}
          {account.branch && (
            <div className="text-xs text-muted-foreground">
              {account.branch}
            </div>
          )}
        </TableCell>
        <TableCell>{account.accountName}</TableCell>
        <TableCell className="font-mono">{account.accountNumber}</TableCell>
        <TableCell>
          <StatusBadge on={account.isActive} offLabel="Hidden" />
        </TableCell>
        <TableCell>
          <div className="flex justify-end gap-2">
            <BankAccountDialog account={account} currencies={currencies} />
            <Button
              variant="ghost"
              size="sm"
              aria-label={`${turnOn ? 'Show' : 'Hide'} ${account.bankName} ${account.accountNumber}`}
              disabled={update.isPending}
              onClick={() =>
                update.mutate(
                  { isActive: turnOn },
                  {
                    onSuccess: () =>
                      toast.success(
                        turnOn
                          ? 'Admins can choose this account again.'
                          : 'Hidden from Admins.',
                      ),
                  },
                )
              }
            >
              {turnOn ? 'Show to Admins' : 'Hide from Admins'}
            </Button>
          </div>
        </TableCell>
      </TableRow>
      {update.isError && (
        <TableRow>
          <TableCell colSpan={6}>
            <Alert variant="destructive">
              <AlertDescription>{errorMessage(update.error)}</AlertDescription>
            </Alert>
          </TableCell>
        </TableRow>
      )}
    </>
  );
}
