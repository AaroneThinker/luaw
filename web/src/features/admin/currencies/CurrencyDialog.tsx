import { zodResolver } from '@hookform/resolvers/zod';
import { Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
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
  useAddCurrency,
  useUpdateCurrency,
  type Currency,
  type CurrencyChange,
} from './api';

const schema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, '3 letters, e.g. KES'),
  name: z
    .string()
    .trim()
    .min(2, 'Enter the name, e.g. Kenyan Shilling')
    .max(50, 'At most 50 characters'),
  symbol: z
    .string()
    .trim()
    .min(1, 'Enter the symbol, e.g. KSh')
    .max(10, 'At most 10 characters'),
  decimalPlaces: z.enum(['0', '1', '2']),
});
type Values = z.input<typeof schema>;

/**
 * Add a currency, or change one's name, symbol or decimals (the code
 * can't change). Decimals set what amounts can be entered and how they
 * are shown.
 */
export function CurrencyDialog({ currency }: { currency?: Currency }) {
  const [open, setOpen] = useState(false);
  const add = useAddCurrency();
  const update = useUpdateCurrency(currency?.code ?? '');
  const mutation = currency ? update : add;
  const blank: Values = currency
    ? {
        code: currency.code,
        name: currency.name,
        symbol: currency.symbol,
        decimalPlaces: String(
          currency.decimalPlaces,
        ) as Values['decimalPlaces'],
      }
    : { code: '', name: '', symbol: '', decimalPlaces: '2' };
  const {
    register,
    handleSubmit,
    reset,
    control,
    formState: { errors, isSubmitting },
  } = useForm<Values, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: blank,
  });
  const decimals = Number(useWatch({ control, name: 'decimalPlaces' }));
  const fewerDecimals = !!currency && decimals < currency.decimalPlaces;
  // Balances and receipts were written with these decimals: the API refuses
  // to change them once savers have accounts in it.
  const decimalsFixed = !!currency?.hasAccounts;

  const onSubmit = handleSubmit(async (v) => {
    const decimalPlaces = Number(v.decimalPlaces);
    try {
      if (!currency) {
        await add.mutateAsync({
          code: v.code,
          name: v.name,
          symbol: v.symbol,
          decimalPlaces,
        });
        toast.success(`${v.code} added.`);
      } else {
        const body: CurrencyChange = {};
        if (v.name !== currency.name) body.name = v.name;
        if (v.symbol !== currency.symbol) body.symbol = v.symbol;
        if (decimalPlaces !== currency.decimalPlaces) {
          body.decimalPlaces = decimalPlaces;
        }
        if (Object.keys(body).length > 0) {
          await update.mutateAsync(body);
          toast.success(`${currency.code} saved.`);
        }
      }
      setOpen(false);
    } catch {
      // Shown from mutation.error below.
    }
  });

  const text = (
    name: 'code' | 'name' | 'symbol',
    label: string,
    props: React.ComponentProps<typeof Input> = {},
  ) => (
    <Field id={`currency-${name}`} label={label} error={errors[name]?.message}>
      {({ id, describedBy }) => (
        <Input
          id={id}
          aria-describedby={describedBy}
          aria-invalid={!!errors[name]}
          autoComplete="off"
          {...props}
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
        {currency ? (
          <Button
            variant="outline"
            size="sm"
            aria-label={`Edit ${currency.code}`}
          >
            <Pencil aria-hidden />
            Edit
          </Button>
        ) : (
          <Button size="sm">
            <Plus aria-hidden />
            Add a currency
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <DialogHeader>
            <DialogTitle>
              {currency ? `Edit ${currency.code}` : 'Add a currency'}
            </DialogTitle>
            <DialogDescription>
              {currency
                ? "The code can't change."
                : 'Savers can then open accounts in it, and Admins collect in it.'}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            {text('code', 'Code', {
              className: 'uppercase',
              maxLength: 3,
              readOnly: !!currency,
              placeholder: 'KES',
            })}
            {text('symbol', 'Symbol', { placeholder: 'KSh' })}
            <div className="sm:col-span-2">
              {text('name', 'Name', { placeholder: 'Kenyan Shilling' })}
            </div>
            <div className="sm:col-span-2">
              <Field
                id="currency-decimals"
                label="Decimal places"
                hint={
                  decimalsFixed
                    ? `Fixed: savers have accounts in ${currency.code}, and their amounts use these decimals.`
                    : 'How many decimals amounts can have: 0 for shillings, 2 for dollars.'
                }
              >
                {({ id, describedBy }) => (
                  <NativeSelect
                    id={id}
                    aria-describedby={describedBy}
                    disabled={decimalsFixed}
                    className="w-24"
                    {...register('decimalPlaces')}
                  >
                    <option value="0">0</option>
                    <option value="1">1</option>
                    <option value="2">2</option>
                  </NativeSelect>
                )}
              </Field>
            </div>
          </div>
          {fewerDecimals && (
            <Alert>
              <AlertDescription>
                Amounts already saved in {currency.code} keep their decimals,
                but they will be shown rounded to {decimals}. Only lower this if
                no amount has decimals.
              </AlertDescription>
            </Alert>
          )}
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
                : currency
                  ? 'Save currency'
                  : 'Add currency'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
