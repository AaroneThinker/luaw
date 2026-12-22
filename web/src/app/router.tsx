import { createBrowserRouter, Outlet } from 'react-router';
import { DashboardPage } from '@/features/admin/dashboard/DashboardPage';
import { ChangePasswordPage } from '@/features/auth/ChangePasswordPage';
import { LoginPage } from '@/features/auth/LoginPage';
import { SaverHomePage } from '@/features/saver/dashboard/SaverHomePage';
import { ADMIN_NAV } from './admin-nav';
import { AdminLayout } from './AdminLayout';
import { ComingSoon } from './ComingSoon';
import { HomeRedirect, RequireUser } from './guards';
import { NotFound } from './NotFound';

/** Screens built so far; the rest of the menu shows "coming next". */
const BUILT: Record<string, React.ReactNode> = {
  '/admin': <DashboardPage />,
};

export const routes = [
  { path: '/login', element: <LoginPage /> },
  {
    path: '/change-password',
    element: (
      <RequireUser>
        <ChangePasswordPage />
      </RequireUser>
    ),
  },
  {
    path: '/',
    element: (
      <RequireUser>
        <HomeRedirect />
      </RequireUser>
    ),
  },
  {
    path: '/admin',
    element: (
      <RequireUser roles={['SUPER_ADMIN', 'ADMIN']}>
        <AdminLayout />
      </RequireUser>
    ),
    children: ADMIN_NAV.map((item) => {
      const page = BUILT[item.to] ?? <ComingSoon title={item.label} />;
      const element = item.roles ? (
        <RequireUser roles={item.roles}>{page}</RequireUser>
      ) : (
        page
      );
      return item.to === '/admin'
        ? { index: true, element }
        : { path: item.to.slice('/admin/'.length), element };
    }),
  },
  {
    path: '/my',
    element: (
      <RequireUser roles={['SAVER']}>
        <Outlet />
      </RequireUser>
    ),
    children: [{ index: true, element: <SaverHomePage /> }],
  },
  { path: '*', element: <NotFound /> },
];

export const router = createBrowserRouter(routes);
