import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { api } from '@/lib/api';

export type StaffRole = 'SUPER_ADMIN' | 'ADMIN';
export type StaffStatus = 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED';

export const ROLE_LABELS: Record<StaffRole, string> = {
  SUPER_ADMIN: 'Super Admin',
  ADMIN: 'Admin',
};

export const STAFF_STATUS_LABELS: Record<StaffStatus, string> = {
  ACTIVE: 'Active',
  SUSPENDED: 'Suspended',
  DEACTIVATED: 'Deactivated',
};

interface StaffBase {
  id: string;
  role: StaffRole;
  status: StaffStatus;
  /** Why they were suspended or deactivated. */
  statusReason: string | null;
  fullName: string;
  username: string | null;
  email: string | null;
  phone: string;
  /** Locked out after too many wrong passwords. */
  locked: boolean;
  lockedUntil: string | null;
  /** Still on a temporary password. */
  mustChangePassword: boolean;
  passwordChangedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  createdBy: { id: string; fullName: string } | null;
}

/** One row of GET /users. */
export interface StaffSummary extends StaffBase {
  activeDevices: number;
}

export interface StaffDevice {
  id: string;
  type: 'PHONE' | 'POS_TERMINAL';
  label: string | null;
  serialNumber: string | null;
  status: 'ACTIVE' | 'DEACTIVATED';
  lastSeenAt: string | null;
}

/** GET /users/:id */
export interface StaffMember extends StaffBase {
  devices: StaffDevice[];
  /** Admins only: collected cash not yet handed over, per currency. */
  cashInHand: {
    currency: string;
    cashInHand: string;
    cashInHandFormatted: string;
  }[];
}

/** POST /users and PATCH /users/:id, as the web app sends them. */
export interface AdminDetails {
  fullName: string;
  username: string;
  phone: string;
  email?: string;
}

/** The temporary password is in this answer only. */
export interface WithTemporaryPassword {
  user: StaffMember;
  temporaryPassword: string;
}

const KEY = ['staff'] as const;
const PAGE_SIZE = 25;

export function useStaffList(
  q: string,
  status: StaffStatus | undefined,
  role: StaffRole | undefined,
) {
  return useInfiniteQuery({
    queryKey: [...KEY, 'list', q, status ?? 'ALL', role ?? 'ALL'],
    queryFn: async ({ pageParam }) =>
      (
        await api.get<{ items: StaffSummary[]; nextCursor: string | null }>(
          '/users',
          {
            params: {
              q: q || undefined,
              status,
              role,
              limit: PAGE_SIZE,
              cursor: pageParam,
            },
          },
        )
      ).data,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });
}

export function useStaffMember(id: string) {
  return useQuery({
    queryKey: [...KEY, 'one', id],
    queryFn: async () => (await api.get<StaffMember>(`/users/${id}`)).data,
  });
}

/** Puts the changed member in the cache and reloads the lists. */
function useChanged() {
  const queryClient = useQueryClient();
  return (member: StaffMember) => {
    queryClient.setQueryData([...KEY, 'one', member.id], member);
    void queryClient.invalidateQueries({ queryKey: [...KEY, 'list'] });
  };
}

export function useAddAdmin() {
  const changed = useChanged();
  return useMutation({
    mutationFn: async (body: AdminDetails) =>
      (await api.post<WithTemporaryPassword>('/users', body)).data,
    onSuccess: (result) => changed(result.user),
  });
}

export function useUpdateAdmin(id: string) {
  const changed = useChanged();
  return useMutation({
    mutationFn: async (body: Partial<AdminDetails>) =>
      (await api.patch<StaffMember>(`/users/${id}`, body)).data,
    onSuccess: changed,
  });
}

/** Suspend and deactivate take a reason; it is kept with the account. */
export function useSetStatus(
  id: string,
  action: 'suspend' | 'reactivate' | 'deactivate',
) {
  const queryClient = useQueryClient();
  const changed = useChanged();
  return useMutation({
    mutationFn: async (reason?: string) =>
      (
        await api.post<StaffMember>(
          `/users/${id}/${action}`,
          reason === undefined ? undefined : { reason },
        )
      ).data,
    onSuccess: (member) => {
      changed(member);
      // Deactivating also deactivates their devices.
      if (action === 'deactivate') {
        void queryClient.invalidateQueries({ queryKey: ['devices'] });
      }
    },
  });
}

/** A new temporary password; their old one stops working and they are signed out. */
export function useResetPassword(id: string) {
  const changed = useChanged();
  return useMutation({
    mutationFn: async () =>
      (await api.post<WithTemporaryPassword>(`/users/${id}/reset-password`))
        .data,
    onSuccess: (result) => changed(result.user),
  });
}

export function useUnlock(id: string) {
  const changed = useChanged();
  return useMutation({
    mutationFn: async () =>
      (await api.post<StaffMember>(`/users/${id}/unlock`)).data,
    onSuccess: changed,
  });
}
