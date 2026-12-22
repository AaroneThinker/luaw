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
| Devices & messages | `devices`, `sync_logs`, `device_tokens` (app tokens for push), `notifications` (the inbox), `notification_deliveries` (push and SMS outbox), `announcements`, `statement_sends` |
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

Staff log in on their linked devices with a PIN: `pinHash` (bcrypt),
`pinSetAt`, and `pinFailedAttempts` (wrong PINs in a row; at 5 only the
password works). A device can also hold `biometricPublicKey` for
fingerprint / Face ID login, with `challengeHash` and `challengeExpiresAt`
for the one live login challenge. `lastSeenAt` (when the device last
made a request, written at most once a minute) also locks its sessions
after `DEVICE_IDLE_MINUTES` without use.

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
| `reviewNote` | why the Super Admin rejected a reversal request |
| `reviewedById`, `reviewedAt` | who approved or rejected a PENDING entry, and when |

An entry can have several REVERSAL rows over time (`reversesId` isn't
unique) because a rejected request can be asked again, but only one may be
PENDING or APPROVED; the app checks this with the original row locked.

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

## Files

Saver photos and national ID images are files, not database rows:
`saver_profiles.photoKey` and `nationalIdPhotoKey` hold where each is kept
in file storage (`savers/<user id>/photo-<uuid>.jpg`). For now that is a
folder on the server (`UPLOADS_DIR`); an S3-compatible store can replace it
behind the same `FileStorage` interface.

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
posts the WITHDRAWAL debit (`ledgerEntryId`) and keeps who paid and the
balance printed on the receipt (`balanceAfter`). Payouts are always cash at
the office, recorded from the web app (never from a staff device), so no
device or GPS position is kept. `payoutOtpId` is the code the saver
gave from their phone; when the Super Admin paid without one,
`payoutCodeSkipReason` says why. Payouts are office cash and never touch an
Admin's cash in hand. `currencyCode` is copied from the
account. `requestedById` is the staff member who asked on the saver's
behalf (null when the saver asked in the app); they can't approve or pay
out that request.

## Cash in hand

An Admin's cash in hand per currency = their collections, except those
whose ledger entry was rejected, minus their `cash_handovers`, except
flagged ones (cash to the office, or banked into one of the
`bank_accounts` with a deposit-slip reference), minus their collections
reversed (counted when the reversal took effect). Withdrawals are paid from
office cash and don't come into it.
It is computed, not stored.
`collections.currencyCode` is copied from the account so this needs no
join.

`agent_daily_summaries` keeps one row per Admin, business day and
currency, written when the Admin declares the cash they counted:
`expectedAmount` (cash in hand at the end of that day, as computed when
they declared), `declaredAmount` and `difference`. Its status runs
SUBMITTED, then RECONCILED (final) or FLAGGED (the Admin can declare
again).

## One-time codes

`otp_codes` holds SMS codes for PHONE_VERIFICATION, PASSWORD_RESET and
WITHDRAWAL_PAYOUT: `codeHash` (an HMAC of the code keyed with a server
secret, never the code), `destination` (the phone it went to), `subjectId`
(what the code is for, such as the withdrawal request; it works for
nothing else), `attempts`, `expiresAt` and
`consumedAt` (set when used). A new code for the same user and purpose sets
`expiresAt` of the older ones to now.

## Notifications

`notify()` writes an inbox row in `notifications` and, in the same
transaction, its deliveries in `notification_deliveries`: one PUSH, plus
one SMS for money movements (collections recorded, approved or rejected,
and withdrawal payouts). This outbox means a push or SMS is sent only for
a change that was committed, and isn't lost if the server stops.

A scheduled job sends PENDING rows every few seconds. It claims rows by
setting `claimToken` (and pushing `nextAttemptAt` two minutes ahead as a
lease), so several API servers never send the same row twice. Each row ends
as:

- SENT, with the provider's message id.
- PENDING again with a later `nextAttemptAt` after a failure that may pass
  (30 s, 1 min, 2 min ... up to an hour).
- FAILED after 6 tries or a permanent error (an invalid number).
- SKIPPED when there is nothing to send to (no app signed in) or the
  channel isn't set up.

An SMS keeps the phone number it was queued for (`destination`). A push
goes to every app token the user has at the moment it is sent; tokens FCM
says are dead are deleted.

`statement_sends` has one row per account and month whose statement was
sent on the 1st, with the closing balance sent. It is written in the same
transaction as the notice, and `(accountId, month)` is unique, so two
servers can't both send it.

## Not decided yet


- Whether to add a cached balance column later for speed. If so it must be
  updated in the same transaction as the ledger entry and checked against the
  ledger nightly.
