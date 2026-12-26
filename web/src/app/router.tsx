import { createBrowserRouter } from 'react-router';
import { ChangePasswordPage } from '@/features/auth/ChangePasswordPage';
import { LoginPage } from '@/features/auth/LoginPage';
import { ADMIN_NAV } from './admin-nav';
import { AdminLayout } from './AdminLayout';
import { SaverLayout } from './SaverLayout';
import { HomeRedirect, RequireUser } from './guards';
import { lazyPage } from './lazy-page';
import { NotFound } from './NotFound';

// Each page downloads the first time it is opened (see lazy-page.ts).
const AuditLogPage = lazyPage(
  () => import('@/features/admin/audit-log/AuditLogPage'),
  'AuditLogPage',
);
const ApprovalsPage = lazyPage(
  () => import('@/features/admin/approvals/ApprovalsPage'),
  'ApprovalsPage',
);
const CashPage = lazyPage(
  () => import('@/features/admin/cash-reconciliation/CashPage'),
  'CashPage',
);
const CollectionPage = lazyPage(
  () => import('@/features/admin/collections/CollectionPage'),
  'CollectionPage',
);
const CollectionsPage = lazyPage(
  () => import('@/features/admin/collections/CollectionsPage'),
  'CollectionsPage',
);
const DevicePage = lazyPage(
  () => import('@/features/admin/devices/DevicePage'),
  'DevicePage',
);
const DevicesPage = lazyPage(
  () => import('@/features/admin/devices/DevicesPage'),
  'DevicesPage',
);
const RegisterDevicePage = lazyPage(
  () => import('@/features/admin/devices/RegisterDevicePage'),
  'RegisterDevicePage',
);
const LimitsPage = lazyPage(
  () => import('@/features/admin/collections/LimitsPage'),
  'LimitsPage',
);
const CurrenciesPage = lazyPage(
  () => import('@/features/admin/currencies/CurrenciesPage'),
  'CurrenciesPage',
);
const DashboardPage = lazyPage(
  () => import('@/features/admin/dashboard/DashboardPage'),
  'DashboardPage',
);
const ReportsPage = lazyPage(
  () => import('@/features/admin/reports/ReportsPage'),
  'ReportsPage',
);
const StatementPage = lazyPage(
  () => import('@/features/admin/reports/StatementPage'),
  'StatementPage',
);
const RegisterSaverPage = lazyPage(
  () => import('@/features/admin/savers/RegisterSaverPage'),
  'RegisterSaverPage',
);
const SaverPage = lazyPage(
  () => import('@/features/admin/savers/SaverPage'),
  'SaverPage',
);
const SaversPage = lazyPage(
  () => import('@/features/admin/savers/SaversPage'),
  'SaversPage',
);
const ReversalPage = lazyPage(
  () => import('@/features/admin/reversals/ReversalPage'),
  'ReversalPage',
);
const ReversalsPage = lazyPage(
  () => import('@/features/admin/reversals/ReversalsPage'),
  'ReversalsPage',
);
const AddAdminPage = lazyPage(
  () => import('@/features/admin/users/AddAdminPage'),
  'AddAdminPage',
);
const StaffMemberPage = lazyPage(
  () => import('@/features/admin/users/StaffMemberPage'),
  'StaffMemberPage',
);
const StaffPage = lazyPage(
  () => import('@/features/admin/users/StaffPage'),
  'StaffPage',
);
const WithdrawalPage = lazyPage(
  () => import('@/features/admin/withdrawals/WithdrawalPage'),
  'WithdrawalPage',
);
const WithdrawalsPage = lazyPage(
  () => import('@/features/admin/withdrawals/WithdrawalsPage'),
  'WithdrawalsPage',
);
const MyCardPage = lazyPage(
  () => import('@/features/saver/card/MyCardPage'),
  'MyCardPage',
);
const SaverHomePage = lazyPage(
  () => import('@/features/saver/dashboard/SaverHomePage'),
  'SaverHomePage',
);
const MessagesPage = lazyPage(
  () => import('@/features/saver/notifications/MessagesPage'),
  'MessagesPage',
);
const AccountPage = lazyPage(
  () => import('@/features/saver/transactions/AccountPage'),
  'AccountPage',
);
const RequestWithdrawalPage = lazyPage(
  () => import('@/features/saver/withdraw-request/RequestWithdrawalPage'),
  'RequestWithdrawalPage',
);
const MyWithdrawalsPage = lazyPage(
  () => import('@/features/saver/withdraw-request/MyWithdrawalsPage'),
  'MyWithdrawalsPage',
);

/** The screen for each item of the admin menu. */
export const SCREENS: Record<string, React.ReactNode> = {
  '/admin': <DashboardPage />,
  '/admin/savers': <SaversPage />,
  '/admin/approvals': <ApprovalsPage />,
  '/admin/collections': <CollectionsPage />,
  '/admin/withdrawals': <WithdrawalsPage />,
  '/admin/reversals': <ReversalsPage />,
  '/admin/cash': <CashPage />,
  '/admin/reports': <ReportsPage />,
  '/admin/users': <StaffPage />,
  '/admin/devices': <DevicesPage />,
  '/admin/currencies': <CurrenciesPage />,
  '/admin/audit-log': <AuditLogPage />,
};

/** Admin pages that aren't menu items, such as one withdrawal. */
const ADMIN_PAGES = [
  { path: 'collections/limits', element: <LimitsPage /> },
  { path: 'collections/:id', element: <CollectionPage /> },
  { path: 'savers/new', element: <RegisterSaverPage /> },
  { path: 'savers/:id', element: <SaverPage /> },
  {
    path: 'savers/:id/accounts/:accountId/statement',
    element: <StatementPage />,
  },
  { path: 'withdrawals/:id', element: <WithdrawalPage /> },
  { path: 'reversals/:id', element: <ReversalPage /> },
  {
    path: 'users/new',
    element: (
      <RequireUser roles={['SUPER_ADMIN']}>
        <AddAdminPage />
      </RequireUser>
    ),
  },
  {
    path: 'users/:id',
    element: (
      <RequireUser roles={['SUPER_ADMIN']}>
        <StaffMemberPage />
      </RequireUser>
    ),
  },
  {
    path: 'devices/new',
    element: (
      <RequireUser roles={['SUPER_ADMIN']}>
        <RegisterDevicePage />
      </RequireUser>
    ),
  },
  {
    path: 'devices/:id',
    element: (
      <RequireUser roles={['SUPER_ADMIN']}>
        <DevicePage />
      </RequireUser>
    ),
  },
];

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
    children: [
      ...ADMIN_NAV.map((item) => {
        const page = SCREENS[item.to];
        if (!page) throw new Error(`No screen for the menu item ${item.to}`);
        const element = item.roles ? (
          <RequireUser roles={item.roles}>{page}</RequireUser>
        ) : (
          page
        );
        return item.to === '/admin'
          ? { index: true, element }
          : { path: item.to.slice('/admin/'.length), element };
      }),
      ...ADMIN_PAGES,
    ],
  },
  {
    path: '/my',
    element: (
      <RequireUser roles={['SAVER']}>
        <SaverLayout />
      </RequireUser>
    ),
    children: [
      { index: true, element: <SaverHomePage /> },
      { path: 'accounts/:accountId', element: <AccountPage /> },
      {
        path: 'accounts/:accountId/statement',
        element: <StatementPage mine />,
      },
      { path: 'withdrawals', element: <MyWithdrawalsPage /> },
      { path: 'withdrawals/new', element: <RequestWithdrawalPage /> },
      { path: 'messages', element: <MessagesPage /> },
      { path: 'card', element: <MyCardPage /> },
    ],
  },
  { path: '*', element: <NotFound /> },
];

export const router = createBrowserRouter(routes);
