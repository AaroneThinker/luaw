import { zodResolver } from '@hookform/resolvers/zod';
import { Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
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
import {
  useAddBankAccount,
  useUpdateBankAccount,
  type BankAccount,
  type BankAccountChange,
  type Currency,
  type NewBankAccount,
} from './api';

const between = (min: number, max: number, empty: string) =>
  z
    .string()
    .trim()
    .min(min, min === 2 ? empty : `${empty} (at least ${min} characters)`)
    .max(max, `At most ${max} characters`);

const schema = z.object({
  currencyCode: z.string().min(1, 'Choose the currency'),
  bankName: between(2, 100, 'Enter the bank, e.g. Stanbic Bank'),
  branch: z.union([z.literal(''), between(2, 100, 'At least 2 characters')]),
  accountName: between(2, 150, 'Enter the name on the account'),
  accountNumber: between(4, 50, 'Enter the account number'),
});
type Values = z.input<typeof schema>;

/**
 * Add a bank account Admins can bank collected cash into, or change one's
 * details. Its currency can't change.
 */
export function BankAccountDialog({
  account,
  currencies,
}: {
  account?: BankAccount;
  /** Active currencies, for a new account. */
  currencies: Currency[];
}) {
  const [open, setOpen] = useState(false);
  const add = useAddBankAccount();
  const update = useUpdateBankAccount(account?.id ?? '');
  const mutation = account ? update : add;
  const blank: Values = account
    ? {
        currencyCode: account.currencyCode,
        bankName: account.bankName,
        branch: account.branch ?? '',
        accountName: account.accountName,
        accountNumber: account.accountNumber,
      }
    : {
        currencyCode: currencies.length === 1 ? currencies[0]!.code : '',
        bankName: '',
        branch: '',
        accountName: '',
        accountNumber: '',
      };
  // The API can change a branch but not remove one.
  const rules = account?.branch
    ? schema.refine((v) => v.branch !== '', {
        path: ['branch'],
        message: "A branch can't be removed, only changed",
      })
    : schema;
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<Values, unknown, z.output<typeof schema>>({
    resolver: zodResolver(rules),
    defaultValues: blank,
  });

  const onSubmit = handleSubmit(async (v) => {
    try {
      if (!account) {
        const body: NewBankAccount = {
          currencyCode: v.currencyCode,
          bankName: v.bankName,
          accountName: v.accountName,
          accountNumber: v.accountNumber,
        };
        if (v.branch) body.branch = v.branch;
        await add.mutateAsync(body);
        toast.success('Bank account added.');
      } else {
        const body: BankAccountChange = {};
        if (v.bankName !== account.bankName) body.bankName = v.bankName;
        if (v.branch && v.branch !== account.branch) body.branch = v.branch;
        if (v.accountName !== account.accountName) {
          body.accountName = v.accountName;
        }
        if (v.accountNumber !== account.accountNumber) {
          body.accountNumber = v.accountNumber;
        }
        if (Object.keys(body).length > 0) {
          await update.mutateAsync(body);
          toast.success('Bank account saved.');
        }
      }
      setOpen(false);
    } catch {
      // Shown from mutation.error below.
    }
  });

  const text = (
    name: Exclude<keyof Values, 'currencyCode'>,
    label: string,
    placeholder: string,
  ) => (
    <Field id={`bank-${name}`} label={label} error={errors[name]?.message}>
      {({ id, describedBy }) => (
        <Input
          id={id}
          aria-describedby={describedBy}
          aria-invalid={!!errors[name]}
          autoComplete="off"
          placeholder={placeholder}
          {...register(name)}
        />
      )}
    </Field>
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (isSubmitting) return;
        setOpen(next);
        if (next) {
          reset(blank);
          mutation.reset();
        }
      }}
    >
      <DialogTrigger asChild>
        {account ? (
          <Button
            variant="outline"
            size="sm"
            aria-label={`Edit ${account.bankName} ${account.accountNumber}`}
          >
            <Pencil aria-hidden />
            Edit
          </Button>
        ) : (
          <Button size="sm" disabled={currencies.length === 0}>
            <Plus aria-hidden />
            Add a bank account
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <DialogHeader>
            <DialogTitle>
              {account ? 'Edit bank account' : 'Add a bank account'}
            </DialogTitle>
            <DialogDescription>
              {account
                ? `A ${account.currencyCode} account. Its currency can't change.`
                : 'Admins can then bank collected cash into it and record the deposit as a handover.'}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            {!account && (
              <div className="sm:col-span-2">
                <Field
                  id="bank-currencyCode"
                  label="Currency"
                  error={errors.currencyCode?.message}
                >
                  {({ id, describedBy }) => (
                    <NativeSelect
                      id={id}
                      aria-describedby={describedBy}
                      aria-invalid={!!errors.currencyCode}
                      className="w-full"
                      {...register('currencyCode')}
                    >
                      <option value="">Choose a currency</option>
                      {currencies.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.code} · {c.name}
                        </option>
                      ))}
                    </NativeSelect>
                  )}
                </Field>
              </div>
            )}
            {text('bankName', 'Bank', 'Stanbic Bank')}
            {text('branch', 'Branch (optional)', 'Kampala Road')}
            <div className="sm:col-span-2">
              {text('accountName', 'Account name', 'LUAW Savings Group')}
            </div>
            <div className="sm:col-span-2">
              {text('accountNumber', 'Account number', '9030012345678')}
            </div>
          </div>
          {mutation.isError && (
            <Alert variant="destructive">
              <AlertDescription>
                {errorMessage(mutation.error)}
              </AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting
                ? 'Saving…'
                : account
                  ? 'Save bank account'
                  : 'Add bank account'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
