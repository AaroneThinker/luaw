import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FakeApi } from '@/test/fake-api';
import { admin, renderApp, superAdmin } from '@/test/render-app';
import type { StaffMember, StaffSummary } from './api';

const summary: StaffSummary = {
  id: 'admin-2',
  role: 'ADMIN',
  status: 'ACTIVE',
  statusReason: null,
  fullName: 'Grace Achieng',
  username: 'grace.a',
  email: null,
  phone: '+256700123456',
  locked: true,
  lockedUntil: '2026-12-25T10:15:00Z',
  mustChangePassword: false,
  passwordChangedAt: '2026-12-02T09:00:00Z',
  lastLoginAt: '2026-12-24T08:00:00Z',
  createdAt: '2026-12-01T08:00:00Z',
  createdBy: { id: 'super-1', fullName: 'Grace Nakato' },
  activeDevices: 1,
};

function member(over: Partial<StaffMember> = {}): StaffMember {
  const { activeDevices: _, ...rest } = summary;
  return {
    ...rest,
    locked: false,
    lockedUntil: null,
    devices: [
      {
        id: 'dev-1',
        type: 'POS_TERMINAL',
        label: 'Kawempe terminal',
        serialNumber: 'SN-0042',
        status: 'ACTIVE',
        lastSeenAt: null,
      },
    ],
    cashInHand: [
      { currency: 'UGX', cashInHand: '250000', cashInHandFormatted: '250,000' },
      { currency: 'USD', cashInHand: '0.00', cashInHandFormatted: '0.00' },
    ],
    ...over,
  };
}

const posts = (fake: FakeApi) => fake.calls.filter((c) => c.method !== 'GET');

describe('staff list', () => {
  let fake: FakeApi;
  beforeEach(() => {
    fake = new FakeApi().install();
  });

  it('lists staff with links to each, and to add an Admin', async () => {
    fake.on('GET /users', {
      status: 200,
      data: { items: [summary], nextCursor: null },
    });
    renderApp('/admin/users', superAdmin);

    const link = await screen.findByRole('link', { name: 'Grace Achieng' });
    expect(link).toHaveAttribute('href', '/admin/users/admin-2');
    const row = link.closest('tr')!;
    expect(within(row).getByText('Admin')).toBeInTheDocument();
    expect(within(row).getByText('Locked out')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add an Admin' })).toHaveAttribute(
      'href',
      '/admin/users/new',
    );
    expect(fake.calls[0]!.params).toMatchObject({ limit: 25 });
  });

  it('filters by role and status', async () => {
    const user = userEvent.setup();
    fake.on('GET /users', {
      status: 200,
      data: { items: [], nextCursor: null },
    });
    const { router } = renderApp('/admin/users', superAdmin);
    await screen.findByText('No staff found.');

    await user.selectOptions(screen.getByLabelText('Role'), 'ADMIN');
    await user.click(screen.getByRole('button', { name: 'Suspended' }));

    expect(
      await screen.findByText('No staff are suspended.'),
    ).toBeInTheDocument();
    expect(fake.calls.at(-1)!.params).toMatchObject({
      role: 'ADMIN',
      status: 'SUSPENDED',
    });
    expect(router.state.location.search).toBe('?role=ADMIN&status=SUSPENDED');
  });

  it('is for the Super Admin only', async () => {
    const { router } = renderApp('/admin/users/admin-2', admin);

    await waitFor(() => expect(router.state.location.pathname).toBe('/admin'));
    expect(fake.calls.some((c) => c.url.startsWith('/users'))).toBe(false);
  });
});

describe('adding an Admin', () => {
  let fake: FakeApi;
  beforeEach(() => {
    fake = new FakeApi().install();
  });

  it('says what is missing', async () => {
    const user = userEvent.setup();
    renderApp('/admin/users/new', superAdmin);

    await user.type(await screen.findByLabelText('Username'), 'Gr');
    await user.type(screen.getByLabelText('Email (optional)'), 'nope');
    await user.click(screen.getByRole('button', { name: 'Add Admin' }));

    expect(await screen.findByText('Enter the full name')).toBeInTheDocument();
    expect(
      screen.getByText('3-50 characters: letters, digits, dot or underscore'),
    ).toBeInTheDocument();
    expect(screen.getByText(/Enter a phone number/)).toBeInTheDocument();
    expect(screen.getByText('Enter a valid email address')).toBeInTheDocument();
    expect(posts(fake)).toHaveLength(0);
  });

  it('shows the temporary password once it is added', async () => {
    const user = userEvent.setup();
    fake.on('POST /users', {
      status: 201,
      data: { user: member(), temporaryPassword: 'Kp7mW2xQ' },
    });
    renderApp('/admin/users/new', superAdmin);

    await user.type(
      await screen.findByLabelText('Full name'),
      ' Grace Achieng ',
    );
    await user.type(screen.getByLabelText('Username'), 'Grace.A');
    await user.type(screen.getByLabelText('Phone'), '0700 123 456');
    await user.click(screen.getByRole('button', { name: 'Add Admin' }));

    expect(
      await screen.findByRole('heading', { name: 'Grace Achieng is added' }),
    ).toBeInTheDocument();
    expect(screen.getByTestId('one-time-code')).toHaveTextContent('Kp7mW2xQ');
    expect(posts(fake)[0]!.body).toEqual({
      fullName: 'Grace Achieng',
      username: 'grace.a',
      phone: '+256700123456',
    });
    expect(
      screen.getByRole('link', { name: 'Open their page' }),
    ).toHaveAttribute('href', '/admin/users/admin-2');

    await user.click(screen.getByRole('button', { name: 'Copy' }));
    expect(
      await screen.findByRole('button', { name: 'Copied' }),
    ).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toBe('Kp7mW2xQ');
  });

  it("shows the API's reason when it is refused", async () => {
    const user = userEvent.setup();
    fake.on('POST /users', {
      status: 409,
      data: { statusCode: 409, message: 'This username is taken' },
    });
    renderApp('/admin/users/new', superAdmin);

    await user.type(await screen.findByLabelText('Full name'), 'Grace');
    await user.type(screen.getByLabelText('Username'), 'grace');
    await user.type(screen.getByLabelText('Phone'), '0700123456');
    await user.click(screen.getByRole('button', { name: 'Add Admin' }));

    expect(
      await screen.findByText('This username is taken'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('one-time-code')).not.toBeInTheDocument();
  });
});

describe('one staff member', () => {
  let fake: FakeApi;
  beforeEach(() => {
    fake = new FakeApi().install();
  });

  it('shows their details, cash in hand and devices', async () => {
    fake.on('GET /users/admin-2', { status: 200, data: member() });
    renderApp('/admin/users/admin-2', superAdmin);

    expect(
      await screen.findByRole('heading', { name: 'Grace Achieng' }),
    ).toBeInTheDocument();
    expect(screen.getByText('by Grace Nakato')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'What they did' })).toHaveAttribute(
      'href',
      '/admin/audit-log?actor=admin-2',
    );
    expect(
      screen.getByRole('link', { name: 'History of this account' }),
    ).toHaveAttribute(
      'href',
      '/admin/audit-log?entityType=user&entityId=admin-2',
    );
    // Only currencies they actually hold.
    expect(screen.getByText('250,000')).toBeInTheDocument();
    expect(screen.queryByText('0.00')).not.toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'See their collections' }),
    ).toHaveAttribute('href', '/admin/collections?agent=admin-2');
    expect(
      screen.getByRole('link', { name: 'Kawempe terminal' }),
    ).toHaveAttribute('href', '/admin/devices/dev-1');
    expect(
      screen.getByRole('link', { name: 'Register a device for them' }),
    ).toHaveAttribute('href', '/admin/devices/new?agent=admin-2');
    expect(screen.getByText('POS terminal')).toBeInTheDocument();
    // Not locked, so nothing to unlock.
    expect(
      screen.queryByRole('button', { name: 'Unlock' }),
    ).not.toBeInTheDocument();
  });

  it("can't change a Super Admin", async () => {
    fake.on('GET /users/super-1', {
      status: 200,
      data: member({
        id: 'super-1',
        role: 'SUPER_ADMIN',
        fullName: 'Grace Nakato',
        devices: [],
        cashInHand: [],
      }),
    });
    renderApp('/admin/users/super-1', superAdmin);

    expect(
      await screen.findByText("Super Admin accounts can't be changed here."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Reset password/ }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('Cash in hand')).not.toBeInTheDocument();
  });

  it('sends only the details that changed', async () => {
    const user = userEvent.setup();
    fake
      .on('GET /users/admin-2', { status: 200, data: member() })
      .on('PATCH /users/admin-2', {
        status: 200,
        data: member({ phone: '+256772000111' }),
      });
    renderApp('/admin/users/admin-2', superAdmin);

    await user.click(
      await screen.findByRole('button', { name: /Edit details/ }),
    );
    const dialog = await screen.findByRole('dialog');
    const phone = within(dialog).getByLabelText('Phone');
    await user.clear(phone);
    await user.type(phone, '0772 000 111');
    await user.click(
      within(dialog).getByRole('button', { name: 'Save details' }),
    );

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    expect(posts(fake)[0]!.body).toEqual({ phone: '+256772000111' });
    expect(await screen.findByText('+256772000111')).toBeInTheDocument();
  });

  it('resets the password and shows the new one once', async () => {
    const user = userEvent.setup();
    fake
      .on('GET /users/admin-2', { status: 200, data: member() })
      .on('POST /users/admin-2/reset-password', {
        status: 200,
        data: {
          user: member({ mustChangePassword: true }),
          temporaryPassword: 'Zr4nT8vB',
        },
      });
    renderApp('/admin/users/admin-2', superAdmin);

    await user.click(
      await screen.findByRole('button', { name: /Reset password/ }),
    );
    const dialog = await screen.findByRole('dialog');
    expect(posts(fake)).toHaveLength(0);
    await user.click(
      within(dialog).getByRole('button', { name: 'Reset password' }),
    );

    expect(await screen.findByTestId('one-time-code')).toHaveTextContent(
      'Zr4nT8vB',
    );
    await user.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    expect(screen.getByText('Temporary, not changed yet')).toBeInTheDocument();

    // Opening it again asks first; the old password is gone.
    await user.click(screen.getByRole('button', { name: /Reset password/ }));
    expect(
      await screen.findByText(/Their current password stops working/),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('one-time-code')).not.toBeInTheDocument();
  });

  it('suspends with a reason, then can reactivate', async () => {
    const user = userEvent.setup();
    const suspended = member({
      status: 'SUSPENDED',
      statusReason: 'Cash shortage on 20 Dec',
    });
    fake
      .on('GET /users/admin-2', { status: 200, data: member() })
      .on('POST /users/admin-2/suspend', { status: 200, data: suspended })
      .on('POST /users/admin-2/reactivate', { status: 200, data: member() });
    renderApp('/admin/users/admin-2', superAdmin);

    await user.click(await screen.findByRole('button', { name: 'Suspend' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(
      within(dialog).getByLabelText('Reason'),
      'Cash shortage on 20 Dec',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Suspend' }));

    expect(
      await screen.findByText('Suspended: Cash shortage on 20 Dec'),
    ).toBeInTheDocument();
    expect(posts(fake)[0]).toMatchObject({
      url: '/users/admin-2/suspend',
      body: { reason: 'Cash shortage on 20 Dec' },
    });
    expect(
      screen.queryByRole('button', { name: 'Suspend' }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Reactivate' }));
    await waitFor(() =>
      expect(
        screen.queryByText(/Suspended: Cash shortage/),
      ).not.toBeInTheDocument(),
    );
    expect(posts(fake)[1]!.url).toBe('/users/admin-2/reactivate');
  });

  it('warns about cash held, and shows why deactivating is refused', async () => {
    const user = userEvent.setup();
    fake
      .on('GET /users/admin-2', { status: 200, data: member() })
      .on('POST /users/admin-2/deactivate', {
        status: 409,
        data: {
          statusCode: 409,
          message:
            'This Admin still holds UGX 250,000; record the handover before deactivating them',
        },
      });
    renderApp('/admin/users/admin-2', superAdmin);

    await user.click(await screen.findByRole('button', { name: 'Deactivate' }));
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText(/They still hold UGX 250,000/),
    ).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Reason'), 'Left the job');
    await user.click(
      within(dialog).getByRole('button', { name: 'Deactivate for good' }),
    );

    expect(
      await within(dialog).findByText(/record the handover before/),
    ).toBeInTheDocument();
  });

  it('unlocks a locked-out Admin', async () => {
    const user = userEvent.setup();
    fake
      .on('GET /users/admin-2', {
        status: 200,
        data: member({ locked: true, lockedUntil: '2026-12-25T10:15:00Z' }),
      })
      .on('POST /users/admin-2/unlock', { status: 200, data: member() });
    renderApp('/admin/users/admin-2', superAdmin);

    expect(await screen.findByText('Locked out')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Unlock' }));

    await waitFor(() =>
      expect(screen.queryByText('Locked out')).not.toBeInTheDocument(),
    );
    expect(posts(fake)[0]!.url).toBe('/users/admin-2/unlock');
  });

  it('shows a deactivated Admin without actions', async () => {
    fake.on('GET /users/admin-2', {
      status: 200,
      data: member({
        status: 'DEACTIVATED',
        statusReason: 'Left the job',
        cashInHand: [],
      }),
    });
    renderApp('/admin/users/admin-2', superAdmin);

    expect(await screen.findByText(/deactivated for good/)).toBeInTheDocument();
    expect(screen.getByText('Deactivated: Left the job')).toBeInTheDocument();
    expect(screen.queryByText('Manage this Admin')).not.toBeInTheDocument();
  });
});
