import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FakeApi } from '@/test/fake-api';
import { admin, renderApp, superAdmin } from '@/test/render-app';
import type { Saver, SaverSummary } from './api';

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

const summary: SaverSummary = {
  id: 's-1',
  status: 'ACTIVE',
  fullName: 'Jane Namubiru',
  username: 'jane.n',
  phone: '+256772123456',
  createdAt: '2026-12-01T08:00:00Z',
  customerNumber: 'C482910375',
  area: 'Kawempe',
};

function saver(over: Partial<Saver> = {}): Saver {
  return {
    id: 's-1',
    status: 'ACTIVE',
    fullName: 'Jane Namubiru',
    username: 'jane.n',
    email: null,
    phone: '+256772123456',
    phoneVerified: false,
    createdAt: '2026-12-01T08:00:00Z',
    customerNumber: 'C482910375',
    qrCode: 'qr',
    nfcCardUid: null,
    nationalId: 'CM9001234567AB',
    area: 'Kawempe',
    photoUrl: null,
    nationalIdPhotoUrl: null,
    nextOfKin: { name: 'John Mukasa', phone: null, relationship: 'Brother' },
    preferredCurrency: 'UGX',
    registeredById: 'admin-1',
    registeredAt: '2026-12-01T08:00:00Z',
    approvedById: null,
    approvedAt: null,
    accounts: [
      {
        id: 'acc-1',
        accountNumber: 'UGX-482910375',
        currency: 'UGX',
        status: 'ACTIVE',
        balance: '1500000',
        balanceFormatted: '1,500,000',
        available: '1250000',
        availableFormatted: '1,250,000',
      },
    ],
    ...over,
  };
}

describe('savers list', () => {
  let fake: FakeApi;
  beforeEach(() => {
    fake = new FakeApi().install();
  });

  it('lists savers with links to each, and to register one', async () => {
    fake.on('GET /savers', {
      status: 200,
      data: { items: [summary], nextCursor: null },
    });
    renderApp('/admin/savers', admin);

    expect(
      await screen.findByRole('link', { name: 'Jane Namubiru' }),
    ).toHaveAttribute('href', '/admin/savers/s-1');
    expect(screen.getByText('C482910375')).toBeInTheDocument();
    expect(screen.getByText('Kawempe')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Register a saver' }),
    ).toHaveAttribute('href', '/admin/savers/new');
    expect(fake.calls[0]!.params).toMatchObject({ limit: 25 });
    expect(fake.calls[0]!.params?.status).toBeUndefined();
  });

  it('searches once 2 or more characters are typed', async () => {
    const user = userEvent.setup();
    fake
      .on('GET /savers', {
        status: 200,
        data: { items: [summary], nextCursor: null },
      })
      .on('GET /savers', {
        status: 200,
        data: { items: [], nextCursor: null },
      });
    const { router } = renderApp('/admin/savers', admin);
    await screen.findByRole('link', { name: 'Jane Namubiru' });

    const box = screen.getByRole('searchbox', { name: 'Search savers' });
    await user.type(box, 'z');
    await new Promise((r) => setTimeout(r, 400));
    expect(fake.calls).toHaveLength(1);

    await user.type(box, 'q');
    expect(
      await screen.findByText('No savers match “zq”.'),
    ).toBeInTheDocument();
    expect(fake.calls.at(-1)!.params).toMatchObject({ q: 'zq' });
    expect(router.state.location.search).toBe('?q=zq');
  });

  it('filters by status', async () => {
    const user = userEvent.setup();
    fake.on('GET /savers', {
      status: 200,
      data: { items: [], nextCursor: null },
    });
    renderApp('/admin/savers', admin);
    await screen.findByText('No savers yet. Register the first one.');

    await user.click(screen.getByRole('button', { name: 'Suspended' }));

    expect(
      await screen.findByText('No savers are suspended.'),
    ).toBeInTheDocument();
    expect(fake.calls.at(-1)!.params).toMatchObject({ status: 'SUSPENDED' });
  });
});

describe('registering a saver', () => {
  let fake: FakeApi;
  beforeEach(() => {
    fake = new FakeApi().install();
    fake.on('GET /currencies', { status: 200, data: CURRENCIES });
  });

  it('says what is missing', async () => {
    const user = userEvent.setup();
    renderApp('/admin/savers/new', admin);
    await screen.findByLabelText(/UGX/);

    await user.click(screen.getByLabelText(/UGX/));
    await user.click(screen.getByRole('button', { name: 'Register saver' }));

    expect(await screen.findByText('Enter the full name')).toBeInTheDocument();
    expect(
      screen.getByText(/Enter the saver's phone number/),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Choose at least one currency to save in'),
    ).toBeInTheDocument();
    expect(fake.calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('sends a local phone in international format and leaves blanks out', async () => {
    const user = userEvent.setup();
    fake
      .on('POST /savers', { status: 201, data: saver() })
      .on('GET /savers/s-1', { status: 200, data: saver() });
    const { router } = renderApp('/admin/savers/new', admin);
    await screen.findByLabelText(/USD/);

    await user.type(screen.getByLabelText('Full name'), ' Jane Namubiru ');
    await user.type(screen.getByLabelText('Phone'), '0772 123 456');
    await user.type(screen.getByLabelText('Area (optional)'), 'Kawempe');
    await user.click(screen.getByLabelText(/USD/));
    await user.selectOptions(screen.getByLabelText('Main currency'), 'USD');
    await user.type(
      screen.getByLabelText('Relationship to the saver'),
      'Brother',
    );
    await user.click(screen.getByRole('button', { name: 'Register saver' }));

    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/admin/savers/s-1'),
    );
    expect(fake.calls.find((c) => c.method === 'POST')!.body).toEqual({
      fullName: 'Jane Namubiru',
      phone: '+256772123456',
      currencies: ['UGX', 'USD'],
      preferredCurrency: 'USD',
      area: 'Kawempe',
      nextOfKinRelationship: 'Brother',
    });
  });

  it('shows why the API refused', async () => {
    const user = userEvent.setup();
    fake.on('POST /savers', {
      status: 409,
      data: { message: 'This phone number is already registered' },
    });
    renderApp('/admin/savers/new', admin);
    await screen.findByLabelText(/UGX/);

    await user.type(screen.getByLabelText('Full name'), 'Jane Namubiru');
    await user.type(screen.getByLabelText('Phone'), '+256772123456');
    await user.click(screen.getByRole('button', { name: 'Register saver' }));

    expect(
      await screen.findByText('This phone number is already registered'),
    ).toBeInTheDocument();
  });
});

describe('one saver', () => {
  let fake: FakeApi;
  beforeEach(() => {
    fake = new FakeApi().install();
    fake.on('GET /currencies', { status: 200, data: CURRENCIES });
  });

  it('shows the accounts, details and photo', async () => {
    fake
      .on('GET /savers/s-1', {
        status: 200,
        data: saver({ photoUrl: '/api/v1/savers/s-1/photo?v=abc' }),
      })
      .on('GET /savers/s-1/photo', { status: 200, data: new Blob(['x']) });
    renderApp('/admin/savers/s-1', admin);

    expect(
      await screen.findByRole('heading', { name: 'Jane Namubiru' }),
    ).toBeInTheDocument();
    const accounts = screen.getByRole('table');
    expect(within(accounts).getByText('UGX-482910375')).toBeInTheDocument();
    expect(within(accounts).getByText('UGX 1,500,000')).toBeInTheDocument();
    expect(within(accounts).getByText('UGX 1,250,000')).toBeInTheDocument();
    expect(screen.getByText('John Mukasa (Brother)')).toBeInTheDocument();
    expect(screen.getByText('Not confirmed')).toBeInTheDocument();
    expect(
      await screen.findByRole('img', { name: 'Photo of Jane Namubiru' }),
    ).toHaveAttribute('src', expect.stringMatching(/^blob:/));
    expect(fake.calls.find((c) => c.url.endsWith('/photo'))!.auth).toBe(
      'Bearer access',
    );
  });

  it("links to the saver's history for the Super Admin only", async () => {
    fake.on('GET /savers/s-1', { status: 200, data: saver() });
    renderApp('/admin/savers/s-1', admin);
    await screen.findByRole('heading', { name: 'Jane Namubiru' });
    expect(
      screen.queryByRole('link', { name: 'History of this saver' }),
    ).not.toBeInTheDocument();
  });

  it("shows the Super Admin a link to the saver's history", async () => {
    fake.on('GET /savers/s-1', { status: 200, data: saver() });
    renderApp('/admin/savers/s-1', superAdmin);
    expect(
      await screen.findByRole('link', { name: 'History of this saver' }),
    ).toHaveAttribute('href', '/admin/audit-log?entityType=user&entityId=s-1');
  });

  it('opens an account in a currency the saver lacks', async () => {
    const user = userEvent.setup();
    fake
      .on('GET /savers/s-1', { status: 200, data: saver() })
      .on('POST /savers/s-1/accounts', {
        status: 201,
        data: [
          ...saver().accounts,
          {
            id: 'acc-2',
            accountNumber: 'USD-482910375',
            currency: 'USD',
            status: 'ACTIVE',
            balance: '0.00',
            balanceFormatted: '0.00',
            available: '0.00',
            availableFormatted: '0.00',
          },
        ],
      });
    renderApp('/admin/savers/s-1', admin);

    await user.click(
      await screen.findByRole('button', { name: 'Open another account' }),
    );
    const dialog = await screen.findByRole('dialog');
    const choices = within(dialog).getAllByRole('option');
    expect(choices.map((o) => o.textContent)).toEqual(['USD · US Dollar']);
    await user.click(
      within(dialog).getByRole('button', { name: 'Open account' }),
    );

    expect(await screen.findByText('USD-482910375')).toBeInTheDocument();
    expect(
      fake.calls.find((c) => c.url === '/savers/s-1/accounts')!.body,
    ).toEqual({ currencyCode: 'USD' });
    // An empty account has nothing to withdraw.
    expect(
      screen.getAllByRole('button', { name: /Ask to withdraw/ }),
    ).toHaveLength(1);
  });

  it('asks to withdraw for the saver, at most what is available', async () => {
    const user = userEvent.setup();
    fake
      .on('GET /savers/s-1', { status: 200, data: saver() })
      .on('POST /withdrawals', { status: 201, data: { id: 'w-1' } })
      .on('GET /withdrawals/w-1', {
        status: 404,
        data: { message: 'Withdrawal not found' },
      });
    const { router } = renderApp('/admin/savers/s-1', admin);

    await screen.findByRole('heading', { name: 'Jane Namubiru' });
    await user.click(
      screen.getByRole('button', {
        name: 'Ask to withdraw from UGX-482910375',
      }),
    );
    const dialog = await screen.findByRole('dialog');
    const amount = within(dialog).getByLabelText('Amount (UGX)');
    await user.type(amount, '1300000');
    expect(amount).toHaveValue('1,300,000');
    const send = within(dialog).getByRole('button', {
      name: 'Ask to withdraw',
    });
    await user.click(send);
    expect(
      within(dialog).getByText('At most UGX 1,250,000 is available.'),
    ).toBeInTheDocument();

    await user.clear(amount);
    await user.type(amount, '200000');
    await user.type(within(dialog).getByLabelText('Note (optional)'), 'Rent');
    await user.click(send);

    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/admin/withdrawals/w-1'),
    );
    expect(fake.calls.find((c) => c.url === '/withdrawals')!.body).toEqual({
      accountId: 'acc-1',
      amount: '200000',
      note: 'Rent',
    });
  });

  it('confirms the phone with the code the saver reads out', async () => {
    const user = userEvent.setup();
    fake
      .on('GET /savers/s-1', { status: 200, data: saver() })
      .on('POST /savers/s-1/phone-verification', {
        status: 200,
        data: { sentTo: '+256*****456', expiresAt: '2026-12-22T10:10:00Z' },
      })
      .on('POST /savers/s-1/phone-verification/confirm', {
        status: 200,
        data: { phoneVerified: true },
      })
      .on('GET /savers/s-1', {
        status: 200,
        data: saver({ phoneVerified: true }),
      });
    renderApp('/admin/savers/s-1', admin);

    await user.click(await screen.findByRole('button', { name: 'Send code' }));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Code sent to +256*****456.',
    );
    await user.type(screen.getByLabelText('Code from the saver'), '482913');
    await user.click(screen.getByRole('button', { name: 'Confirm phone' }));

    expect(await screen.findByText('Confirmed')).toBeInTheDocument();
    expect(fake.calls.find((c) => c.url.endsWith('/confirm'))!.body).toEqual({
      code: '482913',
    });
    expect(
      screen.queryByRole('button', { name: 'Send code' }),
    ).not.toBeInTheDocument();
  });

  it('uploads a photo, and refuses files that are not images', async () => {
    const user = userEvent.setup({ applyAccept: false });
    fake
      .on('GET /savers/s-1', { status: 200, data: saver() })
      .on('PUT /savers/s-1/photo', {
        status: 200,
        data: { url: '/api/v1/savers/s-1/photo?v=new' },
      });
    renderApp('/admin/savers/s-1', admin);
    const input = await screen.findByLabelText('Choose photo file');

    await user.upload(
      input,
      new File(['%PDF'], 'id.pdf', { type: 'application/pdf' }),
    );
    expect(
      screen.getByText('Choose a JPEG, PNG or WebP image.'),
    ).toBeInTheDocument();

    const photo = new File(['jpeg'], 'jane.jpg', { type: 'image/jpeg' });
    await user.upload(input, photo);

    await waitFor(() =>
      expect(fake.calls.some((c) => c.method === 'PUT')).toBe(true),
    );
    const body = fake.calls.find((c) => c.method === 'PUT')!.body as FormData;
    expect(body.get('file')).toBe(photo);
  });

  it('shows a saver that is not found', async () => {
    fake.on('GET /savers/nope', {
      status: 404,
      data: { message: 'Saver not found' },
    });
    renderApp('/admin/savers/nope', admin);

    expect(await screen.findByText('Saver not found')).toBeInTheDocument();
  });
});
