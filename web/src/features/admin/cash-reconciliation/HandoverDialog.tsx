import { useState } from 'react';
import { toast } from 'sonner';
import { Field } from '@/components/field';
import { NativeSelect } from '@/components/native-select';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { errorMessage } from '@/lib/api';
import { formatAmountInput, parseAmountInput } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useBankAccounts, useRecordHandover, type CashRow } from './api';

/** Decimals as the API writes the amount: "350000" -> 0, "12.50" -> 2. */
const decimalsOf = (amount: string) => amount.split('.')[1]?.length ?? 0;

/**
 * An Admin hands collected cash over at the office, or banks it. It lowers
 * their cash in hand at once; the Super Admin confirms it later.
 */
export function HandoverDialog({ held }: { held: CashRow[] }) {
  const record = useRecordHandover();
  const [open, setOpen] = useState(false);
  // One key per form, so a retry after a timeout can't hand over twice.
  const [key, setKey] = useState('');
  const [currency, setCurrency] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<'CASH' | 'BANK'>('CASH');
  const [bankAccountId, setBankAccountId] = useState('');
  const [reference, setReference] = useState('');
  const [tried, setTried] = useState(false);

  const row = held.find((r) => r.currency === currency) ?? held[0];
  const code = row?.currency ?? '';
  const decimals = row ? decimalsOf(row.cashInHand) : 0;
  const banks = useBankAccounts(code, open && method === 'BANK');
  const bank =
    banks.data?.find((b) => b.id === bankAccountId) ?? banks.data?.[0];

  const plain = parseAmountInput(amount, decimals);
  const amountError = !plain
    ? 'Enter the amount handed over.'
    : row && Number(plain) > Number(row.cashInHand)
      ? `You hold ${code} ${row.cashInHandFormatted}.`
      : undefined;
  const bankError =
    method === 'BANK' && !bank
      ? 'There is no bank account for this currency.'
      : undefined;
  const referenceError =
    method === 'BANK' && reference.trim().length < 2
      ? 'Enter the deposit slip number.'
      : undefined;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setKey(crypto.randomUUID());
          setCurrency(held[0]?.currency ?? '');
          setAmount('');
          setMethod('CASH');
          setBankAccountId('');
          setReference('');
          setTried(false);
          record.reset();
        }
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button disabled={held.length === 0}>Hand over cash</Button>
      </DialogTrigger>
      <DialogContent>
        <form
          className="space-y-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            setTried(true);
            if (amountError || bankError || referenceError || !plain) return;
            record.mutate(
              {
                idempotencyKey: key,
                currencyCode: code,
                amount: plain,
                method,
                ...(method === 'BANK'
                  ? { bankAccountId: bank!.id, reference: reference.trim() }
                  : {}),
                handedOverAt: new Date().toISOString(),
              },
              {
                onSuccess: (h) => {
                  setOpen(false);
                  toast.success(
                    `${h.currency} ${h.amountFormatted} handed over. It waits for the Super Admin to confirm.`,
                  );
                },
              },
            );
          }}
        >
          <DialogHeader>
            <DialogTitle>Hand over cash</DialogTitle>
            <DialogDescription>
              Record cash you handed in at the office or paid into the bank. It
              comes off your cash in hand now; the Super Admin confirms it once
              the money is counted.
            </DialogDescription>
          </DialogHeader>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">How</legend>
            <div className="flex gap-2">
              {(
                [
                  ['CASH', 'Cash at the office'],
                  ['BANK', 'Bank deposit'],
                ] as const
              ).map(([value, label]) => (
                <label
                  key={value}
                  className={cn(
                    'flex flex-1 cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm',
                    method === value && 'border-primary bg-primary/5',
                  )}
                >
                  <input
                    type="radio"
                    name="method"
                    value={value}
                    checked={method === value}
                    onChange={() => setMethod(value)}
                    className="accent-primary"
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              id="handover-currency"
              label="Currency"
              hint={
                row ? `You hold ${code} ${row.cashInHandFormatted}` : undefined
              }
            >
              {({ id, describedBy }) => (
                <NativeSelect
                  id={id}
                  className="w-full"
                  value={code}
                  aria-describedby={describedBy}
                  onChange={(e) => {
                    setCurrency(e.target.value);
                    setAmount('');
                    setBankAccountId('');
                  }}
                >
                  {held.map((r) => (
                    <option key={r.currency} value={r.currency}>
                      {r.currency}
                    </option>
                  ))}
                </NativeSelect>
              )}
            </Field>
            <Field
              id="handover-amount"
              label={`Amount (${code})`}
              error={tried ? amountError : undefined}
            >
              {({ id, describedBy }) => (
                <Input
                  id={id}
                  inputMode="decimal"
                  autoComplete="off"
                  className="tabular-nums"
                  value={amount}
                  onChange={(e) =>
                    setAmount(formatAmountInput(e.target.value, decimals))
                  }
                  aria-invalid={tried && !!amountError}
                  aria-describedby={describedBy}
                />
              )}
            </Field>
          </div>

          {method === 'BANK' && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                id="handover-bank"
                label="Bank account"
                error={tried || (banks.data && !bank) ? bankError : undefined}
              >
                {({ id, describedBy }) => (
                  <NativeSelect
                    id={id}
                    className="w-full"
                    value={bank?.id ?? ''}
                    disabled={!banks.data?.length}
                    aria-describedby={describedBy}
                    onChange={(e) => setBankAccountId(e.target.value)}
                  >
                    {banks.data?.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.bankName} · {b.accountNumber}
                      </option>
                    ))}
                  </NativeSelect>
                )}
              </Field>
              <Field
                id="handover-reference"
                label="Deposit slip number"
                error={tried ? referenceError : undefined}
              >
                {({ id, describedBy }) => (
                  <Input
                    id={id}
                    autoComplete="off"
                    maxLength={100}
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                    aria-invalid={tried && !!referenceError}
                    aria-describedby={describedBy}
                  />
                )}
              </Field>
            </div>
          )}

          {record.isError && (
            <Alert variant="destructive">
              <AlertDescription>{errorMessage(record.error)}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button type="submit" disabled={record.isPending}>
              {record.isPending ? 'Saving…' : 'Record handover'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
