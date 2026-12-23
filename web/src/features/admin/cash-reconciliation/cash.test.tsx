import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FakeApi } from '@/test/fake-api';
import { admin, renderApp, superAdmin } from '@/test/render-app';
import type { CashRow, DayEnd, DayEndRow, Handover } from './api';

function cashRow(over: Partial<CashRow> = {}): CashRow {
  return {
    agent: { id: admin.id, fullName: admin.fullName },
    currency: 'UGX',
    collected: '1500000',
    collectedFormatted: '1,500,000',
    handedOver: '1000000',
    handedOverFormatted: '1,000,000',
    awaitingConfirmation: '200000',
    awaitingConfirmationFormatted: '200,000',
    collectionsReversed: '0',
    collectionsReversedFormatted: '0',
    cashInHand: '500000',
    cashInHandFormatted: '500,000',
    ...over,
  };
}

function handover(over: Partial<Handover> = {}): Handover {
  return {
    id: 'h-1',
    status: 'SUBMITTED',
    agent: { id: admin.id, fullName: admin.fullName },
    currency: 'UGX',
    amount: '200000',
    amountFormatted: '200,000',
    method: 'BANK',
    bankAccount: {
      id: 'b-1',
      bankName: 'Stanbic',
      branch: null,
      accountNumber: '9030012345',
    },
    reference: 'DS-0045821',
    handedOverAt: '2026-12-22T15:00:00Z',
    reviewedAt: null,
    note: null,
    createdAt: '2026-12-22T15:00:00Z',
    ...over,
  };
}

function dayRow(over: Partial<DayEndRow> = {}): DayEndRow {
  return {
    summaryId: 'sum-1',
    agent: { id: admin.id, fullName: admin.fullName },
    currency: 'UGX',
    status: 'SUBMITTED',
    collected: '700000',
    collectedFormatted: '700,000',
    handedOver: '200000',
    handedOverFormatted: '200,000',
    collectionsReversed: '0',
    collectionsReversedFormatted: '0',
    expected: '500000',
    expectedFormatted: '500,000',
    declared: '480000',
    declaredFormatted: '480,000',
    difference: '-20000',
    differenceFormatted: '-20,000',
    changedSinceSubmitted: false,
    agentNote: null,
    submittedAt: '2026-12-22T18:00:00Z',
    reviewNote: null,
    reviewedAt: null,
    ...over,
  };
}

const day = (rows: DayEndRow[]): DayEnd => ({
  date: '2026-12-22',
  timeZone: 'Africa/Kampala',
  rows,
});

describe('cash in hand', () => {
  let fake: FakeApi;
  beforeEach(() => {
    fake = new FakeApi().install();
  });

  it('shows the Super Admin what each Admin holds, with no handover form', async () => {
    fake.on('GET /cash-in-hand', {
      status: 200,
      data: [
        cashRow(),
        cashRow({
          agent: { id: 'admin-2', fullName: 'Sarah Akello' },
          cashInHand: '75000',
          cashInHandFormatted: '75,000',
        }),
      ],
    });
    renderApp('/admin/cash', superAdmin);

    expect(await screen.findByText('Sarah Akello')).toBeInTheDocument();
    expect(screen.getByText('UGX 500,000')).toBeInTheDocument();
    expect(screen.getByText('UGX 75,000')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Hand over cash' }),
    ).not.toBeInTheDocument();
  });

  it('lets an Admin hand cash over at the office, up to what they hold', async () => {
    const user = userEvent.setup();
    fake
      .on('GET /cash-in-hand', { status: 200, data: [cashRow()] })
      .on('POST /cash-handovers', {
        status: 201,
        data: handover({ method: 'CASH', bankAccount: null, reference: null }),
      });
    renderApp('/admin/cash', admin);

    await user.click(
      await screen.findByRole('button', { name: 'Hand over cash' }),
    );
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText('You hold UGX 500,000'),
    ).toBeInTheDocument();
    const amount = within(dialog).getByLabelText('Amount (UGX)');
    await user.type(amount, '600000');
    const save = within(dialog).getByRole('button', {
      name: 'Record handover',
    });
    await user.click(save);
    expect(
      within(dialog).getByText('You hold UGX 500,000.'),
    ).toBeInTheDocument();

    await user.clear(amount);
    await user.type(amount, '200000');
    await user.click(save);

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    const body = fake.calls.find((c) => c.method === 'POST')!.body as Record<
      string,
      unknown
    >;
    expect(body).toMatchObject({
      currencyCode: 'UGX',
      amount: '200000',
      method: 'CASH',
    });
    expect(body.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
    expect(body).not.toHaveProperty('bankAccountId');
  });

  it('asks for the bank and deposit slip for a bank deposit', async () => {
    const user = userEvent.setup();
    fake
      .on('GET /cash-in-hand', { status: 200, data: [cashRow()] })
      .on('GET /bank-accounts', {
        status: 200,
        data: [
          {
            id: 'b-1',
            currencyCode: 'UGX',
            bankName: 'Stanbic',
            branch: null,
            accountName: 'LUAW Savings',
            accountNumber: '9030012345',
            isActive: true,
          },
        ],
      })
      .on('POST /cash-handovers', { status: 201, data: handover() });
    renderApp('/admin/cash', admin);

    await user.click(
      await screen.findByRole('button', { name: 'Hand over cash' }),
    );
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByLabelText('Bank deposit'));
    expect(
      await within(dialog).findByRole('option', {
        name: 'Stanbic · 9030012345',
      }),
    ).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Amount (UGX)'), '200000');
    await user.click(
      within(dialog).getByRole('button', { name: 'Record handover' }),
    );
    expect(
      within(dialog).getByText('Enter the deposit slip number.'),
    ).toBeInTheDocument();

    await user.type(
      within(dialog).getByLabelText('Deposit slip number'),
      'DS-0045821',
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'Record handover' }),
    );

    await waitFor(() =>
      expect(fake.calls.some((c) => c.method === 'POST')).toBe(true),
    );
    expect(
      fake.calls.find((c) => c.url === '/bank-accounts')!.params,
    ).toMatchObject({ currency: 'UGX' });
    expect(fake.calls.find((c) => c.method === 'POST')!.body).toMatchObject({
      method: 'BANK',
      bankAccountId: 'b-1',
      reference: 'DS-0045821',
    });
  });
});

describe('handovers', () => {
  let fake: FakeApi;
  beforeEach(() => {
    fake = new FakeApi().install();
  });

  it('lets the Super Admin confirm or flag the ones waiting', async () => {
    const user = userEvent.setup();
    fake
      .on('GET /cash-handovers', {
        status: 200,
        data: { items: [handover()], nextCursor: null },
      })
      .on('POST /cash-handovers/h-1/confirm', {
        status: 200,
        data: handover({ status: 'CONFIRMED' }),
      })
      .on('POST /cash-handovers/h-1/flag', {
        status: 200,
        data: handover({ status: 'FLAGGED' }),
      });
    renderApp('/admin/cash?tab=handovers', superAdmin);

    expect(await screen.findByText('Slip DS-0045821')).toBeInTheDocument();
    expect(fake.calls[0]!.params).toMatchObject({ status: 'SUBMITTED' });

    await user.click(screen.getByRole('button', { name: 'Flag' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(
      within(dialog).getByLabelText('Reason'),
      'The slip shows UGX 150,000',
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'Flag handover' }),
    );
    await waitFor(() =>
      expect(fake.calls.some((c) => c.url.endsWith('/flag'))).toBe(true),
    );
    expect(fake.calls.find((c) => c.url.endsWith('/flag'))!.body).toEqual({
      note: 'The slip shows UGX 150,000',
    });

    await user.click(
      screen.getByRole('button', {
        name: `Confirm UGX 200,000 from ${admin.fullName}`,
      }),
    );
    await waitFor(() =>
      expect(fake.calls.some((c) => c.url.endsWith('/confirm'))).toBe(true),
    );
  });
});

describe('end of day', () => {
  let fake: FakeApi;
  beforeEach(() => {
    fake = new FakeApi().install();
  });

  it('shows the Super Admin each count, a shortage, and reconciles it', async () => {
    const user = userEvent.setup();
    fake
      .on('GET /day-end', {
        status: 200,
        data: day([
          dayRow({ changedSinceSubmitted: true, agentNote: 'Gave change' }),
          dayRow({
            summaryId: null,
            agent: { id: 'admin-2', fullName: 'Sarah Akello' },
            status: 'NOT_SUBMITTED',
            declared: null,
            declaredFormatted: null,
            difference: null,
            differenceFormatted: null,
          }),
        ]),
      })
      .on('POST /day-end/sum-1/reconcile', {
        status: 200,
        data: day([dayRow({ status: 'RECONCILED' })]),
      });
    renderApp('/admin/cash?tab=day-end', superAdmin);

    expect(await screen.findByText('Short 20,000')).toBeInTheDocument();
    expect(
      screen.getByText('Expected changed since declared'),
    ).toBeInTheDocument();
    expect(screen.getByText('Admin: Gave change')).toBeInTheDocument();
    expect(screen.getByText('Not declared')).toBeInTheDocument();
    expect(screen.getByLabelText('Day')).toHaveValue('2026-12-22');
    // Only the declared count can be reconciled.
    expect(screen.getAllByRole('button', { name: /^Reconcile/ })).toHaveLength(
      1,
    );

    await user.click(
      screen.getByRole('button', {
        name: `Reconcile UGX for ${admin.fullName}`,
      }),
    );
    await waitFor(() =>
      expect(fake.calls.some((c) => c.url.endsWith('/reconcile'))).toBe(true),
    );
    // The whole day is reloaded, not replaced by one Admin's rows.
    await waitFor(() =>
      expect(fake.calls.filter((c) => c.url === '/day-end')).toHaveLength(2),
    );
  });

  it('lets an Admin declare their count, 0 included', async () => {
    const user = userEvent.setup();
    const open = dayRow({
      status: 'NOT_SUBMITTED',
      summaryId: null,
      declared: null,
      declaredFormatted: null,
      difference: null,
      differenceFormatted: null,
    });
    fake
      .on('GET /day-end', {
        status: 200,
        data: day([
          open,
          {
            ...open,
            currency: 'USD',
            expected: '0.00',
            expectedFormatted: '0.00',
          },
        ]),
      })
      .on('POST /day-end', {
        status: 200,
        data: day([
          dayRow(),
          dayRow({
            summaryId: 'sum-2',
            currency: 'USD',
            collected: '0.00',
            collectedFormatted: '0.00',
            handedOver: '0.00',
            handedOverFormatted: '0.00',
            expected: '0.00',
            expectedFormatted: '0.00',
            declared: '0.00',
            declaredFormatted: '0.00',
            difference: '0.00',
            differenceFormatted: '0.00',
          }),
        ]),
      });
    renderApp('/admin/cash?tab=day-end&date=2026-12-22', admin);

    const ugx = await screen.findByLabelText('Counted (UGX)');
    await user.click(screen.getByRole('button', { name: 'Declare cash' }));
    expect(screen.getAllByText('Enter the amount, or 0.')).toHaveLength(2);

    await user.type(ugx, '480000');
    await user.type(screen.getByLabelText('Counted (USD)'), '0');
    await user.type(screen.getByLabelText('Note (optional)'), 'Gave change');
    await user.click(screen.getByRole('button', { name: 'Declare cash' }));

    await waitFor(() =>
      expect(fake.calls.some((c) => c.method === 'POST')).toBe(true),
    );
    expect(fake.calls.find((c) => c.method === 'POST')!.body).toEqual({
      date: '2026-12-22',
      declared: [
        { currencyCode: 'UGX', amount: '480000' },
        { currencyCode: 'USD', amount: '0' },
      ],
      note: 'Gave change',
    });
    expect(await screen.findByText('Short 20,000')).toBeInTheDocument();
    expect(screen.getByText('Balanced')).toBeInTheDocument();
  });
});
