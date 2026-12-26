import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { API_BASE, api } from '@/lib/api';

export type SaverStatus = 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED';

export const SAVER_STATUS_LABELS: Record<SaverStatus, string> = {
  PENDING: 'Waiting for approval',
  ACTIVE: 'Active',
  SUSPENDED: 'Suspended',
  DEACTIVATED: 'Deactivated',
};

/** One row of GET /savers. */
export interface SaverSummary {
  id: string;
  status: SaverStatus;
  fullName: string;
  username: string | null;
  phone: string;
  createdAt: string;
  customerNumber: string | null;
  area: string | null;
}

export interface Account {
  id: string;
  accountNumber: string;
  currency: string;
  status: 'ACTIVE' | 'FROZEN' | 'CLOSED';
  balance: string;
  balanceFormatted: string;
  /** What can still be asked for: the balance less requests not yet paid. */
  available: string;
  availableFormatted: string;
}

/** GET /savers/:id */
export interface Saver {
  id: string;
  status: SaverStatus;
  fullName: string;
  username: string | null;
  email: string | null;
  phone: string;
  phoneVerified: boolean;
  createdAt: string;
  customerNumber: string | null;
  qrCode: string | null;
  nfcCardUid: string | null;
  nationalId: string | null;
  area: string | null;
  photoUrl: string | null;
  nationalIdPhotoUrl: string | null;
  nextOfKin: {
    name: string | null;
    phone: string | null;
    relationship: string | null;
  };
  preferredCurrency: string | null;
  registeredById: string | null;
  registeredAt: string | null;
  approvedById: string | null;
  approvedAt: string | null;
  accounts: Account[];
}

/** GET /currencies: the active ones. */
export interface Currency {
  code: string;
  name: string;
  symbol: string;
  decimalPlaces: number;
  isActive: boolean;
  /** Only in the Super Admin's full list: savings accounts use it. */
  hasAccounts?: boolean;
}

/** POST /savers, as the web app sends it. */
export interface NewSaver {
  fullName: string;
  phone: string;
  currencies: string[];
  preferredCurrency?: string;
  username?: string;
  email?: string;
  nationalId?: string;
  area?: string;
  nextOfKinName?: string;
  nextOfKinPhone?: string;
  nextOfKinRelationship?: string;
}

export type PhotoKind = 'photo' | 'id-photo';

const KEY = ['savers'] as const;
const PAGE_SIZE = 25;

export function useSavers(q: string, status: SaverStatus | undefined) {
  return useInfiniteQuery({
    queryKey: [...KEY, 'list', q, status ?? 'ALL'],
    queryFn: async ({ pageParam }) =>
      (
        await api.get<{ items: SaverSummary[]; nextCursor: string | null }>(
          '/savers',
          {
            params: {
              q: q || undefined,
              status,
              limit: PAGE_SIZE,
              cursor: pageParam,
            },
          },
        )
      ).data,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    // Keep the old rows on screen while a new search loads.
    placeholderData: keepPreviousData,
  });
}

export function useSaver(id: string) {
  return useQuery({
    queryKey: [...KEY, 'one', id],
    queryFn: async () => (await api.get<Saver>(`/savers/${id}`)).data,
  });
}

export function useCurrencies() {
  return useQuery({
    queryKey: ['currencies'],
    queryFn: async () => (await api.get<Currency[]>('/currencies')).data,
    staleTime: 5 * 60_000,
  });
}

export function useRegisterSaver() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: NewSaver) =>
      (await api.post<Saver>('/savers', body)).data,
    onSuccess: (saver) => {
      queryClient.setQueryData([...KEY, 'one', saver.id], saver);
      void queryClient.invalidateQueries({ queryKey: [...KEY, 'list'] });
    },
  });
}

/** Reloads one saver (and the lists) after a change. */
function useRefreshSaver(id: string) {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: [...KEY, 'one', id] });
    void queryClient.invalidateQueries({ queryKey: [...KEY, 'list'] });
  };
}

export function useOpenAccount(saverId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (currencyCode: string) =>
      (
        await api.post<Account[]>(`/savers/${saverId}/accounts`, {
          currencyCode,
        })
      ).data,
    onSuccess: (accounts) => {
      queryClient.setQueryData<Saver>([...KEY, 'one', saverId], (old) =>
        old ? { ...old, accounts } : old,
      );
    },
  });
}

/** Texts a code to the saver's phone; they read it out to confirm it. */
export function useSendPhoneCode(saverId: string) {
  return useMutation({
    mutationFn: async () =>
      (
        await api.post<{ sentTo: string; expiresAt: string }>(
          `/savers/${saverId}/phone-verification`,
        )
      ).data,
  });
}

export function useConfirmPhone(saverId: string) {
  const refresh = useRefreshSaver(saverId);
  return useMutation({
    mutationFn: async (code: string) =>
      (
        await api.post(`/savers/${saverId}/phone-verification/confirm`, {
          code,
        })
      ).data,
    onSuccess: refresh,
  });
}

export function useUploadPhoto(saverId: string, kind: PhotoKind) {
  const refresh = useRefreshSaver(saverId);
  return useMutation({
    mutationFn: async (file: File) => {
      const form = new FormData();
      form.append('file', file);
      return (await api.put(`/savers/${saverId}/${kind}`, form)).data;
    },
    onSuccess: refresh,
  });
}

/** Staff ask to withdraw for a saver without the app; the saver gets an SMS. */
export function useRequestWithdrawal(saverId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: {
      accountId: string;
      amount: string;
      note?: string;
    }) => (await api.post<{ id: string }>('/withdrawals', body)).data,
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: [...KEY, 'one', saverId],
      });
      void queryClient.invalidateQueries({ queryKey: ['withdrawals'] });
      void queryClient.invalidateQueries({
        queryKey: ['reports', 'pending-approvals'],
      });
    },
  });
}

/**
 * Saver images need the bearer token, so they can't go straight into an
 * <img src>. This fetches one and gives back a local URL for it. Each
 * upload has its own URL (`?v=`), so a fetched image never changes.
 */
export function useAuthImage(url: string | null) {
  const path = url?.startsWith(API_BASE) ? url.slice(API_BASE.length) : url;
  const image = useQuery({
    queryKey: ['image', path],
    queryFn: async () =>
      URL.createObjectURL(
        (await api.get<Blob>(path!, { responseType: 'blob' })).data,
      ),
    enabled: !!path,
    staleTime: Infinity,
  });
  return { src: path ? (image.data ?? null) : null, isError: image.isError };
}

/** After approving or rejecting a sign-up: this saver, the lists, the count. */
function useReviewed() {
  const queryClient = useQueryClient();
  return (saver: Saver) => {
    queryClient.setQueryData([...KEY, 'one', saver.id], saver);
    void queryClient.invalidateQueries({ queryKey: [...KEY, 'list'] });
    void queryClient.invalidateQueries({
      queryKey: ['reports', 'pending-approvals'],
    });
  };
}

/** Approves a sign-up from the app; the saver is told in the app. */
export function useApproveSaver(saverId: string) {
  const reviewed = useReviewed();
  return useMutation({
    mutationFn: async () =>
      (await api.post<Saver>(`/savers/${saverId}/approve`)).data,
    onSuccess: reviewed,
  });
}

/** Rejects a sign-up: deactivated, never deleted. The reason is audited. */
export function useRejectSaver(saverId: string) {
  const reviewed = useReviewed();
  return useMutation({
    mutationFn: async (reason: string) =>
      (await api.post<Saver>(`/savers/${saverId}/reject`, { reason })).data,
    onSuccess: reviewed,
  });
}
