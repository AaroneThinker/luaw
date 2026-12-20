# Data model

The schema is `backend/prisma/schema.prisma`; migrations are in
`backend/prisma/migrations/`. MySQL 8, InnoDB, utf8mb4. Ids are UUIDs so the
mobile app can create records offline.

| Area | Tables |
| --- | --- |
| People & access | `users` (role: SUPER_ADMIN, ADMIN, SAVER), `saver_profiles`, `refresh_tokens` |
| Money | `currencies`, `receiving_accounts`, `accounts` (one per user per currency), `ledger_entries` |
| Field work | `collections`, `collection_limits`, `cash_handovers`, `agent_daily_summaries`, `agent_assignments` |
| Requests | `deposit_requests`, `withdrawal_requests` |
| Devices & messages | `devices`, `sync_logs`, `device_tokens`, `notifications` |
| Control | `audit_logs`, `settings` |

## The ledger

`ledger_entries` holds every change to a saver's money:

| Column | Meaning |
| --- | --- |
| `type` | COLLECTION, DEPOSIT, WITHDRAWAL or REVERSAL |
| `direction` | CREDIT adds, DEBIT subtracts |
| `amount` | DECIMAL(18,2), always positive |
| `status` | PENDING (e.g. above the agent's limit), APPROVED, REJECTED |
| `receiptNumber` | unique, printed on receipts, e.g. `RC-20261220-7F3K9Q` |
| `reversesId` | set on a REVERSAL entry; points at the entry it cancels |

```
balance(account) = SUM(amount WHERE direction = CREDIT AND status = APPROVED)
                 - SUM(amount WHERE direction = DEBIT  AND status = APPROVED)
```

`collections`, `deposit_requests` and `withdrawal_requests` keep the business
details (GPS, device, references, photos, who approved) and link to the
ledger entry they created.

## Not decided yet

- Whether to add a cached balance column later for speed. If so it must be
  updated in the same transaction as the ledger entry and checked against the
  ledger nightly.
- Collection limits per agent vs. defaults per currency (`collection_limits`
  supports both).
