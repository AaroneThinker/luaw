import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FakeApi } from '@/test/fake-api';
import { admin, renderApp, superAdmin } from '@/test/render-app';
import type { BankAccount, Currency } from './api';

const UGX: Currency = {
  code: 'UGX',
  name: 'Uganda Shilling',
  symbol: 'USh',
  decimalPlaces: 0,
  isActive: true,
};
const USD: Currency = {
  code: 'USD',
  name: 'US Dollar',
  symbol: '$',
  decimalPlaces: 2,
  isActive: true,
};
const KES: Currency = {
  code: 'KES',
  name: 'Kenyan Shilling',
  symbol: 'KSh',
  decimalPlaces: 2,
  isActive: false,
};

const STANBIC: BankAccount = {
  id: 'bank-1',
  currencyCode: 'UGX',
  bankName: 'Stanbic Bank',
  branch: 'Kampala Road',
  accountName: 'LUAW Savings Group',
  accountNumber: '9030012345678',
  isActive: true,
};

const writes = (fake: FakeApi) => fake.calls.filter((c) => c.method !== 'GET');

function setUp(
  currencies: Currency[] = [UGX, USD, KES],
  accounts: BankAccount[] = [STANBIC],
) {
  const fake = new FakeApi().install();
  fake
    .on('GET /currencies', { status: 200, data: currencies })
    .on('GET /bank-accounts', { status: 200, data: accounts });
  return fake;
}

describe('currencies and bank accounts', () => {
  it('lists every currency and bank account', async () => {
    const fake = setUp();
    renderApp('/admin/currencies', superAdmin);

    const ugx = (await screen.findByText('Uganda Shilling')).closest('tr')!;
    expect(within(ugx).getByText('In use')).toBeInTheDocument();
    const kes = screen.getByText('Kenyan Shilling').closest('tr')!;
    expect(within(kes).getByText('Not used')).toBeInTheDocument();
    expect(
      within(kes).getByRole('button', { name: 'Use KES again' }),
    ).toBeInTheDocument();
    // Account numbers are shown exactly as stored.
    expect(await screen.findByText('9030012345678')).toBeInTheDocument();
    expect(screen.getByText('Kampala Road')).toBeInTheDocument();
    expect(
      fake.calls.find((c) => c.url === '/currencies')!.params,
    ).toMatchObject({ all: true });
  });

  it('says what to expect with no bank accounts', async () => {
    setUp([UGX], []);
    renderApp('/admin/currencies', superAdmin);

    expect(
      await screen.findByText(/Admins can only hand cash over at the office/),
    ).toBeInTheDocument();
  });

  it('is for the Super Admin only', async () => {
    const fake = new FakeApi().install();
    const { router } = renderApp('/admin/currencies', admin);
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin'));
    expect(fake.calls.some((c) => c.url === '/currencies')).toBe(false);
  });

  it('adds a currency', async () => {
    const user = userEvent.setup();
    const fake = setUp([UGX]);
    fake.on('POST /currencies', { status: 201, data: KES });
    renderApp('/admin/currencies', superAdmin);

    await user.click(
      await screen.findByRole('button', { name: 'Add a currency' }),
    );
    const dialog = await screen.findByRole('dialog');
    await user.click(
      within(dialog).getByRole('button', { name: 'Add currency' }),
    );
    expect(
      await within(dialog).findByText('3 letters, e.g. KES'),
    ).toBeInTheDocument();
    expect(writes(fake)).toHaveLength(0);

    await user.type(within(dialog).getByLabelText('Code'), 'kes');
    await user.type(within(dialog).getByLabelText('Symbol'), 'KSh');
    await user.type(within(dialog).getByLabelText('Name'), 'Kenyan Shilling');
    await user.selectOptions(
      within(dialog).getByLabelText('Decimal places'),
      '0',
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'Add currency' }),
    );

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    expect(writes(fake)[0]!.body).toEqual({
      code: 'KES',
      name: 'Kenyan Shilling',
      symbol: 'KSh',
      decimalPlaces: 0,
    });
  });

  it('edits only what changed, and warns about fewer decimals', async () => {
    const user = userEvent.setup();
    const fake = setUp([USD], []);
    fake.on('PATCH /currencies/USD', {
      status: 200,
      data: { ...USD, symbol: 'US$' },
    });
    renderApp('/admin/currencies', superAdmin);

    await user.click(await screen.findByRole('button', { name: 'Edit USD' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText('Code')).toHaveAttribute('readonly');
    const symbol = within(dialog).getByLabelText('Symbol');
    await user.clear(symbol);
    await user.type(symbol, 'US$');
    await user.selectOptions(
      within(dialog).getByLabelText('Decimal places'),
      '0',
    );
    expect(within(dialog).getByText(/shown rounded to 0/)).toBeInTheDocument();
    await user.selectOptions(
      within(dialog).getByLabelText('Decimal places'),
      '2',
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'Save currency' }),
    );

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    expect(writes(fake)[0]!.body).toEqual({ symbol: 'US$' });
  });

  it('keeps the decimals of a currency savers have accounts in', async () => {
    const user = userEvent.setup();
    const fake = setUp([{ ...UGX, hasAccounts: true }], []);
    fake.on('PATCH /currencies/UGX', {
      status: 200,
      data: { ...UGX, name: 'Ugandan Shilling' },
    });
    renderApp('/admin/currencies', superAdmin);

    await user.click(await screen.findByRole('button', { name: 'Edit UGX' }));
    const dialog = await screen.findByRole('dialog');
    const decimals = within(dialog).getByLabelText('Decimal places');
    expect(decimals).toBeDisabled();
    expect(decimals).toHaveAccessibleDescription(
      'Fixed: savers have accounts in UGX, and their amounts use these decimals.',
    );
    const name = within(dialog).getByLabelText('Name');
    await user.clear(name);
    await user.type(name, 'Ugandan Shilling');
    await user.click(
      within(dialog).getByRole('button', { name: 'Save currency' }),
    );

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    expect(writes(fake)[0]!.body).toEqual({ name: 'Ugandan Shilling' });
  });

  it('stops using a currency and shows why when refused', async () => {
    const user = userEvent.setup();
    const fake = setUp([UGX], []);
    fake.on('PATCH /currencies/UGX', {
      status: 403,
      data: { statusCode: 403, message: 'Forbidden resource' },
    });
    renderApp('/admin/currencies', superAdmin);

    await user.click(
      await screen.findByRole('button', { name: 'Stop using UGX' }),
    );

    expect(await screen.findByText('Forbidden resource')).toBeInTheDocument();
    expect(writes(fake)[0]!.body).toEqual({ isActive: false });
  });

  it('adds a bank account in an active currency', async () => {
    const user = userEvent.setup();
    const fake = setUp([UGX, USD, KES], []);
    fake.on('POST /bank-accounts', { status: 201, data: STANBIC });
    renderApp('/admin/currencies', superAdmin);

    await user.click(
      await screen.findByRole('button', { name: 'Add a bank account' }),
    );
    const dialog = await screen.findByRole('dialog');
    const currency = within(dialog).getByLabelText('Currency');
    // Only currencies in use can get a bank account.
    expect(
      within(currency).queryByRole('option', { name: /KES/ }),
    ).not.toBeInTheDocument();

    await user.click(
      within(dialog).getByRole('button', { name: 'Add bank account' }),
    );
    expect(
      await within(dialog).findByText('Choose the currency'),
    ).toBeInTheDocument();

    await user.selectOptions(currency, 'UGX');
    await user.type(within(dialog).getByLabelText('Bank'), 'Stanbic Bank');
    await user.type(
      within(dialog).getByLabelText('Account name'),
      'LUAW Savings Group',
    );
    await user.type(
      within(dialog).getByLabelText('Account number'),
      ' 9030012345678 ',
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'Add bank account' }),
    );

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    expect(writes(fake)[0]!.body).toEqual({
      currencyCode: 'UGX',
      bankName: 'Stanbic Bank',
      accountName: 'LUAW Savings Group',
      accountNumber: '9030012345678',
    });
  });

  it("edits a bank account, keeping a branch that can't be removed", async () => {
    const user = userEvent.setup();
    const fake = setUp([UGX]);
    fake.on('PATCH /bank-accounts/bank-1', {
      status: 409,
      data: {
        statusCode: 409,
        message: 'That bank already has an account with this number',
      },
    });
    renderApp('/admin/currencies', superAdmin);

    await user.click(
      await screen.findByRole('button', {
        name: 'Edit Stanbic Bank 9030012345678',
      }),
    );
    const dialog = await screen.findByRole('dialog');
    await user.clear(within(dialog).getByLabelText('Branch (optional)'));
    await user.click(
      within(dialog).getByRole('button', { name: 'Save bank account' }),
    );
    expect(
      await within(dialog).findByText(
        "A branch can't be removed, only changed",
      ),
    ).toBeInTheDocument();

    await user.type(
      within(dialog).getByLabelText('Branch (optional)'),
      'Kampala Road',
    );
    const number = within(dialog).getByLabelText('Account number');
    await user.clear(number);
    await user.type(number, '9030099999999');
    await user.click(
      within(dialog).getByRole('button', { name: 'Save bank account' }),
    );

    expect(
      await within(dialog).findByText(
        'That bank already has an account with this number',
      ),
    ).toBeInTheDocument();
    expect(writes(fake)[0]!.body).toEqual({ accountNumber: '9030099999999' });
  });

  it('hides a bank account from Admins', async () => {
    const user = userEvent.setup();
    const fake = setUp([UGX]);
    fake
      .on('PATCH /bank-accounts/bank-1', {
        status: 200,
        data: { ...STANBIC, isActive: false },
      })
      .on('GET /bank-accounts', {
        status: 200,
        data: [{ ...STANBIC, isActive: false }],
      });
    renderApp('/admin/currencies', superAdmin);

    await user.click(
      await screen.findByRole('button', {
        name: 'Hide Stanbic Bank 9030012345678',
      }),
    );

    expect(await screen.findByText('Hidden')).toBeInTheDocument();
    expect(writes(fake)[0]!.body).toEqual({ isActive: false });
  });
});
