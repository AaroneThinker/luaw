import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { BankAccount } from '../cash-reconciliation/api';
import type { Currency } from '../savers/api';

export type { BankAccount, Currency };

/** POST /currencies */
export interface NewCurrency {
  code: string;
  name: string;
  symbol: string;
  decimalPlaces: number;
}

/** PATCH /currencies/:code */
export type CurrencyChange = Partial<Omit<NewCurrency, 'code'>> & {
  isActive?: boolean;
};

/** POST /bank-accounts */
export interface NewBankAccount {
  currencyCode: string;
  bankName: string;
  branch?: string;
  accountName: string;
  accountNumber: string;
}

/** PATCH /bank-accounts/:id */
export type BankAccountChange = Partial<
  Omit<NewBankAccount, 'currencyCode'>
> & {
  isActive?: boolean;
};

/** Every currency, the inactive ones too (Super Admin). */
export function useAllCurrencies() {
  return useQuery({
    queryKey: ['currencies', 'all'],
    queryFn: async () =>
      (await api.get<Currency[]>('/currencies', { params: { all: true } }))
        .data,
  });
}

/** Every bank account, hidden ones too (Super Admin). */
export function useAllBankAccounts() {
  return useQuery({
    queryKey: ['bank-accounts', 'all'],
    queryFn: async () => (await api.get<BankAccount[]>('/bank-accounts')).data,
  });
}

/**
 * Reloads every list of currencies (the register form, filters) and bank
 * accounts (the handover form), not only this page's.
 */
function useChanged(key: 'currencies' | 'bank-accounts') {
  const queryClient = useQueryClient();
  return () => void queryClient.invalidateQueries({ queryKey: [key] });
}

export function useAddCurrency() {
  const changed = useChanged('currencies');
  return useMutation({
    mutationFn: async (body: NewCurrency) =>
      (await api.post<Currency>('/currencies', body)).data,
    onSuccess: changed,
  });
}

export function useUpdateCurrency(code: string) {
  const changed = useChanged('currencies');
  return useMutation({
    mutationFn: async (body: CurrencyChange) =>
      (await api.patch<Currency>(`/currencies/${code}`, body)).data,
    onSuccess: changed,
  });
}

export function useAddBankAccount() {
  const changed = useChanged('bank-accounts');
  return useMutation({
    mutationFn: async (body: NewBankAccount) =>
      (await api.post<BankAccount>('/bank-accounts', body)).data,
    onSuccess: changed,
  });
}

export function useUpdateBankAccount(id: string) {
  const changed = useChanged('bank-accounts');
  return useMutation({
    mutationFn: async (body: BankAccountChange) =>
      (await api.patch<BankAccount>(`/bank-accounts/${id}`, body)).data,
    onSuccess: changed,
  });
}
