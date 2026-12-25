import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { StaffSummary } from '../users/api';

export type DeviceType = 'PHONE' | 'POS_TERMINAL';
export type DeviceStatus = 'ACTIVE' | 'DEACTIVATED';

export const DEVICE_TYPE_LABELS: Record<DeviceType, string> = {
  PHONE: 'Phone',
  POS_TERMINAL: 'POS terminal',
};

/** GET /devices/:id, and each row of GET /devices. */
export interface Device {
  id: string;
  type: DeviceType;
  serialNumber: string;
  vendor: string | null;
  model: string | null;
  label: string | null;
  status: DeviceStatus;
  /** The Admin (or Super Admin) who uses it. */
  agent: { id: string; fullName: string; username: string | null };
  /** Set up on the device with a setup code, so it can sign in. */
  linked: boolean;
  biometricLogin: boolean;
  enrolledAt: string | null;
  /** A setup code was given and hasn't been used or expired. */
  setupCodePending: boolean;
  lastSeenAt: string | null;
  deactivatedAt: string | null;
  deactivationReason: string | null;
  createdAt: string;
}

/** What a device is called: its label, or its serial number. */
export function deviceName(d: Pick<Device, 'label' | 'serialNumber'>) {
  return d.label ?? d.serialNumber;
}

/** The setup code is in this answer only. */
export interface WithSetupCode extends Device {
  enrollmentCode: string;
  enrollmentExpiresAt: string;
}

/** POST /devices, as the web app sends it. */
export interface NewDevice {
  agentId: string;
  type: DeviceType;
  serialNumber: string;
  label?: string;
  vendor?: string;
  model?: string;
}

export interface DeviceFilters {
  status?: DeviceStatus;
  type?: DeviceType;
  agentId?: string;
}

const KEY = ['devices'] as const;
const PAGE_SIZE = 25;

export function useDevices(filters: DeviceFilters) {
  return useInfiniteQuery({
    queryKey: [...KEY, 'list', filters],
    queryFn: async ({ pageParam }) =>
      (
        await api.get<{ items: Device[]; nextCursor: string | null }>(
          '/devices',
          { params: { ...filters, limit: PAGE_SIZE, cursor: pageParam } },
        )
      ).data,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });
}

export function useDevice(id: string) {
  return useQuery({
    queryKey: [...KEY, 'one', id],
    queryFn: async () => (await api.get<Device>(`/devices/${id}`)).data,
  });
}

/**
 * Staff who can be given a device: active Admins and Super Admins, A to Z.
 * Kept under the staff lists so adding or suspending someone reloads it.
 */
export function useActiveStaff() {
  return useQuery({
    queryKey: ['staff', 'list', 'active-for-devices'],
    queryFn: async () =>
      (
        await api.get<{ items: StaffSummary[] }>('/users', {
          params: { status: 'ACTIVE', limit: 100 },
        })
      ).data.items,
    staleTime: 60_000,
  });
}

/** The device in the cache; the lists and staff pages (they list devices) reloaded. */
function useChanged() {
  const queryClient = useQueryClient();
  return (device: Device) => {
    queryClient.setQueryData([...KEY, 'one', device.id], device);
    void queryClient.invalidateQueries({ queryKey: [...KEY, 'list'] });
    void queryClient.invalidateQueries({ queryKey: ['staff'] });
  };
}

export function useRegisterDevice() {
  const changed = useChanged();
  return useMutation({
    mutationFn: async (body: NewDevice) =>
      (await api.post<WithSetupCode>('/devices', body)).data,
    onSuccess: changed,
  });
}

/** Lost or retired: signed out at once, and it can't sign in or record anything. */
export function useDeactivateDevice(id: string) {
  const changed = useChanged();
  return useMutation({
    mutationFn: async (reason: string) =>
      (await api.post<Device>(`/devices/${id}/deactivate`, { reason })).data,
    onSuccess: changed,
  });
}

/**
 * A new setup code. The device is unlinked and signed out until it is set
 * up again with it. Brings a deactivated device back; with `agentId`, it
 * goes to that Admin.
 */
export function useNewSetupCode(id: string) {
  const changed = useChanged();
  return useMutation({
    mutationFn: async (agentId?: string) =>
      (
        await api.post<WithSetupCode>(
          `/devices/${id}/enrollment-code`,
          agentId ? { agentId } : {},
        )
      ).data,
    onSuccess: changed,
  });
}
