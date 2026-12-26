import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FakeApi } from '@/test/fake-api';
import { admin, renderApp, superAdmin } from '@/test/render-app';
import { sentLater, type Collection, type CollectionLimit } from './api';

function collection(over: Partial<Collection> = {}): Collection {
  return {
    id: 'c-1',
    receiptNumber: 'RC-20261222-0042',
    status: 'APPROVED',
    note: null,
    rejectionReason: null,
    reversal: null,
    currency: 'UGX',
    amount: '50000',
    amountFormatted: '50,000',
    balanceAfter: '350000',
    balanceAfterFormatted: '350,000',
    saver: { id: 's-1', fullName: 'Jane Namubiru', customerNumber: 'C1' },
    accountNumber: 'UGX-482910375',
    agent: { id: 'admin-1', fullName: 'Peter Okello' },
    collectedAt: '2026-12-22T09:15:00Z',
    syncedAt: null,
    deviceId: 'd-1',
    latitude: '0.3476',
    longitude: '32.5825',
    ...over,
  };
}

const pending = collection({
  status: 'PENDING',
  note: 'Cash collection, waiting for approval (above the daily limit)',
  amount: '3000000',
  amountFormatted: '3,000,000',
});

const CURRENCIES = [
  {
    code: 'UGX',
    name: 'Ugandan Shilling',
    symbol: 'USh',
    decimalPlaces: 0,
    isActive: true,
  },
  {
    code: 'USD',
    name: 'US Dollar',
    symbol: '$',
    decimalPlaces: 2,
    isActive: true,
  },
];

const ADMINS = [
  {
    id: 'admin-1',
    role: 'ADMIN',
    status: 'ACTIVE',
    fullName: 'Peter Okello',
    username: 'peter',
  },
  {
    id: 'admin-2',
    role: 'ADMIN',
    status: 'ACTIVE',
    fullName: 'Sarah Akello',
    username: 'sarah',
  },
];

function limit(over: Partial<CollectionLimit>): CollectionLimit {
  return {
    id: 'l-1',
    currency: 'UGX',
    agentId: null,
    perTxnMax: '2000000',
    perTxnMaxFormatted: '2,000,000',
    perDayMax: '10000000',
    perDayMaxFormatted: '10,000,000',
    updatedAt: '2026-12-01T00:00:00Z',
    ...over,
  };
}

describe('collections list', () => {
  let fake: FakeApi;
  beforeEach(() => {
    fake = new FakeApi().install();
  });

  it('shows an Admin their own collections, filtered from the link', async () => {
    fake.on('GET /collections', {
      status: 200,
      data: { items: [pending], nextCursor: null },
    });
    renderApp('/admin/collections?status=PENDING', admin);

    expect(
      await screen.findByRole('link', { name: 'RC-20261222-0042' }),
    ).toHaveAttribute('href', '/admin/collections/c-1');
    expect(screen.getByText('UGX 3,000,000')).toBeInTheDocument();
    expect(screen.getAllByText('Waiting for approval')).toHaveLength(2);
    expect(fake.calls[0]!.params).toMatchObject({ status: 'PENDING' });
    // Admins only ever see their own, so no "who" column or filter.
    expect(screen.queryByText('Collected by')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Admin')).not.toBeInTheDocument();
  });

  it('lets the Super Admin filter by Admin and by day', async () => {
    const user = userEvent.setup();
    fake
      .on('GET /users', {
        status: 200,
        data: { items: ADMINS, nextCursor: null },
      })
      .on('GET /collections', {
        status: 200,
        data: { items: [collection()], nextCursor: null },
      });
    const { router } = renderApp('/admin/collections', superAdmin);

    await screen.findByRole('link', { name: 'RC-20261222-0042' });
    expect(screen.getByText('Collected by')).toBeInTheDocument();
    await screen.findByRole('option', { name: 'Sarah Akello' });
    await user.selectOptions(screen.getByLabelText('Admin'), 'admin-2');
    await waitFor(() =>
      expect(fake.calls.at(-1)!.params).toMatchObject({ agentId: 'admin-2' }),
    );

    await user.type(screen.getByLabelText('From'), '2026-12-01');
    await user.type(screen.getByLabelText('To'), '2026-12-22');
    await waitFor(() =>
      expect(fake.calls.at(-1)!.params).toMatchObject({
        from: new Date(2026, 11, 1).toISOString(),
        to: new Date(2026, 11, 23).toISOString(),
      }),
    );
    expect(router.state.location.search).toBe(
      '?agent=admin-2&from=2026-12-01&to=2026-12-22',
    );
  });
});

describe('a collection receipt', () => {
  let fake: FakeApi;
  beforeEach(() => {
    fake = new FakeApi().install();
  });

  it('shows the receipt, with no print button while printing is paused', async () => {
    fake.on('GET /collections/c-1', { status: 200, data: collection() });
    renderApp('/admin/collections/c-1', admin);

    expect(await screen.findByText('RC-20261222-0042')).toBeInTheDocument();
    expect(screen.getByText('UGX 50,000')).toBeInTheDocument();
    expect(screen.getByText('UGX 350,000')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Jane Namubiru' })).toHaveAttribute(
      'href',
      '/admin/savers/s-1',
    );
    expect(
      screen.getByRole('link', { name: /0\.3476, 32\.5825/ }),
    ).toHaveAttribute('href', expect.stringContaining('mlat=0.3476'));

    expect(
      screen.queryByRole('button', { name: /print/i }),
    ).not.toBeInTheDocument();
  });

  it('tells an Admin a held collection waits for the Super Admin', async () => {
    fake.on('GET /collections/c-1', { status: 200, data: pending });
    renderApp('/admin/collections/c-1', admin);

    expect(
      await screen.findByText(/until the Super Admin approves it/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Approve collection' }),
    ).not.toBeInTheDocument();
  });

  it('lets the Super Admin approve a held collection', async () => {
    const user = userEvent.setup();
    fake
      .on('GET /collections/c-1', { status: 200, data: pending })
      .on('POST /collections/c-1/approve', {
        status: 200,
        data: { ...pending, status: 'APPROVED', note: null },
      });
    renderApp('/admin/collections/c-1', superAdmin);

    await user.click(
      await screen.findByRole('button', { name: 'Approve collection' }),
    );

    expect(await screen.findByText('Counted')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Approve collection' }),
    ).not.toBeInTheDocument();
  });

  it('lets the Super Admin reject one with a reason', async () => {
    const user = userEvent.setup();
    fake
      .on('GET /collections/c-1', { status: 200, data: pending })
      .on('POST /collections/c-1/reject', {
        status: 200,
        data: {
          ...pending,
          status: 'REJECTED',
          note: null,
          rejectionReason: 'Entered 3,000,000 instead of 300,000',
        },
      });
    renderApp('/admin/collections/c-1', superAdmin);

    await user.click(await screen.findByRole('button', { name: 'Reject' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(
      within(dialog).getByLabelText('Reason'),
      'Entered 3,000,000 instead of 300,000',
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'Reject collection' }),
    );

    expect(
      await screen.findByText('Entered 3,000,000 instead of 300,000'),
    ).toBeInTheDocument();
    expect(fake.calls.find((c) => c.url.endsWith('/reject'))!.body).toEqual({
      reason: 'Entered 3,000,000 instead of 300,000',
    });
  });
});

describe('collection limits', () => {
  let fake: FakeApi;
  beforeEach(() => {
    fake = new FakeApi().install();
    fake.on('GET /currencies', { status: 200, data: CURRENCIES });
  });

  it('shows an Admin their own limit in place of the default', async () => {
    fake.on('GET /collections/limits', {
      status: 200,
      data: [
        limit({}),
        limit({
          id: 'l-2',
          agentId: admin.id,
          perTxnMax: '5000000',
          perTxnMaxFormatted: '5,000,000',
        }),
      ],
    });
    renderApp('/admin/collections/limits', admin);

    expect(await screen.findByText('UGX 5,000,000')).toBeInTheDocument();
    expect(screen.queryByText('UGX 2,000,000')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Set a limit' }),
    ).not.toBeInTheDocument();
  });

  it('lets the Super Admin set a default, checking the amounts', async () => {
    const user = userEvent.setup();
    fake
      .on('GET /users', {
        status: 200,
        data: { items: ADMINS, nextCursor: null },
      })
      .on('GET /collections/limits', { status: 200, data: [] })
      .on('PUT /collections/limits', { status: 200, data: [limit({})] });
    renderApp('/admin/collections/limits', superAdmin);

    expect(await screen.findByText(/No limits are set/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Set a limit' }));
    const dialog = await screen.findByRole('dialog');
    const txn = within(dialog).getByLabelText('Single collection (UGX)');
    const day = within(dialog).getByLabelText('Per day (UGX)');
    await user.type(txn, '2000000');
    await user.type(day, '1000000');
    expect(txn).toHaveValue('2,000,000');
    await user.click(
      within(dialog).getByRole('button', { name: 'Save limits' }),
    );
    expect(
      within(dialog).getByText(/must be at least the single-collection limit/),
    ).toBeInTheDocument();

    await user.clear(day);
    await user.type(day, '10000000');
    await user.click(
      within(dialog).getByRole('button', { name: 'Save limits' }),
    );

    expect(await screen.findByText('UGX 10,000,000')).toBeInTheDocument();
    expect(fake.calls.find((c) => c.method === 'PUT')!.body).toEqual({
      currencyCode: 'UGX',
      perTxnMax: '2000000',
      perDayMax: '10000000',
    });
  });

  it('lets the Super Admin change one Admin’s limit', async () => {
    const user = userEvent.setup();
    const sarahs = limit({ id: 'l-2', agentId: 'admin-2' });
    fake
      .on('GET /users', {
        status: 200,
        data: { items: ADMINS, nextCursor: null },
      })
      .on('GET /collections/limits', {
        status: 200,
        data: [limit({}), sarahs],
      })
      .on('PUT /collections/limits', {
        status: 200,
        data: [
          limit({}),
          {
            ...sarahs,
            perDayMax: '15000000',
            perDayMaxFormatted: '15,000,000',
          },
        ],
      });
    renderApp('/admin/collections/limits', superAdmin);

    await user.click(
      await screen.findByRole('button', {
        name: 'Edit UGX limit for Sarah Akello',
      }),
    );
    const dialog = await screen.findByRole('dialog');
    const day = within(dialog).getByLabelText('Per day (UGX)');
    expect(day).toHaveValue('10,000,000');
    expect(within(dialog).getByLabelText('For')).toHaveValue('admin-2');
    await user.clear(day);
    await user.type(day, '15000000');
    await user.click(
      within(dialog).getByRole('button', { name: 'Save limits' }),
    );

    expect(await screen.findByText('UGX 15,000,000')).toBeInTheDocument();
    expect(fake.calls.find((c) => c.method === 'PUT')!.body).toEqual({
      currencyCode: 'UGX',
      agentId: 'admin-2',
      perTxnMax: '2000000',
      perDayMax: '15000000',
    });
  });
});

describe('sent later from offline', () => {
  it('only when the collection reached the server minutes after', () => {
    const at = '2026-12-22T09:15:00Z';
    expect(sentLater(at, null)).toBe(false);
    expect(sentLater(at, '2026-12-22T09:15:04Z')).toBe(false);
    expect(sentLater(at, '2026-12-22T11:40:00Z')).toBe(true);
  });
});
