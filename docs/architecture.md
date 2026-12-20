# Architecture

```
            ┌──────────────────┐        ┌────────────────────────────┐
            │  web-admin       │        │  mobile (Flutter)          │
            │  React + Vite    │        │  Saver screens             │
            │  Super Admin,    │        │  Agent screens (phones and │
            │  Admin           │        │  Android smart POS)        │
            └────────┬─────────┘        └──────────┬─────────────────┘
                     │ HTTPS / JSON (JWT)          │ HTTPS / JSON (JWT)
                     ▼                             ▼  offline queue → /sync
            ┌──────────────────────────────────────────────┐
            │  backend: NestJS REST API  (/api/v1)         │
            │  auth · savers · accounts · ledger · deposits│
            │  collections · withdrawals · cash handovers  │
            │  devices · assignments · sync · reports      │
            └───┬──────────────┬──────────────┬────────────┘
                │              │              │ BullMQ jobs
                ▼              ▼              ▼
           MySQL 8        Redis         FCM (push) · Africa's Talking (SMS)
        (source of truth)              Phase 2: MTN MoMo / Airtel Money APIs
```

## Repository layout

```
luaw/
├── backend/            NestJS API (built: auth, currencies, balances, health)
├── web-admin/          React admin portal (folders only)
├── mobile/             Flutter app (folders only)
├── docs/               this folder
└── docker-compose.yml  MySQL 8 + Redis for local development
```

Each app is organised **by feature**: deposits live in `deposits/` in the
backend, the web portal and the mobile app.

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
