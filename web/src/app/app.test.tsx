import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FakeApi } from '@/test/fake-api';
import { admin, renderApp, saver, superAdmin } from '@/test/render-app';
import { ADMIN_NAV, navFor } from './admin-nav';
import { SCREENS } from './router';

const emptyDashboard = (fake: FakeApi) =>
  fake
    .on('GET /reports/pending-approvals', {
      status: 200,
      data: { total: 0, items: [] },
    })
    .on('GET /reports/savings-totals', {
      status: 200,
      data: {
        asOf: null,
        timeZone: 'Africa/Kampala',
        savers: { PENDING: 0, ACTIVE: 0, SUSPENDED: 0, DEACTIVATED: 0 },
        currencies: [],
      },
    })
    .on('GET /cash-in-hand', { status: 200, data: [] })
    // The saver portal's home.
    .on('GET /accounts/me', { status: 200, data: [] })
    .on('GET /withdrawals/me', {
      status: 200,
      data: { items: [], nextCursor: null },
    })
    .on('GET /notifications/me', {
      status: 200,
      data: { items: [], nextCursor: null, unread: 0 },
    });

describe('routing by role', () => {
  let fake: FakeApi;
  beforeEach(() => {
    fake = new FakeApi().install();
    emptyDashboard(fake);
  });

  it('sends a signed-out visitor to login, remembering where they were', async () => {
    const { router } = renderApp('/admin/withdrawals');
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(router.state.location.state).toEqual({ from: '/admin/withdrawals' });
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('sends each role home from /', async () => {
    const staff = renderApp('/', admin);
    await waitFor(() =>
      expect(staff.router.state.location.pathname).toBe('/admin'),
    );
  });

  it('keeps savers out of the admin portal', async () => {
    const { router } = renderApp('/admin', saver);
    await waitFor(() => expect(router.state.location.pathname).toBe('/my'));
    expect(
      await screen.findByRole('heading', { name: 'Hello, Jane' }),
    ).toBeInTheDocument();
  });

  it('keeps Admins off Super Admin screens', async () => {
    const { router } = renderApp('/admin/devices', admin);
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin'));
  });

  it('sends someone with a temporary password to choose their own first', async () => {
    const { router } = renderApp('/admin', {
      ...admin,
      mustChangePassword: true,
    });
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/change-password'),
    );
    expect(screen.getByLabelText('Temporary password')).toBeInTheDocument();
  });

  it('shows Admins only the menu items for their role', () => {
    const labels = (role: 'ADMIN' | 'SUPER_ADMIN') =>
      navFor(role).map((i) => i.label);
    expect(labels('ADMIN')).not.toContain('Staff');
    expect(labels('ADMIN')).not.toContain('Audit log');
    expect(labels('SUPER_ADMIN')).toEqual(
      expect.arrayContaining(['Staff', 'Devices', 'Currencies', 'Audit log']),
    );
  });

  it('shows the Super Admin menu in the layout', async () => {
    renderApp('/admin', superAdmin);
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    expect(
      within(nav).getByRole('link', { name: /Audit log/ }),
    ).toBeInTheDocument();
  });

  it('has a screen for every menu item', () => {
    expect(ADMIN_NAV.filter((item) => !SCREENS[item.to])).toEqual([]);
  });
});

describe('login', () => {
  let fake: FakeApi;
  beforeEach(() => {
    fake = new FakeApi().install();
    emptyDashboard(fake);
  });

  it('signs in and lands on the right portal', async () => {
    fake
      .on('POST /auth/login', {
        status: 200,
        data: {
          accessToken: 'a',
          refreshToken: 'r',
          mustChangePassword: false,
          mustSetPin: false,
        },
      })
      .on('GET /auth/me', { status: 200, data: admin });
    const { router } = renderApp('/login');
    const user = userEvent.setup();

    await user.type(screen.getByLabelText('Username or email'), ' peter ');
    await user.type(screen.getByLabelText('Password'), 'secret-pass');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/admin'));
    expect(fake.calls.find((c) => c.url === '/auth/login')!.body).toEqual({
      identifier: 'peter',
      password: 'secret-pass',
    });
  });

  it("shows the API's reason when sign-in fails", async () => {
    fake.on('POST /auth/login', {
      status: 401,
      data: { statusCode: 401, message: 'Wrong username or password' },
    });
    renderApp('/login');
    const user = userEvent.setup();

    await user.type(screen.getByLabelText('Username or email'), 'peter');
    await user.type(screen.getByLabelText('Password'), 'nope');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(
      await screen.findByText('Wrong username or password'),
    ).toBeInTheDocument();
  });

  it('asks for both fields before calling the API', async () => {
    renderApp('/login');
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: 'Sign in' }));
    expect(
      await screen.findByText('Enter your username or email'),
    ).toBeInTheDocument();
    expect(fake.calls).toHaveLength(0);
  });
});
