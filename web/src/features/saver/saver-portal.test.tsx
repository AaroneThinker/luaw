import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FakeApi } from '@/test/fake-api';
import { renderApp, saver } from '@/test/render-app';
import type { Account, Message, MyWithdrawal, Transaction } from './api';

const UGX: Account = {
  id: 'acc-ugx',
  accountNumber: 'UGX-482910375',
  currency: 'UGX',
  status: 'ACTIVE',
  balance: '1500000',
  balanceFormatted: '1,500,000',
  available: '1250000',
  availableFormatted: '1,250,000',
};
const USD: Account = {
  id: 'acc-usd',
  accountNumber: 'USD-482910375',
  currency: 'USD',
  status: 'ACTIVE',
  balance: '40.50',
  balanceFormatted: '40.50',
  available: '40.50',
  availableFormatted: '40.50',
};

function withdrawal(over: Partial<MyWithdrawal> = {}): MyWithdrawal {
  return {
    id: 'wd-1',
    status: 'PENDING',
    accountId: UGX.id,
    accountNumber: UGX.accountNumber,
    currency: 'UGX',
    amount: '250000',
    amountFormatted: '250,000',
    note: 'School fees',
    requestedBy: null,
    createdAt: '2026-12-24T08:00:00Z',
    reviewedAt: null,
    rejectionReason: null,
    cancelledAt: null,
    payout: null,
    ...over,
  };
}

function message(over: Partial<Message> = {}): Message {
  return {
    id: 'n-1',
    type: 'collection_recorded',
    title: 'UGX 50,000 saved',
    body: 'New balance: UGX 1,500,000. Receipt CL-2412-0001.',
    data: { collectionId: 'c-1', accountId: UGX.id },
    readAt: null,
    createdAt: '2026-12-24T09:00:00Z',
    ...over,
  };
}

const page = <T,>(items: T[], extra: object = {}) => ({
  status: 200,
  data: { items, nextCursor: null, ...extra },
});

const writes = (fake: FakeApi) => fake.calls.filter((c) => c.method !== 'GET');

function setUp({
  accounts = [UGX, USD],
  withdrawals = [] as MyWithdrawal[],
  messages = [] as Message[],
} = {}) {
  const fake = new FakeApi().install();
  fake
    .on('GET /accounts/me', { status: 200, data: accounts })
    .on('GET /withdrawals/me', page(withdrawals))
    .on(
      'GET /notifications/me',
      page(messages, { unread: messages.filter((m) => !m.readAt).length }),
    )
    .on('GET /currencies', {
      status: 200,
      data: [
        { code: 'UGX', decimalPlaces: 0 },
        { code: 'USD', decimalPlaces: 2 },
      ],
    });
  return fake;
}

describe('saver home', () => {
  it('shows each balance, what can be withdrawn, and open requests', async () => {
    setUp({
      withdrawals: [withdrawal(), withdrawal({ id: 'wd-0', status: 'PAID' })],
      messages: [message()],
    });
    renderApp('/my', saver);

    expect(
      await screen.findByRole('heading', { name: 'Hello, Jane' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('UGX 1,500,000')).toBeInTheDocument();
    expect(
      screen.getByText(/UGX 1,250,000 can be withdrawn/),
    ).toBeInTheDocument();
    expect(screen.getByText('USD 40.50')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Withdraw from UGX-482910375' }),
    ).toHaveAttribute('href', '/my/withdrawals/new?account=acc-ugx');
    expect(
      screen.getByRole('link', { name: 'History of UGX-482910375' }),
    ).toHaveAttribute('href', '/my/accounts/acc-ugx');
    // Only the open request, not the paid one.
    const requests = await screen.findByRole('heading', {
      name: 'Your withdrawal requests',
    });
    const card = requests.closest('[data-slot="card"]') as HTMLElement;
    expect(within(card).getAllByRole('listitem')).toHaveLength(1);
    // The unread count in the menu.
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(
      await within(nav).findByRole('link', { name: /Messages 1 unread/ }),
    ).toBeInTheDocument();
  });

  it('says so when there is no account yet', async () => {
    setUp({ accounts: [] });
    renderApp('/my', saver);
    expect(
      await screen.findByText(/You have no savings account yet/),
    ).toBeInTheDocument();
  });
});

describe('an account', () => {
  it('lists entries newest first, marking those waiting for approval', async () => {
    const fake = setUp();
    const entries: Transaction[] = [
      {
        id: 't-2',
        type: 'COLLECTION',
        direction: 'CREDIT',
        amount: '50000',
        amountFormatted: '50,000',
        status: 'PENDING',
        receiptNumber: 'CL-2412-0002',
        description: null,
        occurredAt: '2026-12-24T09:00:00Z',
      },
      {
        id: 't-1',
        type: 'WITHDRAWAL',
        direction: 'DEBIT',
        amount: '100000',
        amountFormatted: '100,000',
        status: 'APPROVED',
        receiptNumber: 'WD-2412-0001',
        description: null,
        occurredAt: '2026-12-23T09:00:00Z',
      },
    ];
    fake.on('GET /accounts/me/acc-ugx/transactions', {
      status: 200,
      data: { currency: 'UGX', items: entries, nextCursor: null },
    });
    renderApp('/my/accounts/acc-ugx', saver);

    const list = await screen.findByRole('list', { name: 'Transactions' });
    const [saved, withdrawn] = within(list).getAllByRole('listitem');
    expect(within(saved!).getByText('Saved')).toBeInTheDocument();
    expect(
      within(saved!).getByText('Waiting for approval'),
    ).toBeInTheDocument();
    expect(saved).toHaveTextContent('In: +UGX 50,000');
    expect(withdrawn).toHaveTextContent('Out: −UGX 100,000');
    expect(withdrawn).toHaveTextContent('WD-2412-0001');
    expect(
      screen.getByRole('link', { name: 'Monthly statement' }),
    ).toHaveAttribute('href', '/my/accounts/acc-ugx/statement');
  });

  it("opens the saver's own statement", async () => {
    const fake = setUp();
    fake.on('GET /reports/me/accounts/acc-ugx/statement', {
      status: 200,
      data: {
        organisation: 'LUAW Savings',
        month: '2026-12',
        from: '2026-12-01',
        to: '2026-12-31',
        timeZone: 'Africa/Kampala',
        partial: true,
        generatedAt: '2026-12-25T08:00:00Z',
        saver: {
          id: 'saver-1',
          fullName: 'Jane Saver',
          customerNumber: null,
          phone: '+256700000000',
        },
        account: {
          id: 'acc-ugx',
          accountNumber: 'UGX-482910375',
          currency: 'UGX',
          currencyName: 'Uganda Shilling',
          status: 'ACTIVE',
        },
        openingBalanceFormatted: '0',
        moneyInFormatted: '0',
        moneyOutFormatted: '0',
        closingBalanceFormatted: '0',
        lines: [],
      },
    });
    renderApp('/my/accounts/acc-ugx/statement', saver);

    expect(
      await screen.findByRole('heading', {
        name: 'Statement for December 2026',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Back to the account' }),
    ).toHaveAttribute('href', '/my/accounts/acc-ugx');
    expect(
      fake.calls.some((c) => c.url === '/reports/accounts/acc-ugx/statement'),
    ).toBe(false);
  });
});

describe('withdrawing', () => {
  it('asks for at most what is available, with commas as you type', async () => {
    const user = userEvent.setup();
    const fake = setUp();
    fake.on('POST /withdrawals/me', { status: 201, data: withdrawal() });
    const { router } = renderApp('/my/withdrawals/new?account=acc-ugx', saver);

    const amount = await screen.findByLabelText('Amount (UGX)');
    expect(screen.getByLabelText('From')).toHaveValue('acc-ugx');
    await user.type(amount, '1300000');
    expect(amount).toHaveValue('1,300,000');
    await user.click(screen.getByRole('button', { name: 'Send request' }));
    expect(
      await screen.findByText('You can withdraw at most UGX 1,250,000.'),
    ).toBeInTheDocument();
    expect(writes(fake)).toHaveLength(0);

    await user.clear(amount);
    await user.type(amount, '250000');
    await user.type(
      screen.getByLabelText('What it is for (optional)'),
      'School fees',
    );
    await user.click(screen.getByRole('button', { name: 'Send request' }));

    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/my/withdrawals'),
    );
    expect(writes(fake)[0]!.body).toEqual({
      accountId: 'acc-ugx',
      amount: '250000',
      note: 'School fees',
    });
  });

  it('takes cents in a currency that has them', async () => {
    const user = userEvent.setup();
    const fake = setUp();
    fake.on('POST /withdrawals/me', { status: 201, data: withdrawal() });
    renderApp('/my/withdrawals/new?account=acc-usd', saver);

    await user.type(await screen.findByLabelText('Amount (USD)'), '12.5');
    await user.click(screen.getByRole('button', { name: 'Send request' }));

    await waitFor(() => expect(writes(fake)).toHaveLength(1));
    expect(writes(fake)[0]!.body).toEqual({
      accountId: 'acc-usd',
      amount: '12.5',
    });
  });

  it('says so when nothing can be withdrawn', async () => {
    setUp({
      accounts: [{ ...UGX, available: '0', availableFormatted: '0' }],
    });
    renderApp('/my/withdrawals/new', saver);
    expect(
      await screen.findByText(/There is nothing to withdraw right now/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Send request' }),
    ).not.toBeInTheDocument();
  });

  it('lists requests with the next step, and calls one off', async () => {
    const user = userEvent.setup();
    const fake = setUp({
      withdrawals: [
        withdrawal({ status: 'APPROVED' }),
        withdrawal({
          id: 'wd-0',
          status: 'REJECTED',
          rejectionReason: 'Balance too low on review',
          note: null,
        }),
      ],
    });
    fake.on('POST /withdrawals/me/wd-1/cancel', {
      status: 200,
      data: withdrawal({ status: 'CANCELLED' }),
    });
    renderApp('/my/withdrawals', saver);

    expect(
      await screen.findByText(/Collect the cash at the office/),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Not approved: Balance too low on review'),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', {
        name: 'Call off the request for UGX 250,000',
      }),
    );
    const dialog = await screen.findByRole('dialog');
    await user.click(
      within(dialog).getByRole('button', { name: 'Call it off' }),
    );

    await waitFor(() =>
      expect(writes(fake)[0]!.url).toBe('/withdrawals/me/wd-1/cancel'),
    );
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
  });
});

describe('messages', () => {
  it('lists messages with a link to what they are about, and marks them read', async () => {
    const user = userEvent.setup();
    const fake = setUp({
      messages: [
        message(),
        message({
          id: 'n-2',
          type: 'monthly_statement',
          title: 'Your Nov statement',
          body: 'Closing balance UGX 1,450,000.',
          data: { accountId: UGX.id, month: '2026-11' },
          readAt: '2026-12-02T08:00:00Z',
        }),
      ],
    });
    fake
      .on('POST /notifications/me/n-1/read', { status: 204 })
      .on('POST /notifications/me/read-all', { status: 204 });
    renderApp('/my/messages', saver);

    expect(
      await screen.findByRole('heading', { name: /Unread: UGX 50,000 saved/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Open the statement' }),
    ).toHaveAttribute('href', '/my/accounts/acc-ugx/statement?month=2026-11');
    expect(
      screen.getByRole('link', { name: 'See the account' }),
    ).toHaveAttribute('href', '/my/accounts/acc-ugx');

    await user.click(screen.getByRole('button', { name: 'Mark as read' }));
    await waitFor(() =>
      expect(writes(fake)[0]!.url).toBe('/notifications/me/n-1/read'),
    );
    await user.click(screen.getByRole('button', { name: 'Mark all as read' }));
    await waitFor(() =>
      expect(writes(fake)[1]!.url).toBe('/notifications/me/read-all'),
    );
  });
});

describe('my card', () => {
  it('shows the QR code with the name and customer number', async () => {
    const user = userEvent.setup();
    setUp().on('GET /savers/me', {
      status: 200,
      data: {
        fullName: 'Jane Saver',
        customerNumber: 'C000000123',
        qrCode: 'q-jane-123',
      },
    });
    renderApp('/my', saver);

    await user.click(await screen.findByRole('link', { name: 'My card' }));

    const qr = await screen.findByRole('img', {
      name: 'QR code for your savings card',
    });
    expect(qr).toHaveAttribute('data-qr', 'q-jane-123');
    expect(screen.getByText('C000000123')).toBeInTheDocument();
    expect(screen.getByText(/only finds your account/)).toBeInTheDocument();
  });

  it('says so when the card cannot load', async () => {
    setUp().on('GET /savers/me', {
      status: 404,
      data: { message: 'No savings card' },
    });
    renderApp('/my/card', saver);

    expect(await screen.findByText(/No savings card/)).toBeInTheDocument();
  });
});
