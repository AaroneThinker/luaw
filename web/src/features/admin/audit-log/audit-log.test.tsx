import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FakeApi } from '@/test/fake-api';
import { admin, renderApp, superAdmin } from '@/test/render-app';
import { actionLabel, kampalaDayEnd, kampalaDayStart } from './actions';
import type { AuditEntry } from './api';

const PETER = '0e6b1a3c-2222-4b6a-9c1d-000000000002';
const GRACE = '0e6b1a3c-1111-4b6a-9c1d-000000000001';
const WITHDRAWAL = '7f1d9c2e-5555-4b6a-9c1d-00000000abcd';

function entry(over: Partial<AuditEntry> = {}): AuditEntry {
  return {
    id: '1042',
    createdAt: '2026-12-24T07:30:00Z',
    actor: { id: PETER, fullName: 'Peter Okello', role: 'ADMIN' },
    action: 'withdrawal.pay',
    entityType: 'withdrawal_request',
    entityId: WITHDRAWAL,
    before: { status: 'APPROVED' },
    after: { status: 'PAID', amount: '250000' },
    ipAddress: '102.85.1.20',
    deviceId: null,
    latitude: null,
    longitude: null,
    ...over,
  };
}

const page = (items: AuditEntry[], nextCursor: string | null = null) => ({
  status: 200,
  data: { items, nextCursor },
});

const logCalls = (fake: FakeApi) =>
  fake.calls.filter((c) => c.url === '/audit-logs');

function setUp() {
  const fake = new FakeApi().install();
  fake.on('GET /users', {
    status: 200,
    data: {
      items: [
        { id: GRACE, fullName: 'Grace Achieng' },
        { id: PETER, fullName: 'Peter Okello' },
      ],
      nextCursor: null,
    },
  });
  return fake;
}

describe('audit log', () => {
  it('lists entries in plain words, with who and which record', async () => {
    const fake = setUp();
    fake.on(
      'GET /audit-logs',
      page([
        entry(),
        entry({
          id: '1041',
          actor: null,
          action: 'auth.login_failed',
          entityType: null,
          entityId: null,
          before: null,
          after: null,
        }),
      ]),
    );
    renderApp('/admin/audit-log', superAdmin);

    const paid = (await screen.findByText('Paid out a withdrawal')).closest(
      'tr',
    )!;
    expect(within(paid).getByText('withdrawal.pay')).toBeInTheDocument();
    expect(
      within(paid).getByRole('link', { name: 'Peter Okello' }),
    ).toHaveAttribute('href', `/admin/audit-log?actor=${PETER}`);
    expect(
      within(paid).getByRole('link', { name: /Withdrawal 7f1d9c2e/ }),
    ).toHaveAttribute(
      'href',
      `/admin/audit-log?entityType=withdrawal_request&entityId=${WITHDRAWAL}`,
    );
    expect(
      within(paid).getByRole('link', { name: 'Open the withdrawal' }),
    ).toHaveAttribute('href', `/admin/withdrawals/${WITHDRAWAL}`);

    const failed = screen.getByText('Wrong password').closest('tr')!;
    expect(within(failed).getByText('Not signed in')).toBeInTheDocument();
    expect(logCalls(fake)[0]!.params).toMatchObject({ limit: 50 });
  });

  it('shows what changed, before and after', async () => {
    const user = userEvent.setup();
    const fake = setUp();
    fake.on('GET /audit-logs', page([entry()]));
    renderApp('/admin/audit-log', superAdmin);

    await user.click(
      await screen.findByRole('button', {
        name: /Details of paid out a withdrawal/,
      }),
    );

    const status = screen.getByText('status').closest('tr')!;
    expect(within(status).getByText('APPROVED')).toBeInTheDocument();
    expect(within(status).getByText('PAID')).toBeInTheDocument();
    expect(within(status).getByText('(changed)')).toBeInTheDocument();
    // Only after: nothing before it.
    const amount = screen.getByText('amount').closest('tr')!;
    expect(within(amount).getByText('—')).toBeInTheDocument();
    expect(screen.getByText('102.85.1.20')).toBeInTheDocument();
  });

  it('filters by area, person and Kampala days, kept in the link', async () => {
    const user = userEvent.setup();
    const fake = setUp();
    fake.on('GET /audit-logs', page([]));
    const { router } = renderApp('/admin/audit-log', superAdmin);
    await screen.findByText('Nothing has been recorded yet.');

    await user.selectOptions(screen.getByLabelText('Area'), 'withdrawal');
    await user.selectOptions(
      await screen.findByRole('combobox', { name: 'Who' }),
      'Grace Achieng',
    );
    await user.type(screen.getByLabelText('From'), '2026-12-20');
    await user.type(screen.getByLabelText('To'), '2026-12-24');

    expect(
      await screen.findByText('Nothing matches these filters.'),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(logCalls(fake).at(-1)!.params).toMatchObject({
        action: 'withdrawal.',
        actorId: GRACE,
        from: '2026-12-20T00:00:00+03:00',
        to: '2026-12-25T00:00:00+03:00',
      }),
    );
    expect(router.state.location.search).toContain('area=withdrawal');

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(router.state.location.search).toBe(''));
  });

  it("doesn't ask for a backwards range", async () => {
    const fake = setUp();
    fake.on('GET /audit-logs', page([]));
    renderApp('/admin/audit-log?from=2026-12-24&to=2026-12-20', superAdmin);

    expect(await screen.findByText(/“From” is after “To”/)).toBeInTheDocument();
    expect(logCalls(fake)).toHaveLength(0);
  });

  it("shows one record's history, from a link", async () => {
    const fake = setUp();
    fake.on('GET /audit-logs', page([entry()]));
    renderApp(
      `/admin/audit-log?entityType=withdrawal_request&entityId=${WITHDRAWAL}`,
      superAdmin,
    );

    expect(
      await screen.findByText(/The history of one withdrawal/),
    ).toBeInTheDocument();
    expect(logCalls(fake)[0]!.params).toMatchObject({
      entityType: 'withdrawal_request',
      entityId: WITHDRAWAL,
    });
    expect(
      screen.getByRole('link', { name: 'Show everything' }),
    ).toHaveAttribute('href', '/admin/audit-log');
  });

  it('loads older entries', async () => {
    const user = userEvent.setup();
    const fake = setUp();
    fake
      .on('GET /audit-logs', page([entry()], '1042'))
      .on(
        'GET /audit-logs',
        page([entry({ id: '1001', action: 'device.register' })]),
      );
    renderApp('/admin/audit-log', superAdmin);

    await user.click(await screen.findByRole('button', { name: 'Show older' }));

    expect(await screen.findByText('Registered a device')).toBeInTheDocument();
    expect(logCalls(fake)[1]!.params).toMatchObject({ cursor: '1042' });
  });

  it('is for the Super Admin only', async () => {
    const fake = new FakeApi().install();
    const { router } = renderApp('/admin/audit-log', admin);
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin'));
    expect(logCalls(fake)).toHaveLength(0);
  });
});

describe('audit log helpers', () => {
  it('turns Kampala days into instants', () => {
    expect(kampalaDayStart('2026-12-31')).toBe('2026-12-31T00:00:00+03:00');
    expect(kampalaDayEnd('2026-12-31')).toBe('2027-01-01T00:00:00+03:00');
    expect(kampalaDayEnd('2028-02-28')).toBe('2028-02-29T00:00:00+03:00');
  });

  it('shows the code for an action it has no words for', () => {
    expect(actionLabel('sync.something_new')).toBe('sync.something_new');
  });
});
