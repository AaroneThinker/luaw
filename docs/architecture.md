# Architecture

```
            ┌──────────────────┐        ┌────────────────────────────┐
            │  web (React)     │        │  mobile (Flutter)          │
            │  /admin: Super   │        │  Saver screens             │
            │  Admin, Admin    │        │  Agent screens (phones and │
            │  /my: Savers     │        │  Android smart POS)        │
            └────────┬─────────┘        └──────────┬─────────────────┘
                     │ HTTPS / JSON (JWT)          │ HTTPS / JSON (JWT)
                     ▼                             ▼  offline queue → /sync
            ┌──────────────────────────────────────────────┐
            │  backend: NestJS REST API  (/api/v1)         │
            │  auth · savers · accounts · ledger           │
            │  collections · withdrawals · cash handovers  │
            │  devices · sync · reports · notifications    │
            └───┬───────────────────────────┬──────────────┘
                │                           │ push/SMS outbox, sent
                ▼                           ▼ every few seconds
           MySQL 8                    FCM (push) · Africa's Talking (SMS)
        (source of truth,            Phase 2: card payments on POS terminals
         incl. push/SMS outbox)
```

## Repository layout

```
luaw/
├── backend/            NestJS API (built: auth, currencies, balances, health)
├── web/                React web app: admin portal + saver portal (folders only)
├── mobile/             Flutter app (folders only)
├── docs/               this folder
└── docker-compose.yml  MySQL 8 + Redis for local development
```

Each app is organised **by feature**: withdrawals live in `withdrawals/` in the
backend, the web app and the mobile app.

## Who uses what

| Role | Web app | Mobile app |
| --- | --- | --- |
| Super Admin | Admin portal (`/admin`), everything | optional |
| Admin / Field Agent | Admin portal (`/admin`) | Agent screens, on phones and smart POS terminals |
| Saver | Saver portal (`/my`): balances, history, statements, notifications | Saver screens |

Savers and staff share one web app. The role from `GET /auth/me` decides
which portal opens, and the API enforces it on every request.

## Rules every part follows

1. **The ledger is the only source of balances.** A balance is the sum of
   approved ledger entries. Nothing stores or overwrites a balance.
   Mistakes are fixed with a reversal entry approved by the Super Admin;
   ledger rows are never deleted.
2. **Money is DECIMAL(18,2)** in MySQL and a **string** in JSON
   (`"350000"`, `"12.50"`). No floats anywhere.
3. **Every balance change runs in one database transaction** together with
   its audit log row.
4. **Offline records carry an idempotency key** (a UUID made on the device),
   so syncing the same collection twice saves it once.
5. **The API enforces access**, not the app screens. A saver's requests are
   always scoped to the signed-in user.
6. **Terminal hardware sits behind one interface** in
   `mobile/lib/services/pos/`, so the POS brand can change without touching
   features.
7. **Every number shown to a person separates thousands with commas**, in
   the web app, the mobile app, printed receipts, SMS, notifications and PDF
   statements. Each part has one formatter and nothing formats numbers by
   hand: `Money.format()` in the backend, `web/src/lib/format.ts`, and
   `mobile/lib/core/utils/format.dart`. Amount boxes add commas as the person
   types and strip them before sending.

   **What gets commas:** amounts, balances, totals, counts, limits and any other
   quantity: `UGX 350,000`, `USD 1,234.50`, `2,418 savers`.
   **What never does:** identifiers, shown exactly as stored: account and
   customer numbers (`UGX-482910375`), receipt numbers, phone numbers, national
   IDs, PINs and OTP codes, years and dates, GPS coordinates.
