# web

One React web app with two portals, chosen by the role of whoever logs in:

- **Admin portal** for Super Admins and Admins: savers, approvals,
  collections, withdrawals, cash reconciliation, devices, reports and so on.
- **Saver portal** for savers who want to check their savings from a browser:
  balances per currency, transaction history, statement downloads,
  messages and withdrawal requests. Savers never pay in
  through the portal: all savings are cash collected by Admins.

**Stack:** React 19 + TypeScript with Vite, Tailwind CSS v4, shadcn/ui,
TanStack Query + Axios, React Hook Form + Zod, React Router, sonner for
toasts; Vitest + Testing Library for tests, oxlint and Prettier. Recharts
for charts and Leaflet (react-leaflet, OpenStreetMap tiles) for the
collection map; both load only when their report is opened.

## Running it

Start the API first (see `../backend`, it listens on port 3000), then:

```
npm install
npm run dev        # http://localhost:5173, /api is proxied to localhost:3000
npm test           # Vitest, once (npm run test:watch to keep watching)
npm run lint       # oxlint
npm run build      # type-check and build into dist/
npm run format     # Prettier
```

The app calls the API at `/api/v1` on its own origin. In development Vite
proxies that to the backend; in production serve the built `dist/` and the API
behind the same host, or put a proxy in front.

## What's built

- **Sign-in** (`/login`) with username or email and password; a temporary
  password sends you to **change password** first.
- **Sessions:** the access token is kept in memory only, the refresh token in
  `sessionStorage` (so closing the tab signs you out). A 401 renews the token
  once and retries; calls that fail together share one renewal. If renewal is
  refused you're sent back to sign-in.
- **Admin layout:** a sidebar menu by role (Super Admin items hidden from
  Admins), a drawer on small screens, and a user menu with change password and
  sign out.
- **Admin dashboard:** items waiting for approval with links; Super Admins see
  savings totals per currency, Admins see their own cash in hand.
- **Savers** (`/admin/savers`): search by name, phone, username, email or
  exact customer/account number, and filter by status. **Register a saver**
  (`/admin/savers/new`): local phone numbers like `0772 123 456` are sent as
  `+256772123456`. **One saver** (`/admin/savers/:id`): accounts with balance
  and available, open another currency account, ask to withdraw for a saver
  without the app, confirm their phone with a code, and add or replace their
  photo and national ID image (fetched with the token, not public links).
- **Approvals** (`/admin/approvals`): savers who signed up in the app, each
  opening on the saver's page with a review panel to approve the sign-up or
  reject it with a reason (kept in the audit log; the saver isn't sent it).
- **Collections** (`/admin/collections`): filter by status and day (the
  Super Admin also by Admin; Admins only see their own). Each opens a
  printable receipt; the Super Admin approves or rejects collections held
  above the limits there. **Limits** (`/admin/collections/limits`): the
  Super Admin sets per-collection and per-day limits per currency, as the
  default or for one Admin; Admins see the ones that apply to them.
- **Withdrawals** (`/admin/withdrawals`): filter by status (waiting for
  approval first), open one to approve it or reject it with a reason, and pay
  it out at the counter: send the saver a code, hand over the cash, record the
  payout with the code they read out. Only the Super Admin can pay without the
  code, giving a reason. Whoever asked for the saver only sees Reject.
- **Reversals** (`/admin/reversals`): waiting ones first. "Reverse a
  receipt" takes an `RC-` or `WD-` number and what went wrong; collection
  receipts and paid-out withdrawals also have a Reverse button with the number
  filled in. An Admin's request waits for the Super Admin, who approves or
  rejects it on the reversal's page; the Super Admin's own applies at once.
- **Cash & day end** (`/admin/cash`), three tabs. **Cash in hand:** per
  currency, what was collected, reversed, handed over, not yet confirmed and
  still held (the Super Admin sees every Admin). Admins record a handover from
  here, cash at the office or a bank deposit with the slip number, up to what
  they hold. **Handovers:** the Super Admin confirms them or flags them with a
  reason. **Day end:** pick a day (Kampala time); Admins count their cash and
  declare it per currency, 0 included, and can declare again until it's
  reconciled. The Super Admin sees expected against declared for each Admin,
  shortages in red, and reconciles or flags each count. Bank accounts for
  deposits are managed on the Currencies screen (not built yet).
- **Reports** (`/admin/reports`), filtered by days (the last 30 by default,
  in Kampala business days), currency and, for the Super Admin, Admin; the
  filters are in the link. **Collections & payouts:** totals and a chart per
  currency, and each day with activity. **By Admin** (Super Admin): what
  each Admin collected and paid out, savers served and cash in hand now.
  **Reconciliation:** shortages and overages per Admin, the days that didn't
  balance (each opening that day's review) and flagged handovers. **Collection
  map:** where collections were recorded, up to 92 days and 1,000 points.
  **Savings** (Super Admin): totals per currency, now or at the end of a past
  day. Admins only ever see their own figures.
- **Statements** (`/admin/savers/:id/accounts/:accountId/statement`, from
  "Statement" on each account): one month's opening balance, entries and
  closing balance, to print or download as the PDF the saver gets.
- **Staff** (`/admin/users`, Super Admin): search, filter by role and status,
  see who is locked out. "Add an Admin" (`/admin/users/new`) shows the
  temporary password once, with a copy button. Each Admin's page has their
  details, sign-in state, cash in hand and devices, and lets the Super Admin
  edit details (only changes are sent), reset the password (shown once),
  unlock, suspend or deactivate with a reason, and reactivate. Deactivating
  warns when they still hold cash; the API refuses it until the handover is
  recorded. Super Admin accounts are shown but can't be changed here.
- **Devices** (`/admin/devices`, Super Admin): filter by Admin, type and
  status; each shows whether it is linked, waiting for its setup code, or the
  code expired. "Register a device" (`/admin/devices/new`, or from an Admin's
  page) shows the one-time setup code the Admin enters on the device within
  24 hours. A device's page deactivates it with a reason (signed out at once)
  or gives a new setup code: after a reinstall, to hand it to another Admin,
  or to bring a deactivated one back.
- **Currencies and bank accounts** (`/admin/currencies`, Super Admin): add a
  currency or change its name, symbol or decimals (a warning when lowering
  decimals), and stop or start using it for new accounts. Add the bank
  accounts Admins bank collected cash into, edit them, and hide one from
  Admins (it stays on past handovers). Changes reload every list that uses
  them, such as the register-a-saver form and the handover form.
- **Audit log** (`/admin/audit-log`, Super Admin): every change and sign-in,
  newest first, 50 at a time. Filter by area, who did it and days (Kampala
  time); click a name to see only what they did, or a record to see its whole
  history. "Details" shows each field before and after, with the IP address,
  device and place. Staff, device and saver pages link to their history.

The saver portal (`/my`), made for phones first, with Home, Withdraw and
Messages tabs and a menu to change the password or sign out:

- **Home** (`/my`): each account's balance, what can be withdrawn when some
  is held for requests not yet paid, and requests still open.
- **An account** (`/my/accounts/:accountId`): every entry, newest first, in
  and out, with receipt numbers; a collection waiting for approval is marked
  and isn't in the balance yet. "Monthly statement" opens the same statement
  page staff use, on the saver's own endpoint, with the PDF download.
- **Withdraw** (`/my/withdrawals`): each request with what happens next
  (approved: collect the cash at the office with the code sent to the phone;
  rejected: the reason). An open request can be called off. "Ask to
  withdraw" (`/my/withdrawals/new`) takes at most what is available, with
  commas as you type.
- **Messages** (`/my/messages`): receipts, approvals, statements and news,
  unread first in bold, each linking to what it is about; mark one or all as
  read. The unread count shows on the tab, checked every minute.

## Routing by role

```
/login                       everyone (username or email + password)
/admin/*                     SUPER_ADMIN, ADMIN    → features/admin/*
/admin/users, /admin/devices, /admin/currencies, /admin/audit-log   SUPER_ADMIN only
/my/*                        SAVER                 → features/saver/*
```

After login the app reads the role from `GET /auth/me` and sends the user to
`/admin` or `/my`. A route guard sends anyone with the wrong role back to
their own home page. This only shapes the screens: the API checks the role
and ownership on every request, so a saver can never read another saver's
data even by calling the API directly.

## Layout

One folder per feature. Everything for a feature (pages, components, API
hooks, Zod schemas) lives in its folder, so a change touches one place.

```
src/
├── app/                  # router, role guards, providers, the two layouts
├── components/ui/        # shared shadcn/ui components
├── lib/                  # API client (Axios + token refresh), format.ts, dates.ts
├── test/                 # test helpers: a fake API and renderApp()
└── features/
    ├── auth/             # login, change password (shared by both portals)
    ├── saver/            # the saver portal (/my)
    │   ├── dashboard/        # balances per currency
    │   ├── transactions/     # history per account
    │   ├── notifications/    # messages
    │   └── withdraw-request/ # ask, list, call off
    └── admin/            # the admin portal (/admin)
        ├── dashboard/
        ├── savers/           # register, list, profile, accounts
        ├── approvals/        # pending self-registrations
        ├── collections/      # field collections, map
        ├── withdrawals/      # requests, approval, payout at the office
        ├── reversals/        # reversal requests and approval
        ├── cash-reconciliation/  # cash in hand and day end per Admin
        ├── devices/          # phones and POS terminals (Super Admin)
        ├── currencies/       # currencies and bank accounts (Super Admin)
        ├── reports/
        ├── users/            # Admin accounts and roles (Super Admin)
        └── audit-log/
```

## Numbers

Every number on screen separates thousands with commas. Use
[`src/lib/format.ts`](src/lib/format.ts), never `toLocaleString()` or your own
code:

| Need                            | Use                                                                                              |
| ------------------------------- | ------------------------------------------------------------------------------------------------ |
| Show an amount                  | `formatAmount(balance, currency)` → `UGX 350,000` (or the API's `balanceFormatted`)              |
| Show a count or other number    | `formatNumber(2418)` → `2,418`                                                                   |
| Amount box (commas as you type) | `formatAmountInput(text, decimals)` on change, `parseAmountInput(text, decimals)` before sending |

**What gets commas:** amounts, balances, totals, counts, limits and any other
quantity: `UGX 350,000`, `USD 1,234.50`, `2,418 savers`.
**What never does:** identifiers, shown exactly as stored: account and
customer numbers (`UGX-482910375`), receipt numbers, phone numbers, national
IDs, PINs and OTP codes, years and dates, GPS coordinates.

The tests are in `src/lib/format.test.ts`.

## API the saver portal uses

All of these read only the signed-in saver's own data (see `docs/api.md`).

| Screen              | Endpoint                                                                         |
| ------------------- | -------------------------------------------------------------------------------- |
| Login               | `POST /auth/login`, `POST /auth/refresh`                                         |
| Dashboard           | `GET /accounts/me`                                                               |
| Transactions        | `GET /accounts/me/:accountId/transactions`                                       |
| Notifications       | `GET /notifications/me`, `POST /notifications/me/:id/read`                       |
| Statements          | `GET /reports/me/accounts/:accountId/statement` (`/pdf` to download)             |
| Withdrawal requests | `POST /withdrawals/me`, `GET /withdrawals/me`, `POST /withdrawals/me/:id/cancel` |

The API runs at `http://localhost:3000/api/v1` (see `../backend`).
