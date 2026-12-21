# API

Base URL: `/api/v1`. Interactive docs (Swagger) at `/api/docs` when not in
production.

## Conventions

- JSON in and out. Unknown fields in a request body are rejected (400).
- Money amounts are strings, with the currency's decimals (`"350000"` for UGX),
  for calculating. Each comes with a `...Formatted` copy for display, with
  thousands separated by commas (`"balance": "350000"`,
  `"balanceFormatted": "350,000"`). Show the formatted one; never parse it.
- Auth: `Authorization: Bearer <accessToken>`. Every route needs it unless
  marked public below.
- Access tokens last 15 minutes. Swap the refresh token at `/auth/refresh`;
  each refresh token works once, and reusing one signs the user out everywhere.
- Errors: `{ "statusCode": 401, "message": "...", "error": "Unauthorized" }`.
  401 = not signed in, 403 = signed in but the role can't do this.

## Built so far

| Method | Path | Who | What |
| --- | --- | --- | --- |
| GET | `/health` | public | API and database status |
| POST | `/auth/login` | public | `{ identifier, password, deviceId? }`; identifier is username or email. Locks after 5 failed attempts for 15 min |
| POST | `/auth/refresh` | public | `{ refreshToken }` → new token pair |
| POST | `/auth/logout` | public | `{ refreshToken }` ends that login |
| GET | `/auth/me` | any role | the signed-in user |
| GET | `/accounts/me` | any role | own accounts and balances per currency |
| GET | `/accounts/me/:accountId/transactions` | any role | own history for one account, newest first; `?limit=20&cursor=` (404 if the account isn't yours) |
| GET | `/notifications/me` | any role | own inbox, newest first, with an `unread` count; `?limit=&cursor=` |
| POST | `/notifications/me/:id/read` | any role | mark one read |
| POST | `/notifications/me/read-all` | any role | mark all read |
| GET | `/currencies` | any role | active currencies |
| POST | `/currencies` | Super Admin | add a currency |
| PATCH | `/currencies/:code` | Super Admin | edit or deactivate a currency |
| POST | `/savers/register` | public | saver signs up from the mobile app; stays `PENDING` until approved. 5 a minute per IP |
| POST | `/savers` | Super Admin, Admin | register a saver (web or field); active at once, one account per currency. See below |
| GET | `/savers` | Super Admin, Admin | list, newest first; `?q=` name, phone, username, email, or exact customer/account number; `?status=PENDING`; paged |
| GET | `/savers/lookup?code=` | Super Admin, Admin | find a saver from a card: QR code, NFC UID, customer or account number |
| GET | `/savers/:id` | Super Admin, Admin | details, next of kin, accounts with balances |
| POST | `/savers/:id/approve` | Super Admin, Admin | approve a pending sign-up; the saver gets an inbox notification |
| POST | `/savers/:id/reject` | Super Admin, Admin | `{ reason }`; deactivates the sign-up (never deleted) |
| POST | `/savers/:id/accounts` | Super Admin, Admin | `{ currencyCode }` opens another currency account (409 if it exists) |
| PUT | `/savers/:id/nfc-card` | Super Admin, Admin | `{ nfcCardUid }` links a new NFC card, replacing the old one |
| POST | `/collections` | Super Admin, Admin | record cash collected; returns the receipt. See below |
| GET | `/collections` | Super Admin, Admin | newest first; `?from=&to=&saverId=&currency=&status=`, Super Admin also `&agentId=`; Admins only ever get their own; paged |
| GET | `/collections/:id` | Super Admin, Admin | one receipt, to reprint it (404 for another Admin's) |
| POST | `/collections/:id/approve` | Super Admin | approve a collection held above the limits; the saver is told the new balance |
| POST | `/collections/:id/reject` | Super Admin | `{ reason }`; it never counts, and the saver is told why |
| GET | `/collections/limits` | Super Admin, Admin | limits per currency (Admins see the ones that apply to them) |
| PUT | `/collections/limits` | Super Admin | `{ currencyCode, agentId?, perTxnMax, perDayMax }`; no `agentId` sets the default for every Admin |

## Registering savers

`POST /savers` body: `fullName`, `phone` (international format, `+256...`),
`currencies` (e.g. `["UGX"]`), and optionally `username` (made from the
customer number if left out), `email`, `nationalId`, `nextOfKinName`,
`nextOfKinPhone`, `nextOfKinRelationship`, `preferredCurrency`, `area`,
`nfcCardUid`. Field registrations also send `idempotencyKey` (UUID made on the
device), `deviceId` (must be the Admin's own active device, else 403),
`latitude`, `longitude` and `registeredAt` (time on the device).

- Sending the same `idempotencyKey` again returns the saver already saved, so
  the offline queue can retry safely. Another Admin's key is a 409.
- A phone, username, email, national ID or card already in use is a 409 with a
  message saying which.
- Each saver gets a customer number (`C` + 9 digits), a QR code value for the
  savings card, and one account per currency numbered `UGX-<digits>`.
- Savers registered by an Admin have no password yet. They will set one with
  an SMS code (forgot-password flow, not built yet) before their first login.

## Recording collections

`POST /collections` body: `idempotencyKey` (UUID made on the device),
`accountId` (the saver's account in the currency collected), `amount` (a
plain string: `"50000"`, `"12.50"`, no commas), `collectedAt` (time on the
device), and `deviceId`, `latitude`, `longitude` from the field.

In one transaction it posts a COLLECTION credit to the ledger, saves the
collection with its GPS and device, adds a notification for the saver
(`UGX 50,000 received. New balance: UGX 350,000. Receipt no. RC-...`) and
writes the audit log. The response is the receipt: receipt number, saver,
account number, amount and balance (each also `...Formatted` with commas),
Admin, time and place.

- **Retries are safe.** The same `idempotencyKey` returns the receipt already
  issued; nothing is saved twice. The same key with a different account or
  amount, or from another Admin, is a 409.
- **Limits.** Each currency can have a per-collection and a per-day limit,
  set as a default and per Admin. A collection above either is saved as
  `PENDING`: it is on the receipt but not in the balance until the Super
  Admin approves it. The day runs from midnight to midnight in
  `BUSINESS_TIMEZONE` (Africa/Kampala). Super Admins have no limits.
- **Refused:** a saver who isn't active, a frozen or closed account, more
  decimals than the currency has (UGX has none), a device that isn't the
  Admin's own active one (403), and a `collectedAt` more than 5 minutes in
  the future or more than 30 days ago.
- **Reprints** (`GET /collections/:id`) show the same balance as the
  original receipt (`balanceAfter`), not today's.

## Self-service ("me") endpoints

Routes under `/accounts/me` and `/notifications/me` serve the saver web portal
and the mobile app. They take the user from the token and include the owner
in every database query, so there is no way to ask for someone else's data.

Paged lists return `{ "items": [...], "nextCursor": "<id>" | null }`. Pass
`nextCursor` back as `?cursor=` for the next page.

## Next

Monthly PDF statements for savers, SMS OTP and photo uploads for savers, push and SMS
receipts, the offline `/sync` endpoint, reversal requests, withdrawals, cash handovers, devices, notifications,
reports.
