import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Saver } from '@/features/admin/savers/api';
import { FakeApi } from '@/test/fake-api';
import { admin, renderApp } from '@/test/render-app';

const hoursAgo = (h: number) =>
  new Date(Date.now() - h * 3_600_000).toISOString();

function signUp(over: Partial<Saver> = {}): Saver {
  return {
    id: 's-9',
    status: 'PENDING',
    fullName: 'Moses Kato',
    username: 'moses.k',
    email: null,
    phone: '+256701234567',
    phoneVerified: true,
    createdAt: hoursAgo(3),
    customerNumber: 'C100000009',
    qrCode: 'qr',
    nfcCardUid: null,
    nationalId: 'CM8001234567CD',
    area: 'Nansana',
    photoUrl: null,
    nationalIdPhotoUrl: null,
    nextOfKin: { name: null, phone: null, relationship: null },
    preferredCurrency: 'UGX',
    registeredById: null,
    registeredAt: null,
    approvedById: null,
    approvedAt: null,
    accounts: [
      {
        id: 'acc-9',
        accountNumber: 'UGX-100000009',
        currency: 'UGX',
        status: 'ACTIVE',
        balance: '0',
        balanceFormatted: '0',
        available: '0',
        availableFormatted: '0',
      },
    ],
    ...over,
  };
}

const emptyQueue = {
  status: 200,
  data: { items: [], nextCursor: null },
};

describe('approvals', () => {
  let fake: FakeApi;
  beforeEach(() => {
    fake = new FakeApi().install();
    fake.on('GET /currencies', { status: 200, data: [] });
  });

  it('lists sign-ups waiting, each opening the saver to review', async () => {
    const s = signUp();
    fake.on('GET /savers', {
      status: 200,
      data: {
        items: [
          {
            id: s.id,
            status: s.status,
            fullName: s.fullName,
            username: s.username,
            phone: s.phone,
            createdAt: s.createdAt,
            customerNumber: s.customerNumber,
            area: s.area,
          },
        ],
        nextCursor: null,
      },
    });
    renderApp('/admin/approvals', admin);

    const link = await screen.findByRole('link', {
      name: 'Review Moses Kato, signed up 3 hours ago',
    });
    expect(link).toHaveAttribute('href', '/admin/savers/s-9');
    expect(
      within(link).getByText('+256701234567 · Nansana · moses.k'),
    ).toBeInTheDocument();
    expect(screen.getByText('1 waiting, newest first')).toBeInTheDocument();
    expect(fake.calls.find((c) => c.url === '/savers')!.params).toMatchObject({
      status: 'PENDING',
    });
  });

  it('says when nothing is waiting', async () => {
    fake.on('GET /savers', emptyQueue);
    renderApp('/admin/approvals', admin);

    expect(
      await screen.findByText('Nothing is waiting. All caught up.'),
    ).toBeInTheDocument();
  });

  it('approves a sign-up and goes back to the queue', async () => {
    const user = userEvent.setup();
    fake
      .on('GET /savers/s-9', { status: 200, data: signUp() })
      .on('POST /savers/s-9/approve', {
        status: 200,
        data: signUp({ status: 'ACTIVE', approvedAt: hoursAgo(0) }),
      })
      .on('GET /savers', emptyQueue);
    const { router } = renderApp('/admin/savers/s-9', admin);

    expect(await screen.findByText('Review this sign-up')).toBeInTheDocument();
    // Nothing to do with money until approved.
    expect(
      screen.queryByRole('button', { name: 'Open another account' }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Approve sign-up' }));

    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/admin/approvals'),
    );
    expect(fake.calls.some((c) => c.url === '/savers/s-9/approve')).toBe(true);
  });

  it('warns when the phone is not confirmed, and shows a refusal', async () => {
    const user = userEvent.setup();
    fake
      .on('GET /savers/s-9', {
        status: 200,
        data: signUp({ phoneVerified: false }),
      })
      .on('POST /savers/s-9/approve', {
        status: 409,
        data: {
          message:
            'Only pending registrations can be reviewed; this saver is ACTIVE',
        },
      });
    const { router } = renderApp('/admin/savers/s-9', admin);

    expect(
      await screen.findByText(/The phone number isn't confirmed yet/),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Approve sign-up' }));

    expect(
      await screen.findByText(/Only pending registrations can be reviewed/),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/admin/savers/s-9');
  });

  it('rejects a sign-up with a reason', async () => {
    const user = userEvent.setup();
    fake
      .on('GET /savers/s-9', { status: 200, data: signUp() })
      .on('POST /savers/s-9/reject', {
        status: 200,
        data: signUp({ status: 'DEACTIVATED' }),
      })
      .on('GET /savers', emptyQueue);
    const { router } = renderApp('/admin/savers/s-9', admin);

    await screen.findByText('Review this sign-up');
    await user.click(screen.getByRole('button', { name: 'Reject' }));
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText(/gets your reason by SMS/),
    ).toBeInTheDocument();
    await user.click(
      within(dialog).getByRole('button', { name: 'Reject sign-up' }),
    );
    expect(within(dialog).getByText(/Say why/)).toBeInTheDocument();

    await user.type(
      within(dialog).getByLabelText('Reason'),
      "ID photo doesn't match the name",
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'Reject sign-up' }),
    );

    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/admin/approvals'),
    );
    expect(
      fake.calls.find((c) => c.url === '/savers/s-9/reject')!.body,
    ).toEqual({ reason: "ID photo doesn't match the name" });
  });
});
