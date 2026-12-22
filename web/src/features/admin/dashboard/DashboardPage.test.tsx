import { screen } from '@testing-library/react';
import { FakeApi } from '@/test/fake-api';
import { admin, renderApp, superAdmin } from '@/test/render-app';

describe('DashboardPage', () => {
  let fake: FakeApi;
  beforeEach(() => {
    fake = new FakeApi().install();
  });

  it('lists what is waiting, with links to where it is handled', async () => {
    fake
      .on('GET /reports/pending-approvals', {
        status: 200,
        data: {
          total: 1250,
          items: [
            { kind: 'saver_registrations', count: 0, oldest: null },
            {
              kind: 'withdrawals_to_pay',
              count: 1248,
              oldest: '2026-12-20T08:00:00Z',
            },
            { kind: 'reversals', count: 2, oldest: '2026-12-21T08:00:00Z' },
          ],
        },
      })
      .on('GET /cash-in-hand', { status: 200, data: [] });
    renderApp('/admin', admin);

    expect(
      await screen.findByText('1,250 items to handle'),
    ).toBeInTheDocument();
    const payouts = screen.getByRole('link', {
      name: /Withdrawals to pay out/,
    });
    expect(payouts).toHaveAttribute(
      'href',
      '/admin/withdrawals?status=APPROVED',
    );
    expect(payouts).toHaveTextContent('1,248');
    // Nothing waiting: not listed.
    expect(
      screen.queryByText('Saver sign-ups to approve'),
    ).not.toBeInTheDocument();
  });

  it('shows the Super Admin savings per currency and savers', async () => {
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
          savers: { PENDING: 3, ACTIVE: 2418, SUSPENDED: 0, DEACTIVATED: 1 },
          currencies: [
            {
              currency: 'UGX',
              name: 'Uganda Shilling',
              isActive: true,
              accounts: { ACTIVE: 2400, FROZEN: 1, CLOSED: 0, total: 2401 },
              balance: '350000000',
              balanceFormatted: '350,000,000',
              heldForWithdrawals: '200000',
              heldForWithdrawalsFormatted: '200,000',
              cashWithAdmins: '1500000',
              cashWithAdminsFormatted: '1,500,000',
            },
          ],
        },
      });
    renderApp('/admin', superAdmin);

    expect(await screen.findByText('UGX 350,000,000')).toBeInTheDocument();
    expect(screen.getByText('UGX 1,500,000')).toBeInTheDocument();
    expect(screen.getByText('2,418')).toBeInTheDocument();
    expect(
      screen.getByText('Nothing is waiting. All caught up.'),
    ).toBeInTheDocument();
    expect(fake.calls.some((c) => c.url === '/cash-in-hand')).toBe(false);
  });

  it("shows an Admin the cash they hold, not the organisation's totals", async () => {
    fake
      .on('GET /reports/pending-approvals', {
        status: 200,
        data: { total: 0, items: [] },
      })
      .on('GET /cash-in-hand', {
        status: 200,
        data: [
          {
            agent: { id: 'admin-1', fullName: 'Peter Okello' },
            currency: 'UGX',
            cashInHand: '480000',
            cashInHandFormatted: '480,000',
            awaitingConfirmation: '0',
            awaitingConfirmationFormatted: '0',
          },
        ],
      });
    renderApp('/admin', admin);

    expect(await screen.findByText('UGX 480,000')).toBeInTheDocument();
    expect(fake.calls.some((c) => c.url === '/reports/savings-totals')).toBe(
      false,
    );
  });

  it("says so when a report can't load", async () => {
    fake
      .on('GET /reports/pending-approvals', {
        status: 500,
        data: { statusCode: 500, message: 'Internal server error' },
      })
      .on('GET /cash-in-hand', { status: 200, data: [] });
    renderApp('/admin', admin);
    expect(
      await screen.findByText('Internal server error'),
    ).toBeInTheDocument();
  });
});
