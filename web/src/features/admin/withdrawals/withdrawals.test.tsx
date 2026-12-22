import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FakeApi } from '@/test/fake-api';
import { admin, renderApp, superAdmin } from '@/test/render-app';
import type { Withdrawal } from './api';

function withdrawal(over: Partial<Withdrawal> = {}): Withdrawal {
  return {
    id: 'w-1',
    status: 'PENDING',
    saver: {
      id: 'saver-1',
      fullName: 'Jane Namubiru',
      phone: '+256772123456',
      customerNumber: 'LUAW-000123',
    },
    accountId: 'acc-1',
    accountNumber: 'UGX-482910375',
    currency: 'UGX',
    amount: '1250000',
    amountFormatted: '1,250,000',
    note: 'School fees',
    requestedBy: null,
    createdAt: '2026-12-22T08:30:00Z',
    reviewedBy: null,
    reviewedAt: null,
    rejectionReason: null,
    cancelledAt: null,
    payout: null,
    ...over,
  };
}

const paid = withdrawal({
  status: 'PAID',
  reviewedBy: { id: 'admin-1', fullName: 'Peter Okello' },
  reviewedAt: '2026-12-22T09:00:00Z',
  payout: {
    receiptNumber: 'WD-20261222-0001',
    reversal: null,
    paidOutBy: { id: 'admin-1', fullName: 'Peter Okello' },
    paidOutAt: '2026-12-22T10:00:00Z',
    balanceAfter: '350000',
    balanceAfterFormatted: '350,000',
    confirmedWithCode: true,
    codeSkippedReason: null,
  },
});

describe('withdrawals list', () => {
  let fake: FakeApi;
  beforeEach(() => {
    fake = new FakeApi().install();
  });

  it('shows the ones waiting for approval first, with links', async () => {
    fake.on('GET /withdrawals', {
      status: 200,
      data: {
        items: [
          withdrawal(),
          withdrawal({
            id: 'w-2',
            requestedBy: { id: 'admin-2', fullName: 'Sarah Akello' },
          }),
        ],
        nextCursor: null,
      },
    });
    renderApp('/admin/withdrawals', admin);

    const first = await screen.findAllByRole('link', {
      name: 'Jane Namubiru',
    });
    expect(first[0]).toHaveAttribute('href', '/admin/withdrawals/w-1');
    expect(screen.getAllByText('UGX 1,250,000')).toHaveLength(2);
    expect(screen.getAllByText('UGX-482910375')[0]).toBeInTheDocument();
    expect(
      screen.getByText('by Sarah Akello for the saver'),
    ).toBeInTheDocument();
    expect(fake.calls[0]!.params).toMatchObject({ status: 'PENDING' });
    expect(screen.getByRole('button', { name: 'To approve' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('follows the status in the link, e.g. from the dashboard', async () => {
    fake.on('GET /withdrawals', {
      status: 200,
      data: { items: [], nextCursor: null },
    });
    renderApp('/admin/withdrawals?status=APPROVED', admin);

    expect(
      await screen.findByText(
        'No approved withdrawals are waiting to be paid out.',
      ),
    ).toBeInTheDocument();
    expect(fake.calls[0]!.params).toMatchObject({ status: 'APPROVED' });
  });

  it('switches filter, and "All" sends no status', async () => {
    const user = userEvent.setup();
    fake.on('GET /withdrawals', {
      status: 200,
      data: { items: [], nextCursor: null },
    });
    const { router } = renderApp('/admin/withdrawals', admin);
    await screen.findByText('No withdrawals are waiting for approval.');

    await user.click(screen.getByRole('button', { name: 'All' }));

    expect(await screen.findByText('No withdrawals yet.')).toBeInTheDocument();
    expect(router.state.location.search).toBe('?status=ALL');
    expect(fake.calls.at(-1)!.params?.status).toBeUndefined();
  });

  it('loads more with the cursor', async () => {
    const user = userEvent.setup();
    fake
      .on('GET /withdrawals', {
        status: 200,
        data: { items: [withdrawal()], nextCursor: 'w-1' },
      })
      .on('GET /withdrawals', {
        status: 200,
        data: {
          items: [
            withdrawal({
              id: 'w-9',
              saver: { ...withdrawal().saver, fullName: 'Moses Kato' },
            }),
          ],
          nextCursor: null,
        },
      });
    renderApp('/admin/withdrawals', admin);

    await user.click(await screen.findByRole('button', { name: 'Show more' }));

    expect(
      await screen.findByRole('link', { name: 'Moses Kato' }),
    ).toBeInTheDocument();
    expect(fake.calls[1]!.params).toMatchObject({ cursor: 'w-1' });
    expect(
      screen.queryByRole('button', { name: 'Show more' }),
    ).not.toBeInTheDocument();
  });
});

describe('one withdrawal', () => {
  let fake: FakeApi;
  beforeEach(() => {
    fake = new FakeApi().install();
  });

  it('approves a pending request', async () => {
    const user = userEvent.setup();
    fake
      .on('GET /withdrawals/w-1', { status: 200, data: withdrawal() })
      .on('POST /withdrawals/w-1/approve', {
        status: 200,
        data: withdrawal({
          status: 'APPROVED',
          reviewedBy: { id: 'admin-1', fullName: 'Peter Okello' },
          reviewedAt: '2026-12-22T09:00:00Z',
        }),
      })
      .on('GET /withdrawals', {
        status: 200,
        data: { items: [], nextCursor: null },
      })
      .on('GET /reports/pending-approvals', {
        status: 200,
        data: { total: 0, items: [] },
      });
    renderApp('/admin/withdrawals/w-1', admin);

    expect(
      await screen.findByRole('heading', { name: 'UGX 1,250,000' }),
    ).toBeInTheDocument();
    expect(screen.getByText('School fees')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Approve' }));

    expect(await screen.findByText('Approved, to pay out')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Approve' }),
    ).not.toBeInTheDocument();
    expect(screen.getByText('by Peter Okello')).toBeInTheDocument();
  });

  it('rejects with a reason, and asks for one first', async () => {
    const user = userEvent.setup();
    fake
      .on('GET /withdrawals/w-1', { status: 200, data: withdrawal() })
      .on('POST /withdrawals/w-1/reject', {
        status: 200,
        data: withdrawal({
          status: 'REJECTED',
          rejectionReason: 'Come with your national ID',
          reviewedBy: { id: 'admin-1', fullName: 'Peter Okello' },
          reviewedAt: '2026-12-22T09:00:00Z',
        }),
      })
      .on('GET /withdrawals', {
        status: 200,
        data: { items: [], nextCursor: null },
      })
      .on('GET /reports/pending-approvals', {
        status: 200,
        data: { total: 0, items: [] },
      });
    renderApp('/admin/withdrawals/w-1', admin);

    await user.click(await screen.findByRole('button', { name: 'Reject' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(
      within(dialog).getByRole('button', { name: 'Reject withdrawal' }),
    );
    expect(
      within(dialog).getByText(/Say why, so the saver knows/),
    ).toBeInTheDocument();
    expect(fake.calls.some((c) => c.url.endsWith('/reject'))).toBe(false);

    await user.type(
      within(dialog).getByLabelText('Reason'),
      '  Come with your national ID ',
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'Reject withdrawal' }),
    );

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    expect(
      fake.calls.find((c) => c.url === '/withdrawals/w-1/reject')!.body,
    ).toEqual({ reason: 'Come with your national ID' });
    expect(screen.getByText('Come with your national ID')).toBeInTheDocument();
    expect(
      screen.queryByText('Pay out at the counter'),
    ).not.toBeInTheDocument();
  });

  it('pays out with the code sent to the saver', async () => {
    const user = userEvent.setup();
    fake
      .on('GET /withdrawals/w-1', {
        status: 200,
        data: withdrawal({ status: 'APPROVED' }),
      })
      .on('POST /withdrawals/w-1/payout-code', {
        status: 200,
        data: { sentTo: '+256*****456', expiresAt: '2026-12-22T10:10:00Z' },
      })
      .on('POST /withdrawals/w-1/pay', {
        status: 400,
        data: { message: 'That code is wrong. 4 tries left.' },
      })
      .on('POST /withdrawals/w-1/pay', { status: 200, data: paid })
      .on('GET /withdrawals', {
        status: 200,
        data: { items: [], nextCursor: null },
      })
      .on('GET /reports/pending-approvals', {
        status: 200,
        data: { total: 0, items: [] },
      });
    renderApp('/admin/withdrawals/w-1', admin);

    await user.click(
      await screen.findByRole('button', { name: "Send code to saver's phone" }),
    );
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Code sent to +256*****456.',
    );
    expect(
      screen.getByRole('button', { name: 'Send a new code' }),
    ).toBeInTheDocument();
    // An Admin can't go without the code.
    expect(
      screen.queryByRole('button', { name: 'Pay without the code' }),
    ).not.toBeInTheDocument();

    const record = screen.getByRole('button', {
      name: 'Record payout of UGX 1,250,000',
    });
    const codeBox = screen.getByLabelText('Code from the saver');
    await user.type(codeBox, '12a3');
    await user.click(record);
    expect(
      screen.getByText('Enter the 6 digits the saver reads out.'),
    ).toBeInTheDocument();

    await user.clear(codeBox);
    await user.type(codeBox, '111111');
    await user.click(record);
    expect(
      await screen.findByText('That code is wrong. 4 tries left.'),
    ).toBeInTheDocument();

    await user.clear(codeBox);
    await user.type(codeBox, '482913');
    await user.click(record);

    expect(await screen.findByText('WD-20261222-0001')).toBeInTheDocument();
    expect(screen.getByText('UGX 350,000')).toBeInTheDocument();
    expect(screen.getByText('Given by the saver')).toBeInTheDocument();
    // Whoever paid it out can ask to reverse it.
    expect(
      screen.getByRole('button', { name: 'Reverse this payout' }),
    ).toBeInTheDocument();
    expect(
      fake.calls.filter((c) => c.url === '/withdrawals/w-1/pay').at(-1)!.body,
    ).toEqual({ code: '482913' });
    expect(
      screen.queryByText('Pay out at the counter'),
    ).not.toBeInTheDocument();
  });

  it('lets the Super Admin pay without the code, with a reason', async () => {
    const user = userEvent.setup();
    fake
      .on('GET /withdrawals/w-1', { status: 200, data: withdrawal() })
      .on('POST /withdrawals/w-1/pay', {
        status: 200,
        data: {
          ...paid,
          payout: {
            ...paid.payout!,
            confirmedWithCode: false,
            codeSkippedReason: 'Lost phone; checked national ID',
          },
        },
      })
      .on('GET /withdrawals', {
        status: 200,
        data: { items: [], nextCursor: null },
      })
      .on('GET /reports/pending-approvals', {
        status: 200,
        data: { total: 0, items: [] },
      });
    renderApp('/admin/withdrawals/w-1', superAdmin);

    await user.click(
      await screen.findByRole('button', { name: 'Pay without the code' }),
    );
    expect(
      screen.queryByRole('button', { name: "Send code to saver's phone" }),
    ).not.toBeInTheDocument();
    const record = screen.getByRole('button', {
      name: 'Record payout of UGX 1,250,000',
    });
    await user.type(
      screen.getByLabelText('Why are you paying without the code?'),
      'Lost',
    );
    await user.click(record);
    expect(
      screen.getByText(/Say why you are paying without the code/),
    ).toBeInTheDocument();

    await user.type(
      screen.getByLabelText('Why are you paying without the code?'),
      ' phone; checked national ID',
    );
    await user.click(record);

    expect(await screen.findByText('Not used')).toBeInTheDocument();
    expect(
      screen.getByText('Lost phone; checked national ID'),
    ).toBeInTheDocument();
    expect(fake.calls.find((c) => c.url.endsWith('/pay'))!.body).toEqual({
      skipCodeReason: 'Lost phone; checked national ID',
    });
  });

  it('only lets whoever asked for the saver reject it', async () => {
    fake.on('GET /withdrawals/w-1', {
      status: 200,
      data: withdrawal({
        requestedBy: { id: admin.id, fullName: admin.fullName },
      }),
    });
    renderApp('/admin/withdrawals/w-1', admin);

    expect(
      await screen.findByText('You asked for this one'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reject' })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Approve' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText('Pay out at the counter'),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(`by ${admin.fullName}, for the saver`),
    ).toBeInTheDocument();
  });

  it('shows a request that is not found', async () => {
    fake.on('GET /withdrawals/nope', {
      status: 404,
      data: { message: 'Withdrawal not found' },
    });
    renderApp('/admin/withdrawals/nope', admin);

    expect(await screen.findByText('Withdrawal not found')).toBeInTheDocument();
  });
});
