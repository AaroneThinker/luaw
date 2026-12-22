import {
  ArrowDownToLine,
  ClipboardCheck,
  Coins,
  FileText,
  HandCoins,
  LayoutDashboard,
  type LucideIcon,
  ScrollText,
  Smartphone,
  Undo2,
  UserCog,
  Users,
  Wallet,
} from 'lucide-react';
import type { Role } from '@/features/auth/auth';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Left out: every staff role. */
  roles?: Role[];
}

const SUPER: Role[] = ['SUPER_ADMIN'];

/** The admin portal's menu, in order. */
export const ADMIN_NAV: NavItem[] = [
  { to: '/admin', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/admin/savers', label: 'Savers', icon: Users },
  { to: '/admin/approvals', label: 'Approvals', icon: ClipboardCheck },
  { to: '/admin/collections', label: 'Collections', icon: HandCoins },
  { to: '/admin/withdrawals', label: 'Withdrawals', icon: ArrowDownToLine },
  { to: '/admin/reversals', label: 'Reversals', icon: Undo2 },
  { to: '/admin/cash', label: 'Cash & day end', icon: Wallet },
  { to: '/admin/reports', label: 'Reports', icon: FileText },
  { to: '/admin/users', label: 'Staff', icon: UserCog, roles: SUPER },
  { to: '/admin/devices', label: 'Devices', icon: Smartphone, roles: SUPER },
  { to: '/admin/currencies', label: 'Currencies', icon: Coins, roles: SUPER },
  {
    to: '/admin/audit-log',
    label: 'Audit log',
    icon: ScrollText,
    roles: SUPER,
  },
];

export function navFor(role: Role) {
  return ADMIN_NAV.filter((item) => !item.roles || item.roles.includes(role));
}
