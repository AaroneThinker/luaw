import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Collection } from '@/features/admin/collections/api';
import { FakeApi } from '@/test/fake-api';
import { admin, renderApp, superAdmin } from '@/test/render-app';
import type { Reversal } from './api';

function reversal(over: Partial<Reversal> = {}): Reversal {
  return {
    id: 'r-1',
    receiptNumber: 'RV-20261222-AB12CD',
    status: 'PENDING',
    direction: 'DEBIT',
    currency: 'UGX',
    amount: '50000',
    amountFormatted: '50,000',
    reason: 'Entered twice by mistake',
    requestedBy: { id: admin.id, fullName: admin.fullName },
    requestedAt: '2026-12-22T10:00:00Z',
    reviewedBy: null,
    reviewedAt: null,
    reviewNote: null,
    effectiveAt: null,
    saver: { id: 's-1', fullName: 'Jane Namubiru', customerNumber: 'C1' },
    accountId: 'acc-1',
    reverses: {
      id: 'e-1',
      type: 'COLLECTION',
      receiptNumber: 'RC-20261222-7F3K9Q',
      amount: '50000',
      amountFormatted: '50,000',
      occurredAt: '2026-12-22T09:15:00Z',
      collectionId: 'c-1',
      withdrawalId: null,
    },
    ...over,
  };
}

const collection: Collection = {
  id: 'c-1',
  receiptNumber: 'RC-20261222-7F3K9Q',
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
  agent: { id: admin.id, fullName: admin.fullName },
  collectedAt: '2026-12-22T09:15:00Z',
  syncedAt: null,
  deviceId: 'd-1',
  latitude: null,
  longitude: null,
};

describe('reversals', () => {
  let fake: FakeApi;
  beforeEach(() => {
    fake = new FakeApi().install();
  });

  it('lists the ones waiting first, with what each cancels', async () => {
    fake.on('GET /reversals', {
      status: 200,
      data: { items: [reversal()], nextCursor: null },
    });
    renderApp('/admin/reversals', superAdmin);

    expect(
      await screen.findByRole('link', { name: 'RV-20261222-AB12CD' }),
    ).toHaveAttribute('href', '/admin/reversals/r-1');
    expect(screen.getByText('RC-20261222-7F3K9Q')).toBeInTheDocument();
    expect(screen.getByText('UGX 50,000')).toBeInTheDocument();
    expect(screen.getByText(`by ${admin.fullName}`)).toBeInTheDocument();
    expect(fake.calls[0]!.params).toMatchObject({ status: 'PENDING' });
  });

  it('lets an Admin ask to reverse a receipt they type', async () => {
    const user = userEvent.setup();
    fake
      .on('GET /reversals', {
        status: 200,
        data: { items: [], nextCursor: null },
      })
      .on('POST /reversals', { status: 201, data: reversal() })
      .on('GET /reversals/r-1', { status: 200, data: reversal() });
    const { router } = renderApp('/admin/reversals', admin);

    await screen.findByText('No reversals are waiting.');
    await user.click(screen.getByRole('button', { name: 'Reverse a receipt' }));
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText(/Your request waits for the Super Admin/),
    ).toBeInTheDocument();

    const number = within(dialog).getByLabelText('Receipt number');
    await user.type(number, 'RC-123');
    await user.type(within(dialog).getByLabelText('What went wrong?'), 'Oops');
    await user.click(
      within(dialog).getByRole('button', { name: 'Ask to reverse' }),
    );
    expect(
      within(dialog).getByText(/Enter a collection or payout receipt number/),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(/Say what went wrong/)).toBeInTheDocument();

    await user.clear(number);
    await user.type(number, ' rc-20261222-7f3k9q ');
    await user.type(
      within(dialog).getByLabelText('What went wrong?'),
      ' twice',
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'Ask to reverse' }),
    );

    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/admin/reversals/r-1'),
    );
    expect(fake.calls.find((c) => c.method === 'POST')!.body).toEqual({
      receiptNumber: 'RC-20261222-7F3K9Q',
      reason: 'Oops twice',
    });
    expect(
      await screen.findByText(/Waiting for the Super Admin. Nothing changes/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Approve reversal' }),
    ).not.toBeInTheDocument();
  });

  it('lets the Super Admin approve a waiting reversal', async () => {
    const user = userEvent.setup();
    fake
      .on('GET /reversals/r-1', { status: 200, data: reversal() })
      .on('POST /reversals/r-1/approve', {
        status: 200,
        data: reversal({
          status: 'APPROVED',
          reviewedBy: { id: superAdmin.id, fullName: superAdmin.fullName },
          reviewedAt: '2026-12-22T11:00:00Z',
          effectiveAt: '2026-12-22T11:00:00Z',
        }),
      });
    renderApp('/admin/reversals/r-1', superAdmin);

    expect(
      await screen.findByText(/and off Peter Okello's cash in hand/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'RC-20261222-7F3K9Q' }),
    ).toHaveAttribute('href', '/admin/collections/c-1');
    await user.click(screen.getByRole('button', { name: 'Approve reversal' }));

    expect(await screen.findByText('Balance changed')).toBeInTheDocument();
    expect(screen.getByText('Reversed')).toBeInTheDocument();
  });

  it('lets the Super Admin reject one with a reason', async () => {
    const user = userEvent.setup();
    fake
      .on('GET /reversals/r-1', { status: 200, data: reversal() })
      .on('POST /reversals/r-1/reject', {
        status: 200,
        data: reversal({
          status: 'REJECTED',
          reviewNote: 'The saver confirmed both payments',
          reviewedAt: '2026-12-22T11:00:00Z',
        }),
      });
    renderApp('/admin/reversals/r-1', superAdmin);

    await user.click(await screen.findByRole('button', { name: 'Reject' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(
      within(dialog).getByLabelText('Reason'),
      'The saver confirmed both payments',
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'Reject reversal' }),
    );

    expect(
      await screen.findByText('The saver confirmed both payments'),
    ).toBeInTheDocument();
    expect(fake.calls.find((c) => c.url.endsWith('/reject'))!.body).toEqual({
      reason: 'The saver confirmed both payments',
    });
  });

  it('reverses from a collection receipt, with its number filled in', async () => {
    const user = userEvent.setup();
    fake
      .on('GET /collections/c-1', { status: 200, data: collection })
      .on('POST /reversals', {
        status: 201,
        data: reversal({ status: 'APPROVED' }),
      })
      .on('GET /reversals/r-1', {
        status: 200,
        data: reversal({ status: 'APPROVED' }),
      });
    const { router } = renderApp('/admin/collections/c-1', superAdmin);

    await user.click(
      await screen.findByRole('button', { name: 'Reverse this collection' }),
    );
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText('Reverse RC-20261222-7F3K9Q?'),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(/Your reversal applies at once/),
    ).toBeInTheDocument();
    expect(
      within(dialog).queryByLabelText('Receipt number'),
    ).not.toBeInTheDocument();
    await user.type(
      within(dialog).getByLabelText('What went wrong?'),
      'Recorded for the wrong saver',
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'Reverse it' }),
    );

    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/admin/reversals/r-1'),
    );
    expect(fake.calls.find((c) => c.method === 'POST')!.body).toEqual({
      receiptNumber: 'RC-20261222-7F3K9Q',
      reason: 'Recorded for the wrong saver',
    });
  });

  it('links a reversed collection to its reversal, with no second one', async () => {
    fake.on('GET /collections/c-1', {
      status: 200,
      data: {
        ...collection,
        reversal: {
          id: 'r-1',
          status: 'PENDING',
          receiptNumber: 'RV-20261222-AB12CD',
        },
      },
    });
    renderApp('/admin/collections/c-1', admin);

    expect(
      await screen.findByRole('link', { name: 'RV-20261222-AB12CD' }),
    ).toHaveAttribute('href', '/admin/reversals/r-1');
    expect(
      screen.queryByRole('button', { name: 'Reverse this collection' }),
    ).not.toBeInTheDocument();
  });
});
