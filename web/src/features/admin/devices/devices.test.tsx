import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FakeApi } from '@/test/fake-api';
import { admin, renderApp, superAdmin } from '@/test/render-app';
import type { StaffSummary } from '../users/api';
import type { Device, WithSetupCode } from './api';

const GRACE = '0e6b1a3c-1111-4b6a-9c1d-000000000001';
const PETER = '0e6b1a3c-2222-4b6a-9c1d-000000000002';

function person(id: string, fullName: string, username: string): StaffSummary {
  return {
    id,
    role: 'ADMIN',
    status: 'ACTIVE',
    statusReason: null,
    fullName,
    username,
    email: null,
    phone: '+256700123456',
    locked: false,
    lockedUntil: null,
    mustChangePassword: false,
    passwordChangedAt: null,
    lastLoginAt: null,
    createdAt: '2026-12-01T08:00:00Z',
    createdBy: null,
    activeDevices: 1,
  };
}
const STAFF = [
  person(GRACE, 'Grace Achieng', 'grace.a'),
  person(PETER, 'Peter Okello', 'peter'),
];

function device(over: Partial<Device> = {}): Device {
  return {
    id: 'dev-1',
    type: 'POS_TERMINAL',
    serialNumber: 'V2S0042',
    vendor: 'Sunmi',
    model: 'V2s',
    label: 'Kawempe terminal',
    status: 'ACTIVE',
    agent: { id: GRACE, fullName: 'Grace Achieng', username: 'grace.a' },
    linked: true,
    biometricLogin: true,
    enrolledAt: '2026-12-02T09:00:00Z',
    setupCodePending: false,
    lastSeenAt: '2026-12-24T08:00:00Z',
    deactivatedAt: null,
    deactivationReason: null,
    createdAt: '2026-12-01T08:00:00Z',
    ...over,
  };
}

function withCode(over: Partial<Device> = {}): WithSetupCode {
  return {
    ...device({ linked: false, enrolledAt: null, setupCodePending: true }),
    ...over,
    enrollmentCode: 'K7MQ2XPA',
    enrollmentExpiresAt: '2026-12-26T09:00:00Z',
  };
}

const writes = (fake: FakeApi) => fake.calls.filter((c) => c.method !== 'GET');

describe('devices list', () => {
  let fake: FakeApi;
  beforeEach(() => {
    fake = new FakeApi().install();
    fake.on('GET /users', {
      status: 200,
      data: { items: STAFF, nextCursor: null },
    });
  });

  it('lists devices with their state and who uses them', async () => {
    fake.on('GET /devices', {
      status: 200,
      data: {
        items: [
          device(),
          device({
            id: 'dev-2',
            label: null,
            serialNumber: 'PHONE-77',
            type: 'PHONE',
            linked: false,
            setupCodePending: true,
            agent: { id: PETER, fullName: 'Peter Okello', username: 'peter' },
          }),
          device({ id: 'dev-3', label: 'Old one', linked: false }),
          device({ id: 'dev-4', label: 'Lost one', status: 'DEACTIVATED' }),
        ],
        nextCursor: null,
      },
    });
    renderApp('/admin/devices', superAdmin);

    const first = await screen.findByRole('link', { name: 'Kawempe terminal' });
    expect(first).toHaveAttribute('href', '/admin/devices/dev-1');
    const row = first.closest('tr')!;
    expect(within(row).getByText('Linked')).toBeInTheDocument();
    expect(
      within(row).getByRole('link', { name: 'Grace Achieng' }),
    ).toHaveAttribute('href', `/admin/users/${GRACE}`);
    // No name: the serial number stands in.
    expect(screen.getByRole('link', { name: 'PHONE-77' })).toBeInTheDocument();
    expect(screen.getByText('Waiting to be set up')).toBeInTheDocument();
    expect(screen.getByText('Setup code expired')).toBeInTheDocument();
    const lost = screen.getByRole('link', { name: 'Lost one' }).closest('tr')!;
    expect(within(lost).getByText('Deactivated')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Register a device' }),
    ).toHaveAttribute('href', '/admin/devices/new');
  });

  it('filters by Admin, type and status', async () => {
    const user = userEvent.setup();
    fake.on('GET /devices', {
      status: 200,
      data: { items: [], nextCursor: null },
    });
    const { router } = renderApp('/admin/devices', superAdmin);
    await screen.findByText('No devices yet. Register the first one.');

    await user.selectOptions(
      await screen.findByRole('combobox', { name: 'Admin' }),
      'Peter Okello',
    );
    await user.selectOptions(screen.getByLabelText('Type'), 'PHONE');
    await user.click(screen.getByRole('button', { name: 'Deactivated' }));

    expect(
      await screen.findByText('No devices match these filters.'),
    ).toBeInTheDocument();
    const last = fake.calls.filter((c) => c.url === '/devices').at(-1)!;
    expect(last.params).toMatchObject({
      agentId: PETER,
      type: 'PHONE',
      status: 'DEACTIVATED',
    });
    expect(router.state.location.search).toContain(`agent=${PETER}`);
    // Registering from here starts with that Admin chosen.
    expect(
      screen.getByRole('link', { name: 'Register a device' }),
    ).toHaveAttribute('href', `/admin/devices/new?agent=${PETER}`);
  });

  it('is for the Super Admin only', async () => {
    const { router } = renderApp('/admin/devices/new', admin);
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin'));
    expect(fake.calls.some((c) => c.url.startsWith('/devices'))).toBe(false);
  });
});

describe('registering a device', () => {
  let fake: FakeApi;
  beforeEach(() => {
    fake = new FakeApi().install();
    fake.on('GET /users', {
      status: 200,
      data: { items: STAFF, nextCursor: null },
    });
  });

  it('says what is missing', async () => {
    const user = userEvent.setup();
    renderApp('/admin/devices/new', superAdmin);
    await screen.findByRole('option', { name: /Grace Achieng/ });

    await user.click(screen.getByRole('button', { name: 'Register device' }));

    expect(
      await screen.findByText('Choose who will use it'),
    ).toBeInTheDocument();
    expect(screen.getByText(/Enter the serial number/)).toBeInTheDocument();
    expect(writes(fake)).toHaveLength(0);
  });

  it('shows the setup code once it is registered', async () => {
    const user = userEvent.setup();
    fake.on('POST /devices', { status: 201, data: withCode() });
    renderApp(`/admin/devices/new?agent=${GRACE}`, superAdmin);

    expect(await screen.findByLabelText('Who will use it')).toHaveValue(GRACE);
    await user.type(screen.getByLabelText('Serial number'), ' V2S0042 ');
    await user.type(
      screen.getByLabelText('Name (optional)'),
      'Kawempe terminal',
    );
    await user.click(screen.getByRole('button', { name: 'Register device' }));

    expect(
      await screen.findByRole('heading', {
        name: 'Kawempe terminal is registered',
      }),
    ).toBeInTheDocument();
    expect(screen.getByTestId('one-time-code')).toHaveTextContent('K7MQ2XPA');
    expect(screen.getByText(/works once, only for them/)).toBeInTheDocument();
    expect(writes(fake)[0]!.body).toEqual({
      agentId: GRACE,
      type: 'POS_TERMINAL',
      serialNumber: 'V2S0042',
      label: 'Kawempe terminal',
    });
    expect(
      screen.getByRole('link', { name: "Open the device's page" }),
    ).toHaveAttribute('href', '/admin/devices/dev-1');
  });

  it("shows the API's reason when it is refused", async () => {
    const user = userEvent.setup();
    fake.on('POST /devices', {
      status: 409,
      data: {
        statusCode: 409,
        message: 'A device with this serial number is already registered',
      },
    });
    renderApp('/admin/devices/new', superAdmin);

    await user.selectOptions(
      await screen.findByLabelText('Who will use it'),
      PETER,
    );
    await user.selectOptions(screen.getByLabelText('Type'), 'PHONE');
    await user.type(screen.getByLabelText('Serial number'), 'V2S0042');
    await user.click(screen.getByRole('button', { name: 'Register device' }));

    expect(
      await screen.findByText(
        'A device with this serial number is already registered',
      ),
    ).toBeInTheDocument();
    expect(writes(fake)[0]!.body).toMatchObject({
      agentId: PETER,
      type: 'PHONE',
    });
  });
});

describe('one device', () => {
  let fake: FakeApi;
  beforeEach(() => {
    fake = new FakeApi().install();
    fake.on('GET /users', {
      status: 200,
      data: { items: STAFF, nextCursor: null },
    });
  });

  it('shows its details and deactivates it with a reason', async () => {
    const user = userEvent.setup();
    fake
      .on('GET /devices/dev-1', { status: 200, data: device() })
      .on('POST /devices/dev-1/deactivate', {
        status: 200,
        data: device({
          status: 'DEACTIVATED',
          deactivatedAt: '2026-12-25T09:00:00Z',
          deactivationReason: 'Lost in the field',
        }),
      });
    renderApp('/admin/devices/dev-1', superAdmin);

    expect(
      await screen.findByRole('heading', { name: 'Kawempe terminal' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Sunmi')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Grace Achieng' })).toHaveAttribute(
      'href',
      `/admin/users/${GRACE}`,
    );

    await user.click(screen.getByRole('button', { name: 'Deactivate' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(
      within(dialog).getByLabelText('Reason'),
      'Lost in the field',
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'Deactivate' }),
    );

    expect(
      await screen.findByText(/: Lost in the field\./),
    ).toBeInTheDocument();
    expect(writes(fake)[0]!.body).toEqual({ reason: 'Lost in the field' });
    expect(
      screen.getByRole('button', { name: /Bring back/ }),
    ).toBeInTheDocument();
  });

  it('gives a new setup code, handing it to another Admin', async () => {
    const user = userEvent.setup();
    fake
      .on('GET /devices/dev-1', { status: 200, data: device() })
      .on('POST /devices/dev-1/enrollment-code', {
        status: 200,
        data: withCode({
          agent: { id: PETER, fullName: 'Peter Okello', username: 'peter' },
        }),
      });
    renderApp('/admin/devices/dev-1', superAdmin);

    await user.click(
      await screen.findByRole('button', { name: /New setup code/ }),
    );
    const dialog = await screen.findByRole('dialog');
    const who = await within(dialog).findByLabelText('Who will use it');
    expect(who).toHaveValue(GRACE);
    await user.selectOptions(who, PETER);
    await user.click(
      within(dialog).getByRole('button', { name: 'Get a setup code' }),
    );

    expect(await screen.findByTestId('one-time-code')).toHaveTextContent(
      'K7MQ2XPA',
    );
    expect(writes(fake)[0]!.body).toEqual({ agentId: PETER });
    await user.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    expect(screen.getByText(/Waiting for Peter Okello/)).toBeInTheDocument();
  });

  it('keeps the same Admin when the choice is left alone', async () => {
    const user = userEvent.setup();
    fake
      .on('GET /devices/dev-1', { status: 200, data: device() })
      .on('POST /devices/dev-1/enrollment-code', {
        status: 200,
        data: withCode(),
      });
    renderApp('/admin/devices/dev-1', superAdmin);

    await user.click(
      await screen.findByRole('button', { name: /New setup code/ }),
    );
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByLabelText('Who will use it');
    await user.click(
      within(dialog).getByRole('button', { name: 'Get a setup code' }),
    );

    await screen.findByTestId('one-time-code');
    expect(writes(fake)[0]!.body).toEqual({});
  });

  it('asks who will use a device whose Admin is no longer active', async () => {
    const user = userEvent.setup();
    const gone = '0e6b1a3c-3333-4b6a-9c1d-000000000003';
    fake
      .on('GET /devices/dev-1', {
        status: 200,
        data: device({
          status: 'DEACTIVATED',
          agent: { id: gone, fullName: 'Former Admin', username: 'former' },
        }),
      })
      .on('POST /devices/dev-1/enrollment-code', {
        status: 200,
        data: withCode(),
      });
    renderApp('/admin/devices/dev-1', superAdmin);

    await user.click(await screen.findByRole('button', { name: /Bring back/ }));
    const dialog = await screen.findByRole('dialog');
    expect(
      await within(dialog).findByText(/Former Admin is no longer active/),
    ).toBeInTheDocument();
    const get = within(dialog).getByRole('button', {
      name: 'Get a setup code',
    });
    expect(get).toBeDisabled();

    await user.selectOptions(
      within(dialog).getByLabelText('Who will use it'),
      GRACE,
    );
    await user.click(get);

    await screen.findByTestId('one-time-code');
    expect(writes(fake)[0]!.body).toEqual({ agentId: GRACE });
  });
});
