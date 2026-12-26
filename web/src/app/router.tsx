import { createBrowserRouter } from 'react-router';
import { AuditLogPage } from '@/features/admin/audit-log/AuditLogPage';
import { ApprovalsPage } from '@/features/admin/approvals/ApprovalsPage';
import { CashPage } from '@/features/admin/cash-reconciliation/CashPage';
import { CollectionPage } from '@/features/admin/collections/CollectionPage';
import { CollectionsPage } from '@/features/admin/collections/CollectionsPage';
import { DevicePage } from '@/features/admin/devices/DevicePage';
import { DevicesPage } from '@/features/admin/devices/DevicesPage';
import { RegisterDevicePage } from '@/features/admin/devices/RegisterDevicePage';
import { LimitsPage } from '@/features/admin/collections/LimitsPage';
import { CurrenciesPage } from '@/features/admin/currencies/CurrenciesPage';
import { DashboardPage } from '@/features/admin/dashboard/DashboardPage';
import { ReportsPage } from '@/features/admin/reports/ReportsPage';
import { StatementPage } from '@/features/admin/reports/StatementPage';
import { RegisterSaverPage } from '@/features/admin/savers/RegisterSaverPage';
import { SaverPage } from '@/features/admin/savers/SaverPage';
import { SaversPage } from '@/features/admin/savers/SaversPage';
import { ReversalPage } from '@/features/admin/reversals/ReversalPage';
import { ReversalsPage } from '@/features/admin/reversals/ReversalsPage';
import { AddAdminPage } from '@/features/admin/users/AddAdminPage';
import { StaffMemberPage } from '@/features/admin/users/StaffMemberPage';
import { StaffPage } from '@/features/admin/users/StaffPage';
import { WithdrawalPage } from '@/features/admin/withdrawals/WithdrawalPage';
import { WithdrawalsPage } from '@/features/admin/withdrawals/WithdrawalsPage';
import { ChangePasswordPage } from '@/features/auth/ChangePasswordPage';
import { LoginPage } from '@/features/auth/LoginPage';
import { MyCardPage } from '@/features/saver/card/MyCardPage';
import { SaverHomePage } from '@/features/saver/dashboard/SaverHomePage';
import { MessagesPage } from '@/features/saver/notifications/MessagesPage';
import { AccountPage } from '@/features/saver/transactions/AccountPage';
import { RequestWithdrawalPage } from '@/features/saver/withdraw-request/RequestWithdrawalPage';
import { MyWithdrawalsPage } from '@/features/saver/withdraw-request/MyWithdrawalsPage';
import { ADMIN_NAV } from './admin-nav';
import { AdminLayout } from './AdminLayout';
import { SaverLayout } from './SaverLayout';
import { HomeRedirect, RequireUser } from './guards';
import { NotFound } from './NotFound';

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
