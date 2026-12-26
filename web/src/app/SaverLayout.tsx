import {
  ArrowDownToLine,
  Bell,
  House,
  LogOut,
  QrCode,
  UserRound,
} from 'lucide-react';
import { NavLink, useNavigate } from 'react-router';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useAuth, useMe } from '@/features/auth/auth';
import { useUnreadCount } from '@/features/saver/api';
import { cn } from '@/lib/utils';
import { PageOutlet } from './PageOutlet';

const TABS = [
  { to: '/my', label: 'Home', icon: House, end: true },
  { to: '/my/withdrawals', label: 'Withdraw', icon: ArrowDownToLine },
  { to: '/my/messages', label: 'Messages', icon: Bell },
  { to: '/my/card', label: 'My card', icon: QrCode },
];

/**
 * The saver portal's frame: a short header with the menu, and the page.
 * Made for phones first: the tabs fit across a small screen.
 */
export function SaverLayout() {
  const user = useMe().data!;
  const { logout } = useAuth();
  const navigate = useNavigate();
  const unread = useUnreadCount().data ?? 0;

  const signOut = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-svh bg-muted/30">
      <header className="border-b bg-background print:hidden">
        <div className="mx-auto flex h-14 max-w-4xl items-center gap-2 px-4">
          <span className="font-semibold">LUAW Savings</span>
          <div className="flex-1" />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="gap-2">
                <UserRound aria-hidden />
                <span className="hidden sm:inline">{user.fullName}</span>
                <span className="sr-only sm:hidden">Your account</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel>
                <div className="font-medium">{user.fullName}</div>
                {user.username && (
                  <div className="text-xs font-normal text-muted-foreground">
                    {user.username}
                  </div>
                )}
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => navigate('/change-password')}>
                Change password
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void signOut()}>
                <LogOut /> Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <nav
          aria-label="Main"
          className="mx-auto flex max-w-4xl gap-1 overflow-x-auto px-2"
        >
          {TABS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                cn(
                  // Icons from sm up: on a phone the four labels fit across.
                  'flex items-center gap-2 border-b-2 px-2.5 py-2.5 text-sm font-medium whitespace-nowrap transition-colors sm:px-3',
                  isActive
                    ? 'border-primary text-foreground'
                    : 'border-transparent text-muted-foreground hover:text-foreground',
                )
              }
            >
              <Icon className="hidden size-4 sm:block" aria-hidden />
              {label}
              {to === '/my/messages' && unread > 0 && ' '}
              {to === '/my/messages' && unread > 0 && (
                <span className="rounded-full bg-primary px-1.5 text-xs text-primary-foreground tabular-nums">
                  {unread} <span className="sr-only">unread</span>
                </span>
              )}
            </NavLink>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-4xl p-4 sm:p-6">
        <PageOutlet />
      </main>
    </div>
  );
}
