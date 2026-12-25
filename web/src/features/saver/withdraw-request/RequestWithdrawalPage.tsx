import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { Field } from '@/components/field';
import { NativeSelect } from '@/components/native-select';
import { ListSkeleton, LoadError } from '@/components/states';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { errorMessage } from '@/lib/api';
import { formatAmountInput, parseAmountInput } from '@/lib/format';
import {
  useDecimalPlaces,
  useMyAccounts,
  useRequestMyWithdrawal,
} from '../api';

/** Exact enough for amounts with at most 2 decimals. */
const moreThan = (a: string, b: string) => Number(a) > Number(b);

/**
 * The saver asks to withdraw. It can't be more than what is available;
 * once approved, they collect the cash at the office.
 */
export function RequestWithdrawalPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const accounts = useMyAccounts();
  const decimalsOf = useDecimalPlaces();
  const request = useRequestMyWithdrawal();
  const usable =
    accounts.data?.filter(
      (a) => a.status === 'ACTIVE' && Number(a.available) > 0,
    ) ?? [];
  const [picked, setPicked] = useState(params.get('account') ?? '');
  const account = usable.find((a) => a.id === picked) ?? usable[0];
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);

  const decimals =
    (account && decimalsOf(account.currency)) ??
    (account?.available.includes('.') ? 2 : 0);
  const plain = parseAmountInput(amount, decimals);
  const amountError = !account
    ? undefined
    : !plain
      ? 'Enter how much you want to withdraw.'
      : moreThan(plain, account.available)
        ? `You can withdraw at most ${account.currency} ${account.availableFormatted}.`
        : undefined;

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <Button variant="ghost" size="sm" asChild>
        <Link to="/my/withdrawals">
          <ArrowLeft aria-hidden />
          Your requests
        </Link>
      </Button>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Ask to withdraw
        </h1>
        <p className="text-sm text-muted-foreground">
          The office approves it, then you collect the cash there. Nothing
          leaves your savings until you are paid.
        </p>
      </div>

      {accounts.isPending && <ListSkeleton rows={3} />}
      {accounts.isError && <LoadError error={accounts.error} />}
      {accounts.data && usable.length === 0 && (
        <Alert>
          <AlertDescription>
            There is nothing to withdraw right now. Money held for requests not
            yet paid out can&apos;t be asked for again.
          </AlertDescription>
        </Alert>
      )}
      {account && (
        <form
          noValidate
          className="space-y-6"
          onSubmit={(e) => {
            e.preventDefault();
            setTried(true);
            if (amountError || !plain) return;
            request.mutate(
              {
                accountId: account.id,
                amount: plain,
                ...(note.trim() ? { note: note.trim() } : {}),
              },
              {
                onSuccess: () => {
                  toast.success(
                    "Request sent. We'll let you know when it is approved.",
                  );
                  navigate('/my/withdrawals', { replace: true });
                },
              },
            );
          }}
        >
          <Card>
            <CardContent className="space-y-4">
              {usable.length > 1 && (
                <Field id="withdraw-account" label="From">
                  {({ id }) => (
                    <NativeSelect
                      id={id}
                      className="w-full"
                      value={account.id}
                      onChange={(e) => {
                        setPicked(e.target.value);
                        setAmount('');
                      }}
                    >
                      {usable.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.currency} savings · {a.accountNumber}
                        </option>
                      ))}
                    </NativeSelect>
                  )}
                </Field>
              )}
              <p className="text-sm">
                You can withdraw up to{' '}
                <span className="font-medium tabular-nums">
                  {account.currency} {account.availableFormatted}
                </span>
                {usable.length === 1 && ` from ${account.accountNumber}`}.
              </p>
              <Field
                id="withdraw-amount"
                label={`Amount (${account.currency})`}
                error={tried ? amountError : undefined}
              >
                {({ id, describedBy }) => (
                  <Input
                    id={id}
                    inputMode="decimal"
                    autoComplete="off"
                    className="text-lg tabular-nums"
                    value={amount}
                    onChange={(e) =>
                      setAmount(formatAmountInput(e.target.value, decimals))
                    }
                    aria-invalid={tried && !!amountError}
                    aria-describedby={describedBy}
                  />
                )}
              </Field>
              <Field id="withdraw-note" label="What it is for (optional)">
                {({ id }) => (
                  <Textarea
                    id={id}
                    value={note}
                    maxLength={255}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="For example: school fees"
                  />
                )}
              </Field>
            </CardContent>
          </Card>
          {request.isError && (
            <Alert variant="destructive">
              <AlertDescription>{errorMessage(request.error)}</AlertDescription>
            </Alert>
          )}
          <Button type="submit" disabled={request.isPending}>
            {request.isPending ? 'Sending…' : 'Send request'}
          </Button>
        </form>
      )}
    </div>
  );
}
