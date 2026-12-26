import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SavingsTotals } from '@/features/admin/dashboard/api';
import { FakeApi } from '@/test/fake-api';
import { admin, renderApp, superAdmin } from '@/test/render-app';
import type {
  Activity,
  ActivityFigures,
  AgentsReport,
  CollectionMap,
  MapPoint,
  Reconciliation,
  Statement,
} from './api';

// The chart and the map draw with SVG and canvas tiles; the tests check
// what they are given, and the tables that hold the same figures.
vi.mock('./ActivityChart', () => ({
  default: ({ series }: { series: { currency: string } }) => (
    <div data-testid="chart">chart {series.currency}</div>
  ),
}));
vi.mock('./CollectionMap', () => ({
  default: ({ points }: { points: unknown[] }) => (
    <div data-testid="map">{points.length} on the map</div>
  ),
}));

const RANGE = {
  from: '2026-11-24',
  to: '2026-12-23',
  timeZone: 'Africa/Kampala',
};

const CURRENCIES = [
  {
    code: 'UGX',
    name: 'Uganda Shilling',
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

const ADMINS = {
  items: [
    {
      id: admin.id,
      fullName: admin.fullName,
      username: 'peter',
      role: 'ADMIN',
      status: 'ACTIVE',
    },
    {
      id: 'admin-2',
      fullName: 'Sarah Achieng',
      username: 'sarah',
      role: 'ADMIN',
      status: 'ACTIVE',
    },
  ],
  nextCursor: null,
};

function figures(over: Partial<ActivityFigures> = {}): ActivityFigures {
  return {
    collectionsCount: 0,
    withdrawalsCount: 0,
    collections: '0',
    collectionsFormatted: '0',
    pendingCollections: '0',
    pendingCollectionsFormatted: '0',
    withdrawals: '0',
    withdrawalsFormatted: '0',
    net: '0',
    netFormatted: '0',
    ...over,
  };
}

const busyDay = figures({
  collectionsCount: 3,
  collections: '700000',
  collectionsFormatted: '700,000',
  pendingCollections: '200000',
  pendingCollectionsFormatted: '200,000',
  withdrawalsCount: 1,
  withdrawals: '900000',
  withdrawalsFormatted: '900,000',
  net: '-200000',
  netFormatted: '-200,000',
});

const activity: Activity = {
  ...RANGE,
  agentId: null,
  currencies: [
    {
      currency: 'UGX',
      totals: busyDay,
      days: [
        { date: '2026-12-21', ...figures() },
        { date: '2026-12-22', ...busyDay },
        { date: '2026-12-23', ...figures() },
      ],
    },
  ],
};

function point(over: Partial<MapPoint> = {}): MapPoint {
  return {
    id: 'c-1',
    receiptNumber: 'RC-20261222-0001',
    status: 'APPROVED',
    currency: 'UGX',
    amount: '50000',
    amountFormatted: '50,000',
    collectedAt: '2026-12-22T09:30:00Z',
    latitude: 0.3476,
    longitude: 32.5825,
    saver: {
      id: 's-1',
      fullName: 'Mary Atim',
      customerNumber: 'C-0001',
      area: 'Kisenyi',
    },
    agent: { id: admin.id, fullName: admin.fullName },
    ...over,
  };
}

describe('reports', () => {
  let fake: FakeApi;
  beforeEach(() => {
    fake = new FakeApi()
      .install()
      .on('GET /currencies', { status: 200, data: CURRENCIES })
      .on('GET /users', { status: 200, data: ADMINS });
  });

  it('shows an Admin their own collections and payouts per day', async () => {
    const user = userEvent.setup();
    fake.on('GET /reports/activity', { status: 200, data: activity });
    renderApp('/admin/reports', admin);

    const nav = await screen.findByRole('navigation', { name: 'Reports' });
    // Admins don't get the per-Admin or savings reports.
    expect(
      within(nav)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Collections & payouts', 'Reconciliation', 'Collection map']);
    expect(screen.queryByLabelText('Admin')).not.toBeInTheDocument();

    expect(await screen.findByText('UGX 700,000')).toBeInTheDocument();
    expect(
      screen.getByText('3 collections, UGX 200,000 waiting for approval'),
    ).toBeInTheDocument();
    expect(screen.getByText('UGX -200,000')).toHaveClass('text-destructive');
    expect(await screen.findByTestId('chart')).toHaveTextContent('chart UGX');
    // Only the day something happened is listed.
    const rows = screen.getAllByRole('row');
    expect(rows).toHaveLength(2);
    expect(within(rows[1]!).getByText('Tue 22 Dec')).toBeInTheDocument();
    expect(screen.getByText(/left out \(2 days\)/)).toBeInTheDocument();
    // The range the API used fills the dates.
    expect(screen.getByLabelText('From')).toHaveValue('2026-11-24');
    expect(screen.getByText(/24 Nov 2026 to 23 Dec 2026/)).toHaveTextContent(
      'Kampala time',
    );

    await user.selectOptions(screen.getByLabelText('Currency'), 'UGX');
    await waitFor(() =>
      expect(fake.calls.at(-1)).toMatchObject({
        url: '/reports/activity',
        params: { currencyCode: 'UGX' },
      }),
    );
  });

  it('lets the Super Admin pick an Admin and the days', async () => {
    const user = userEvent.setup();
    fake.on('GET /reports/activity', {
      status: 200,
      data: { ...activity, currencies: [] },
    });
    renderApp('/admin/reports?from=2026-12-01', superAdmin);

    expect(
      await screen.findByText('No collections or payouts in these days.'),
    ).toBeInTheDocument();
    expect(
      fake.calls.find((c) => c.url === '/reports/activity')!.params,
    ).toEqual({ from: '2026-12-01' });
    await user.selectOptions(
      await screen.findByLabelText('Admin'),
      'Sarah Achieng',
    );
    await waitFor(() =>
      expect(fake.calls.at(-1)!.params).toEqual({
        from: '2026-12-01',
        agentId: 'admin-2',
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(fake.calls.at(-1)!.params).toEqual({}));
  });

  it('shows the Super Admin each Admin, with totals', async () => {
    const row = {
      currency: 'UGX',
      collectionsCount: 12,
      withdrawalsPaidCount: 2,
      collections: '1500000',
      collectionsFormatted: '1,500,000',
      pendingCollections: '0',
      pendingCollectionsFormatted: '0',
      withdrawalsPaid: '300000',
      withdrawalsPaidFormatted: '300,000',
      cashInHand: '400000',
      cashInHandFormatted: '400,000',
    };
    const report: AgentsReport = {
      ...RANGE,
      agents: [
        {
          agent: {
            id: admin.id,
            fullName: admin.fullName,
            username: 'peter',
            status: 'ACTIVE',
          },
          currencies: [{ ...row, saversServed: 9 }],
        },
        {
          agent: {
            id: 'admin-2',
            fullName: 'Sarah Achieng',
            username: 'sarah',
            status: 'SUSPENDED',
          },
          currencies: [],
        },
      ],
      totals: [{ ...row, collectionsCount: 12 }],
    };
    fake.on('GET /reports/agents', { status: 200, data: report });
    renderApp('/admin/reports?tab=admins&agent=admin-2', superAdmin);

    const link = await screen.findByRole('link', { name: admin.fullName });
    expect(link).toHaveAttribute(
      'href',
      `/admin/collections?agent=${admin.id}`,
    );
    const peter = link.closest('tr')!;
    expect(within(peter).getByText('9')).toBeInTheDocument();
    expect(within(peter).getByText('2 withdrawals')).toBeInTheDocument();
    expect(screen.getByText('Suspended')).toBeInTheDocument();
    expect(screen.getByText('Nothing in these days')).toBeInTheDocument();
    expect(screen.getByText('Everyone')).toBeInTheDocument();
    // The per-Admin report has no Admin filter: the link's one is dropped.
    expect(screen.queryByLabelText('Admin')).not.toBeInTheDocument();
    expect(fake.calls.find((c) => c.url === '/reports/agents')!.params).toEqual(
      {},
    );
  });

  it('lists shortages, days that did not balance and flagged handovers', async () => {
    const user = userEvent.setup();
    const report: Reconciliation = {
      ...RANGE,
      agentId: null,
      totals: [
        {
          agent: { id: admin.id, fullName: admin.fullName },
          currency: 'UGX',
          daysDeclared: 5,
          daysShort: 2,
          daysOver: 1,
          awaitingReview: 1,
          flagged: 1,
          reconciled: 3,
          shortage: '30000',
          shortageFormatted: '30,000',
          overage: '5000',
          overageFormatted: '5,000',
          net: '-25000',
          netFormatted: '-25,000',
        },
      ],
      days: [
        {
          summaryId: 'sum-1',
          date: '2026-12-22',
          agent: { id: admin.id, fullName: admin.fullName },
          currency: 'UGX',
          status: 'FLAGGED',
          expected: '500000',
          expectedFormatted: '500,000',
          declared: '480000',
          declaredFormatted: '480,000',
          difference: '-20000',
          differenceFormatted: '-20,000',
          agentNote: 'Gave change',
          reviewNote: 'Count again',
        },
      ],
      flaggedHandovers: [
        {
          id: 'h-1',
          agent: { id: admin.id, fullName: admin.fullName },
          currency: 'UGX',
          amount: '200000',
          amountFormatted: '200,000',
          method: 'BANK',
          reference: 'DS-0045821',
          note: 'Slip not found at the bank',
          handedOverAt: '2026-12-22T15:00:00Z',
        },
      ],
    };
    fake.on('GET /reports/reconciliation', { status: 200, data: report });
    renderApp('/admin/reports?tab=reconciliation', superAdmin);

    expect(await screen.findByText('Short 25,000')).toHaveClass(
      'text-destructive',
    );
    expect(
      screen.getByText('1 to review, 1 flagged, 3 reconciled'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Tue 22 Dec' })).toHaveAttribute(
      'href',
      '/admin/cash?tab=day-end&date=2026-12-22',
    );
    expect(screen.getByText('Short 20,000')).toBeInTheDocument();
    expect(screen.getByText('Review: Count again')).toBeInTheDocument();
    expect(screen.getByText('Slip not found at the bank')).toBeInTheDocument();
    expect(screen.getByText('Slip DS-0045821')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Review'), 'Flagged');
    await waitFor(() =>
      expect(fake.calls.at(-1)!.params).toEqual({ status: 'FLAGGED' }),
    );
  });

  it('puts collections on the map, and says when only the newest fit', async () => {
    const map: CollectionMap = {
      ...RANGE,
      agentId: admin.id,
      truncated: true,
      points: [
        point(),
        point({
          id: 'c-2',
          receiptNumber: 'RC-20261222-0002',
          status: 'PENDING',
          saver: {
            id: 's-2',
            fullName: 'John Ssali',
            customerNumber: null,
            area: null,
          },
        }),
      ],
    };
    fake.on('GET /reports/collection-map', { status: 200, data: map });
    renderApp('/admin/reports?tab=map', admin);

    expect(await screen.findByTestId('map')).toHaveTextContent('2 on the map');
    expect(
      screen.getByText(/Only the newest 2 collections are shown/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'RC-20261222-0001' }),
    ).toHaveAttribute('href', '/admin/collections/c-1');
    expect(
      within(screen.getByText('John Ssali').closest('tr')!).getByText(
        'Waiting',
      ),
    ).toBeInTheDocument();
    expect(
      fake.calls.find((c) => c.url === '/reports/collection-map')!.params,
    ).toEqual({ limit: 1000 });
  });

  it('shows the Super Admin the savings at the end of a past day', async () => {
    const user = userEvent.setup();
    const totals = (asOf: string | null): SavingsTotals => ({
      asOf,
      timeZone: 'Africa/Kampala',
      savers: { PENDING: 2, ACTIVE: 140, SUSPENDED: 1, DEACTIVATED: 0 },
      currencies: [
        {
          currency: 'UGX',
          name: 'Uganda Shilling',
          isActive: true,
          accounts: { ACTIVE: 150, FROZEN: 1, CLOSED: 0, total: 151 },
          balance: '25000000',
          balanceFormatted: '25,000,000',
          heldForWithdrawals: asOf ? null : '700000',
          heldForWithdrawalsFormatted: asOf ? null : '700,000',
          cashWithAdmins: '400000',
          cashWithAdminsFormatted: '400,000',
        },
      ],
    });
    fake
      .on('GET /reports/savings-totals', { status: 200, data: totals(null) })
      .on('GET /reports/savings-totals', {
        status: 200,
        data: totals('2026-11-30'),
      });
    renderApp('/admin/reports?tab=savings', superAdmin);

    expect(await screen.findByText('25,000,000')).toBeInTheDocument();
    expect(screen.getByText('700,000')).toBeInTheDocument();
    expect(screen.getByText('1 frozen, 0 closed')).toBeInTheDocument();
    expect(screen.getByText('140')).toBeInTheDocument();

    await user.type(screen.getByLabelText('As at the end of'), '2026-11-30');
    expect(
      await screen.findByText(
        /Balances at the end of 30 Nov 2026, Kampala time/,
      ),
    ).toBeInTheDocument();
    expect(fake.calls.at(-1)!.params).toEqual({ date: '2026-11-30' });
    expect(
      screen.getByRole('button', { name: 'Show now' }),
    ).toBeInTheDocument();
  });

  it('keeps savers and Admins out of the Super Admin reports', async () => {
    fake.on('GET /reports/activity', { status: 200, data: activity });
    renderApp('/admin/reports?tab=savings', admin);
    // An Admin asking for the savings tab gets their own activity instead.
    expect(await screen.findByText('UGX 700,000')).toBeInTheDocument();
    expect(fake.calls.some((c) => c.url === '/reports/savings-totals')).toBe(
      false,
    );
  });
});

describe('a saver statement', () => {
  const statement: Statement = {
    organisation: 'LUAW Savings',
    month: '2026-12',
    from: '2026-12-01',
    to: '2026-12-31',
    timeZone: 'Africa/Kampala',
    partial: true,
    generatedAt: '2026-12-23T10:00:00Z',
    saver: {
      id: 's-1',
      fullName: 'Mary Atim',
      customerNumber: 'C-0001',
      phone: '+256772123456',
    },
    account: {
      id: 'a-1',
      accountNumber: 'UGX-0001',
      currency: 'UGX',
      currencyName: 'Uganda Shilling',
      status: 'ACTIVE',
    },
    openingBalanceFormatted: '100,000',
    moneyInFormatted: '50,000',
    moneyOutFormatted: '20,000',
    closingBalanceFormatted: '130,000',
    lines: [
      {
        date: '2026-12-22',
        time: '12:30',
        receiptNumber: 'RC-20261222-0001',
        type: 'COLLECTION',
        description: 'Cash collection',
        moneyInFormatted: '50,000',
        moneyOutFormatted: null,
        balanceFormatted: '150,000',
      },
    ],
  };

  it('shows the month and downloads the PDF', async () => {
    const user = userEvent.setup();
    const fake = new FakeApi()
      .install()
      .on('GET /reports/accounts/a-1/statement', {
        status: 200,
        data: statement,
      })
      .on('GET /reports/accounts/a-1/statement/pdf', {
        status: 200,
        data: new Blob(['%PDF'], { type: 'application/pdf' }),
      });
    const saved = vi.spyOn(URL, 'createObjectURL');
    renderApp('/admin/savers/s-1/accounts/a-1/statement', admin);

    expect(
      await screen.findByRole('heading', {
        name: 'Statement for December 2026',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/the closing balance is the balance so far/),
    ).toBeInTheDocument();
    expect(screen.getByText('Balance so far')).toBeInTheDocument();
    expect(screen.getByText('UGX 130,000')).toBeInTheDocument();
    expect(screen.getByText('RC-20261222-0001')).toBeInTheDocument();
    expect(screen.getByLabelText('Month')).toHaveValue('2026-12');
    expect(
      screen.getByRole('link', { name: 'Back to the saver' }),
    ).toHaveAttribute('href', '/admin/savers/s-1');
    // Printing is paused: the PDF is the only copy offered.
    expect(
      screen.queryByRole('button', { name: /print/i }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Download PDF' }));
    await waitFor(() => expect(saved).toHaveBeenCalled());
    expect(fake.calls.at(-1)).toMatchObject({
      url: '/reports/accounts/a-1/statement/pdf',
      params: { month: '2026-12' },
    });
    saved.mockRestore();
  });

  it('asks for another month', async () => {
    const fake = new FakeApi()
      .install()
      .on('GET /reports/accounts/a-1/statement', {
        status: 200,
        data: statement,
      });
    renderApp('/admin/savers/s-1/accounts/a-1/statement?month=2026-11', admin);
    await screen.findByRole('heading', { name: /Statement for/ });
    expect(fake.calls[0]!.params).toEqual({ month: '2026-11' });
  });
});
