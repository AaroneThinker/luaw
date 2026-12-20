# web

One React web app with two portals, chosen by the role of whoever logs in:

- **Admin portal** for Super Admins and Admins: savers, approvals, deposits,
  collections, withdrawals, cash reconciliation, devices, reports and so on.
- **Saver portal** for savers who want to check their savings from a browser:
  balances per currency, transaction history, statement downloads,
  notifications, and (later) deposit notices and withdrawal requests.

Not built yet; the folders below are the agreed layout.

**Stack:** React + TypeScript with Vite, Tailwind CSS, shadcn/ui, TanStack
Query + Axios, React Hook Form + Zod, React Router, Recharts for dashboards,
Leaflet for the collections map.

## Routing by role

```
/login                       everyone (username or email + password)
/admin/*                     SUPER_ADMIN, ADMIN    → features/admin/*
/admin/users, /admin/currencies, /admin/devices   SUPER_ADMIN only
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
├── lib/                  # API client (Axios + token refresh), money formatting, utils
└── features/
    ├── auth/             # login, forgot password (shared by both portals)
    ├── saver/            # the saver portal (/my)
    │   ├── dashboard/        # balances per currency
    │   ├── transactions/     # history per account
    │   ├── statements/       # monthly PDF statements
    │   ├── notifications/    # inbox
    │   ├── deposit-notice/   # later
    │   ├── withdraw-request/ # later
    │   └── profile/
    └── admin/            # the admin portal (/admin)
        ├── dashboard/
        ├── savers/           # register, list, profile, accounts
        ├── approvals/        # pending self-registrations
        ├── deposits/         # verify / approve / reject deposit notices
        ├── collections/      # field collections, map
        ├── withdrawals/
        ├── cash-reconciliation/  # cash in hand and daily summaries per Admin
        ├── assignments/      # savers, areas and routes per Admin
        ├── devices/          # phones and POS terminals (Super Admin)
        ├── currencies/       # currencies and receiving accounts (Super Admin)
        ├── reports/
        ├── users/            # Admin accounts and roles (Super Admin)
        └── audit-log/
```

## API the saver portal uses

All of these read only the signed-in saver's own data (see `docs/api.md`):

| Screen | Endpoint | Status |
| --- | --- | --- |
| Login | `POST /auth/login`, `POST /auth/refresh` | built |
| Dashboard | `GET /accounts/me` | built |
| Transactions | `GET /accounts/me/:accountId/transactions` | built |
| Notifications | `GET /notifications/me`, `POST /notifications/me/:id/read` | built |
| Statements | `GET /statements/me/...` | next |
| Deposit notice / withdrawal | `POST /deposits`, `POST /withdrawals` | next |

The API runs at `http://localhost:3000/api/v1` (see `../backend`).
