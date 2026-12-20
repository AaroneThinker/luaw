# web-admin

The web admin portal for Super Admins and Admins. Not built yet; the folders
below are the agreed layout.

**Stack:** React + TypeScript with Vite, Tailwind CSS, shadcn/ui, TanStack
Query + Axios, React Hook Form + Zod, React Router (role-based routes),
Recharts for dashboards, Leaflet for the collections map.

## Layout

One folder per feature. Everything for a feature (pages, components, API
hooks, Zod schemas) lives in its folder, so a change touches one place.

```
src/
├── app/                  # router, providers, layout, protected routes
├── components/ui/        # shared shadcn/ui components
├── lib/                  # API client (Axios + token refresh), money formatting, utils
└── features/
    ├── auth/             # login, forgot password
    ├── dashboard/
    ├── savers/           # register, list, profile, accounts
    ├── approvals/        # pending self-registrations
    ├── deposits/         # verify / approve / reject deposit notices
    ├── collections/      # field collections, map
    ├── withdrawals/
    ├── cash-reconciliation/  # cash in hand and daily summaries per Admin
    ├── assignments/      # savers, areas and routes per Admin
    ├── devices/          # phones and POS terminals, remote deactivation
    ├── currencies/       # currencies and receiving accounts
    ├── reports/
    ├── users/            # Admin accounts and roles (Super Admin)
    └── audit-log/
```

The API runs at `http://localhost:3000/api/v1` (see `../backend`).
