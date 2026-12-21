# Data model

The schema is `backend/prisma/schema.prisma`; migrations are in
`backend/prisma/migrations/`. MySQL 8, InnoDB, utf8mb4. Ids are UUIDs so the
mobile app can create records offline.

| Area | Tables |
| --- | --- |
| People & access | `users` (role: SUPER_ADMIN, ADMIN, SAVER), `saver_profiles`, `refresh_tokens`, `otp_codes` |
| Money | `currencies`, `bank_accounts` (where Admins bank collected cash), `accounts` (one per user per currency), `ledger_entries` |
| Field work | `collections`, `collection_limits`, `cash_handovers`, `agent_daily_summaries` |
| Requests | `withdrawal_requests` |
| Devices & messages | `devices`, `sync_logs`, `device_tokens`, `notifications` |
| Control | `audit_logs`, `settings` |

## Users

Everyone is a row in `users` with a `role` (SUPER_ADMIN, ADMIN, SAVER) and
a `status`:

- PENDING: a sign-up waiting for approval.
- ACTIVE.
- SUSPENDED: can be reactivated.
- DEACTIVATED: final, in place of deleting, so records keep their author.

`statusReason` says why an account was suspended or deactivated.
`mustChangePassword` marks a temporary password given by the Super Admin;
`passwordChangedAt` is when the user last chose their own.

## The ledger

`ledger_entries` holds every change to a saver's money:

| Column | Meaning |
| --- | --- |
| `type` | COLLECTION, WITHDRAWAL or REVERSAL |
| `direction` | CREDIT adds, DEBIT subtracts |
| `amount` | DECIMAL(18,2), always positive |
| `status` | PENDING (e.g. above the agent's limit), APPROVED, REJECTED |
| `receiptNumber` | unique, printed on receipts, e.g. `RC-20261220-7F3K9Q` |
| `reversesId` | set on a REVERSAL entry; points at the entry it cancels |
| `createdById` | who posted it; for a REVERSAL, who asked for it |
| `reason` | why a reversal or rejection was made |
| `reviewedById`, `reviewedAt` | who approved or rejected a PENDING entry, and when |

```
balance(account) = SUM(amount WHERE direction = CREDIT AND status = APPROVED)
                 - SUM(amount WHERE direction = DEBIT  AND status = APPROVED)
```

`collections` and `withdrawal_requests` keep the business details (GPS,
device, references, who approved) and link to the ledger entry they created.

Savings only come in as cash collected by an Admin (`collections`). Savers
never pay in remotely, so there are no deposit requests. Card payments on POS
terminals are Phase 2.

## Field work offline

Records an Admin can create without a network carry an `idempotencyKey`
made on the device: `collections`, `cash_handovers`, and field registrations
in `saver_profiles` (with `deviceId` and `registeredAt`, the time on the
device). Syncing the same record twice saves it once.

## Collections and limits

A collection saves the cash taken (`collections`) and its ledger entry
together. `balanceAfter` is the balance printed on the receipt, kept so a
reprint matches the original; it is never used to work out a balance.

`collection_limits` holds a per-collection and a per-day maximum per
currency: one row with `agentId` NULL is the default for every Admin, and a
row with an `agentId` overrides it for that Admin. A collection above either
limit is saved with a PENDING ledger entry, which doesn't count until the
Super Admin approves it.

## Withdrawals

`withdrawal_requests` runs PENDING → APPROVED → PAID, or REJECTED, or
CANCELLED by the saver. Requests that are PENDING or APPROVED are held back
from what the saver can still ask for, but stay in the balance. Paying out
posts the WITHDRAWAL debit (`ledgerEntryId`) and keeps who paid, how
(`payoutMethod`, `payoutReference`), the device and GPS, and the balance
printed on the receipt (`balanceAfter`). `fromCashInHand` is true when an
Admin paid cash from what they hold. `currencyCode` is copied from the
account.

## Cash in hand

An Admin's cash in hand per currency = their collections, except those
whose ledger entry was rejected, minus their `cash_handovers`, except
flagged ones (cash to the office, or banked into one of the
`bank_accounts` with a deposit-slip reference), minus withdrawals they paid
out in cash (`fromCashInHand`). It is computed, not stored.
`collections.currencyCode` is copied from the account so this needs no
join.

`agent_daily_summaries` keeps one row per Admin, business day and
currency, written when the Admin declares the cash they counted:
`expectedAmount` (cash in hand at the end of that day, as computed when
they declared), `declaredAmount` and `difference`. Its status runs
SUBMITTED, then RECONCILED (final) or FLAGGED (the Admin can declare
again).

## Not decided yet


- Whether to add a cached balance column later for speed. If so it must be
  updated in the same transaction as the ledger entry and checked against the
  ledger nightly.
