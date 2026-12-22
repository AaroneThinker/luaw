# backend

The LUAW REST API: NestJS 12 (ESM, TypeScript), Prisma 7 with MySQL 8.

## Commands

| Command | What it does |
| --- | --- |
| `npm run start:dev` | API with reload on http://localhost:3000/api/v1 |
| `npm test` | unit tests (Vitest) |
| `npm run test:e2e` | end-to-end tests; needs MySQL running, migrated and seeded |
| `npm run lint` | oxlint |
| `npm run build` | compile to `dist/` |
| `npm run db:migrate` | create a migration from `prisma/schema.prisma` and apply it |
| `npm run db:deploy` | apply migrations in production |
| `npm run db:seed` | currencies (UGX, USD, KES, EUR) + the first Super Admin |
| `npm run db:studio` | browse the database |
| `npm run user:reset-password -- <username>` | temporary password for a user, e.g. a Super Admin who forgot theirs |

Setup steps are in the [root README](../README.md).

## Layout

```
prisma/
├── schema.prisma       # all tables; money is DECIMAL(18,2)
├── migrations/
└── seed.ts
src/
├── main.ts             # bootstrap, CORS, Swagger
├── app.module.ts       # imports every feature module; global guards
├── app.setup.ts        # /api/v1 prefix and validation (shared with e2e tests)
├── config/             # environment variable validation
├── prisma/             # the single PrismaService
├── common/
│   ├── decorators/     # @Public(), @Roles(), @CurrentUser()
│   ├── guards/         # JwtAuthGuard (global), RolesGuard (global)
│   ├── money/          # Decimal helpers; amounts leave the API as strings
│   ├── security/       # temporary passwords, device idle lock
│   ├── storage/        # FileStorage for uploads (local disk; S3 later)
│   └── types/
└── modules/            # one folder per feature
    ├── auth/           # login (username or email), refresh rotation, lockout   ✔
    ├── currencies/     # list, create, update (Super Admin)                     ✔
    ├── accounts/       # own balances and transaction history (/accounts/me)     ✔
    ├── transactions/   # LedgerService: balances are always computed            ✔
    ├── audit-logs/     # AuditLogsService.record(); the trail for the Super Admin ✔
    ├── notifications/  # inbox, push (FCM), SMS (Africa's Talking), announcements ✔
    ├── otp/            # SMS codes: forgot password, phone confirmation         ✔
    ├── pin-login/      # PIN and fingerprint login on staff devices             ✔
    ├── health/                                                                  ✔
    ├── savers/         # registration (field, web, self), approval, search, cards, photos ✔
    ├── collections/    # record cash, receipts, limits and approval              ✔
    ├── devices/        # register, link with a setup code, deactivate lost ones   ✔
    ├── sync/           # offline queue upload, saver download for offline use    ✔
    ├── cash-handovers/ # cash in hand, handovers, end-of-day count, bank accounts ✔
    ├── withdrawals/    # saver requests, approval, payout (cash or bank)       ✔
    ├── reversals/      # corrections: Admin asks, Super Admin approves          ✔
    ├── users/          # staff accounts: add, edit, suspend, deactivate; passwords ✔
    └── reports/        # totals, approvals, activity, per Admin, map, statements ✔
```

## Rules for new code

- Every route needs a signed-in user unless marked `@Public()`. Limit by role
  with `@Roles('SUPER_ADMIN', 'ADMIN')`.
- A saver only ever sees their own data: take the user id from
  `@CurrentUser()`, never from the request body or URL.
- Never store or update a balance. Post a ledger entry; read balances from
  `LedgerService`.
- Any change to money runs inside `prisma.$transaction(...)` together with
  its `AuditLogsService.record(..., tx)` call.
- Money is `Prisma.Decimal` in code, `DECIMAL(18,2)` in MySQL and a string in
  JSON. Never `number`. Every amount in a response also gets a
  `...Formatted` field from `Money.format()` (`"350,000"`), and any text
  people read (SMS, notifications, receipts) uses `Money.format()` too.
- Endpoints the mobile app may retry (collections, sync) take an
  idempotency key and must be safe to call twice.
