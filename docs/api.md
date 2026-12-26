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
| POST | `/auth/login` | public | `{ identifier, password }`; identifier is username or email. Staff on a phone or POS terminal add `enrollmentCode` the first time, then `deviceId` + `deviceSecret` (see Devices below). Locks after 5 failed attempts for 15 min. `mustChangePassword: true` means a temporary password: see Staff accounts below |
| POST | `/auth/password-reset/request` | public | `{ identifier }` (username, email or phone): sends a 6-digit code by SMS. Same answer whether or not the account exists. Savers and Admins only. 5 a minute |
| POST | `/auth/password-reset/confirm` | public | `{ identifier, code, newPassword }` sets the password, unlocks the account, ends every session and confirms the phone. 10 a minute |
| PUT | `/auth/pin` | staff | `{ password, pin }`: choose or change your 6-digit PIN. Easy PINs (000000, 123456, 121212, the end of your phone number) are refused. 5 a minute |
| POST | `/auth/pin-login` | public | `{ deviceId, deviceSecret, pin }` on a linked device → token pair. 10 a minute |
| PUT | `/auth/biometric-key` | staff, on a device | `{ publicKey, pin }`: turn on fingerprint / Face ID login for this device |
| DELETE | `/auth/biometric-key` | staff, on a device | turn it off |
| POST | `/auth/biometric-login/challenge` | public | `{ deviceId, deviceSecret }` → `{ challenge, expiresAt }`, valid 2 minutes |
| POST | `/auth/biometric-login` | public | `{ deviceId, deviceSecret, challenge, signature }` → token pair |
| POST | `/auth/refresh` | public | `{ refreshToken }` → new token pair |
| POST | `/auth/logout` | public | `{ refreshToken }` ends that login |
| GET | `/auth/me` | any role | the signed-in user |
| POST | `/users/me/phone-verification` | any role | sends a code to confirm the signed-in user's phone (409 if already confirmed) |
| POST | `/users/me/phone-verification/confirm` | any role | `{ code }` marks the phone confirmed |
| POST | `/users/me/password` | any role | `{ currentPassword, newPassword }` (8-128 characters); ends every session and returns a new token pair for this one. 5 a minute |
| GET | `/users` | Super Admin | staff (Super Admins and Admins), A to Z; `?role=&status=&q=`; paged |
| POST | `/users` | Super Admin | `{ fullName, username, phone, email? }` adds an Admin; returns `{ user, temporaryPassword }`, the password only this once |
| GET | `/users/:id` | Super Admin | one staff member, with devices and cash in hand |
| PATCH | `/users/:id` | Super Admin | edit an Admin's name, username, phone or email |
| POST | `/users/:id/suspend` | Super Admin | `{ reason }`; their sessions end at once and they can't log in |
| POST | `/users/:id/reactivate` | Super Admin | a suspended Admin works again |
| POST | `/users/:id/deactivate` | Super Admin | `{ reason }`; deletes the Admin from use for good, with their devices. Refused (409) while they hold cash |
| POST | `/users/:id/reset-password` | Super Admin | new temporary password (returned only now); unlocks them and ends their sessions |
| POST | `/users/:id/unlock` | Super Admin | lifts a lockout after failed logins |
| GET | `/accounts/me` | any role | own accounts per currency: `balance`, and `available` (the balance minus withdrawal requests not yet paid out) |
| GET | `/accounts/me/:accountId/transactions` | any role | own history for one account, newest first; `?limit=20&cursor=` (404 if the account isn't yours) |
| GET | `/notifications/me` | any role | own inbox, newest first, with an `unread` count; `?limit=&cursor=` |
| POST | `/notifications/me/:id/read` | any role | mark one read |
| POST | `/notifications/me/read-all` | any role | mark all read |
| POST | `/notifications/me/devices` | any role | `{ token, platform: ANDROID \| IOS \| WEB }` the app's FCM token, after sign-in and whenever it changes |
| DELETE | `/notifications/me/devices/:token` | any role | stop push to this app; call it before signing out |
| GET | `/notifications/deliveries` | Super Admin | push and SMS delivery log, newest first; `?status=&channel=&userId=`; paged |
| POST | `/notifications/deliveries/:id/retry` | Super Admin | send a FAILED or SKIPPED delivery again (409 otherwise) |
| POST | `/announcements` | Super Admin | `{ title, body, audience: SAVERS \| STAFF \| EVERYONE }` to the inbox of every active user in it, and by push |
| GET | `/announcements` | Super Admin | announcements sent, newest first, with `recipients`; paged |
| GET | `/currencies` | any role | active currencies |
| POST | `/currencies` | Super Admin | add a currency |
| GET | `/currencies/public` | public | active currencies for signing up: `code`, `name`, `symbol`, `decimalPlaces` only |
| PATCH | `/currencies/:code` | Super Admin | edit or deactivate a currency. `decimalPlaces` can't change once savings accounts use it (409); `?all=true` on the list says which do (`hasAccounts`) |
| POST | `/savers/register` | public | saver signs up from the mobile app; stays `PENDING` until approved, and gets a code by SMS to confirm their phone (`phoneVerification: { sentTo, expiresAt }`). 5 a minute per IP |
| POST | `/savers/register/:id/phone-verification` | public | another code for a pending sign-up (`:id` from the sign-up) |
| POST | `/savers/register/:id/phone-verification/confirm` | public | `{ code }` confirms a pending sign-up's phone |
| POST | `/savers` | Super Admin, Admin | register a saver (web or field); active at once, one account per currency. See below |
| GET | `/savers` | Super Admin, Admin | list, newest first; `?q=` name, phone, username, email, or exact customer/account number; `?status=PENDING`; paged |
| GET | `/savers/lookup?code=` | Super Admin, Admin | find a saver from a card: QR code, NFC UID, customer or account number |
| GET | `/savers/me` | saver | their savings card: `{ fullName, customerNumber, qrCode }`. The app and saver portal show `qrCode` as a QR code for a collector to scan; it only finds the saver (404 if they have none) |
| GET | `/savers/:id` | Super Admin, Admin | details, next of kin, accounts with balances |
| POST | `/savers/:id/approve` | Super Admin, Admin | approve a pending sign-up; the saver gets an inbox notification |
| POST | `/savers/:id/reject` | Super Admin, Admin | `{ reason }`; deactivates the sign-up (never deleted) and tells the person why by SMS |
| POST | `/savers/:id/accounts` | Super Admin, Admin | `{ currencyCode }` opens another currency account (409 if it exists) |
| POST | `/savers/:id/phone-verification` | Super Admin, Admin | texts a code to the saver's phone, e.g. while registering them in the field |
| POST | `/savers/:id/phone-verification/confirm` | Super Admin, Admin | `{ code }` the saver read out; marks their phone confirmed |
| PUT | `/savers/:id/nfc-card` | Super Admin, Admin | `{ nfcCardUid }` links a new NFC card, replacing the old one |
| PUT | `/savers/:id/photo`, `/savers/:id/id-photo` | Super Admin, Admin | multipart, field `file`: adds or replaces the saver's photo or national ID image |
| GET | `/savers/:id/photo`, `/savers/:id/id-photo` | Super Admin, Admin | the image |
| DELETE | `/savers/:id/photo`, `/savers/:id/id-photo` | Super Admin, Admin | removes it |
| PUT | `/savers/register/:id/photo`, `/savers/register/:id/id-photo` | public | the same, from the app within 24 hours of signing up, while pending |
| GET | `/savers/me/photo`, `/savers/me/id-photo` | saver | your own image |
| POST | `/collections` | Super Admin, Admin | record cash collected; returns the receipt. See below |
| GET | `/collections` | Super Admin, Admin | newest first; `?from=&to=&saverId=&currency=&status=`, Super Admin also `&agentId=`; Admins only ever get their own; paged |
| GET | `/collections/:id` | Super Admin, Admin | one receipt, to reprint it (404 for another Admin's) |
| POST | `/collections/:id/approve` | Super Admin | approve a collection held above the limits; the saver is told the new balance |
| POST | `/collections/:id/reject` | Super Admin | `{ reason }`; it never counts, and the saver is told why |
| GET | `/collections/limits` | Super Admin, Admin | limits per currency (Admins see the ones that apply to them) |
| PUT | `/collections/limits` | Super Admin | `{ currencyCode, agentId?, perTxnMax, perDayMax }`; no `agentId` sets the default for every Admin |
| POST | `/devices` | Super Admin | `{ agentId, type, serialNumber, vendor?, model?, label? }` registers a phone or POS terminal; returns a one-time `enrollmentCode`, shown only now |
| GET | `/devices` | Super Admin, Admin | `?agentId=&status=&type=`; Admins only ever get their own; paged |
| GET | `/devices/:id` | Super Admin, Admin | one device (404 for another Admin's) |
| POST | `/devices/:id/deactivate` | Super Admin, Admin | `{ reason }`; locks the device out at once. Admins can report their own as lost |
| POST | `/sync` | Super Admin, Admin (on a device) | send the offline queue: `{ items: [{ type, idempotencyKey, data }] }`, at most 100. See below |
| GET | `/sync/savers` | Super Admin, Admin (on a device) | savers and accounts for offline search and card lookup; `?since=&cursor=&limit=` (up to 500) |
| GET | `/sync/logs` | Super Admin, Admin | sync history; `?deviceId=&status=`, Super Admin also `&agentId=`; paged |
| POST | `/devices/:id/enrollment-code` | Super Admin | `{ agentId? }` new setup code: re-link the device, bring a deactivated one back, or hand it to another Admin |
| GET | `/cash-in-hand` | Super Admin, Admin | cash each Admin holds per currency: `collected`, `handedOver`, `awaitingConfirmation`, `collectionsReversed`, `cashInHand`; Super Admin `?agentId=`; Admins get their own |
| POST | `/cash-handovers` | Super Admin, Admin | `{ idempotencyKey, currencyCode, amount, method: CASH \| BANK, bankAccountId?, reference?, handedOverAt, latitude?, longitude? }`. See below |
| GET | `/cash-handovers` | Super Admin, Admin | newest first; `?status=&currency=&from=&to=`, Super Admin also `&agentId=`; Admins only ever get their own; paged |
| GET | `/cash-handovers/:id` | Super Admin, Admin | one handover (404 for another Admin's) |
| POST | `/cash-handovers/:id/confirm` | Super Admin | `{ note? }` the cash arrived; also clears a flag |
| POST | `/cash-handovers/:id/flag` | Super Admin | `{ note }`; its cash counts as still held, and the Admin is told why |
| POST | `/day-end` | Admin | `{ date?, declared: [{ currencyCode, amount }], note? }` the cash counted at the end of the day; can be sent again until reconciled |
| GET | `/day-end` | Super Admin, Admin | `?date=` (today by default), Super Admin also `&agentId=`: per Admin and currency, collected and handed over that day, expected, declared, difference, status |
| POST | `/day-end/:id/reconcile` | Super Admin | `{ note? }` accepts the day; final |
| POST | `/day-end/:id/flag` | Super Admin | `{ note }`; the Admin is told and can declare again |
| GET | `/bank-accounts` | Super Admin, Admin | accounts to bank cash into; `?currency=`; Admins see active ones only |
| POST | `/bank-accounts` | Super Admin | `{ currencyCode, bankName, branch?, accountName, accountNumber }` |
| PATCH | `/bank-accounts/:id` | Super Admin | change details, or `isActive: false` to hide it |
| POST | `/withdrawals/me` | Saver | `{ accountId, amount, note? }` ask to withdraw; at most `available`. See below |
| GET | `/withdrawals/me` | Saver | own requests, newest first; `?status=`; paged |
| GET | `/withdrawals/me/:id` | Saver | one of own requests |
| POST | `/withdrawals/me/:id/cancel` | Saver | call off a request not yet paid out |
| POST | `/withdrawals` | Super Admin, Admin | `{ accountId, amount, note? }` ask for a saver without the app; the saver gets an SMS, and someone else must approve or pay it. See below |
| GET | `/withdrawals` | Super Admin, Admin | newest first; `?status=&saverId=&paidOutById=&currency=&from=&to=`; paged |
| GET | `/withdrawals/:id` | Super Admin, Admin | one request with the saver and payout details |
| POST | `/withdrawals/:id/approve` | Super Admin, Admin | agree to a PENDING request; the saver is told. Not by whoever asked for the saver |
| POST | `/withdrawals/:id/reject` | Super Admin, Admin | `{ reason }` for a PENDING or APPROVED request; the saver is told why |
| POST | `/withdrawals/:id/payout-code` | Super Admin, Admin | text the saver a code for collecting this request; returns `{ sentTo, expiresAt }`. At the office from the web app only (403 from a phone or POS terminal). Not by whoever asked for the saver |
| POST | `/withdrawals/:id/pay` | Super Admin, Admin | `{ code }` record that the cash was handed over, with the saver's code; Super Admin may send `{ skipCodeReason }` instead. Approves a PENDING request too. At the office from the web app only (403 from a phone or POS terminal). Not by whoever asked for the saver |
| POST | `/reversals` | Super Admin, Admin | `{ receiptNumber, reason }` reverses a collection (`RC-...`) or payout (`WD-...`). An Admin's (own entries only) waits for the Super Admin; the Super Admin's applies at once |
| GET | `/reversals` | Super Admin, Admin | newest first, `?status=PENDING` for the queue. Admins see the ones they asked for and those of their own collections and payouts |
| GET | `/reversals/:id` | Super Admin, Admin | one reversal |
| POST | `/reversals/:id/approve` | Super Admin | applies a waiting request |
| POST | `/reversals/:id/reject` | Super Admin | `{ reason }`; the original entry stands and the request can be asked again |
| GET | `/reports/me/accounts/:accountId/statement` | any role | own monthly statement: `?month=YYYY-MM` (this month by default); opening balance, every approved entry with the running balance, closing balance (404 if the account isn't yours) |
| GET | `/reports/me/accounts/:accountId/statement/pdf` | any role | the same as a PDF download. 20 a minute |
| GET | `/reports/accounts/:accountId/statement` | Super Admin, Admin | any saver's monthly statement; `?month=`. `/pdf` on the end for the PDF |
| GET | `/reports/savings-totals` | Super Admin | per currency: total savings, accounts per status, `heldForWithdrawals`, `cashWithAdmins`; savers per status. `?date=YYYY-MM-DD` for the end of a past day |
| GET | `/reports/pending-approvals` | Super Admin, Admin | what is waiting, with counts and the oldest item's date. Admins get saver sign-ups and withdrawals; the Super Admin also gets collections above a limit, reversals, handovers and end-of-day reviews |
| GET | `/reports/activity` | Super Admin, Admin | collections and withdrawals paid out per currency and day, every day listed; `?from=&to=&currencyCode=`, Super Admin also `&agentId=`; Admins get their own. Up to 366 days |
| GET | `/reports/agents` | Super Admin | per Admin and currency: collections, amount waiting for approval, savers served, withdrawals paid out, cash in hand now; `?from=&to=&currencyCode=` |
| GET | `/reports/reconciliation` | Super Admin, Admin | end-of-day shortages and overages per Admin and currency, the days that didn't balance or were flagged, and flagged handovers; `?from=&to=&currencyCode=&status=`, Super Admin also `&agentId=` |
| GET | `/reports/collection-map` | Super Admin, Admin | collections with GPS, newest first, for a map; `?from=&to=&currencyCode=&limit=` (up to 5,000 points, 92 days), Super Admin also `&agentId=` |
| GET | `/audit-logs` | Super Admin | the audit trail, newest first; `?actorId=&action=&entityType=&entityId=&from=&to=`; `action=withdrawal.` matches every withdrawal action; paged with a string cursor |

## Registering savers

`POST /savers` body: `fullName`, `phone` (international format, `+256...`),
`currencies` (e.g. `["UGX"]`), and optionally `username` (made from the
customer number if left out), `email`, `nationalId`, `nextOfKinName`,
`nextOfKinPhone`, `nextOfKinRelationship`, `preferredCurrency`, `area`,
`nfcCardUid`. Field registrations also send `idempotencyKey` (UUID made on the
device), `latitude`, `longitude` and `registeredAt` (time on the device). The
device saved with the registration is the one the Admin logged in on.

- Sending the same `idempotencyKey` again returns the saver already saved, so
  the offline queue can retry safely. Another Admin's key is a 409.
- A phone, username, email, national ID or card already in use is a 409 with a
  message saying which.
- Each saver gets a customer number (`C` + 9 digits), a QR code value for the
  savings card, and one account per currency numbered `UGX-<digits>`.
- Savers registered by an Admin have no password yet. They set one with an
  SMS code at `/auth/password-reset` before their first login, which also
  confirms their phone. The Admin can confirm the phone on the spot with
  `/savers/:id/phone-verification`.

## Saver photos and ID images

Each saver can have a photo (`photo`) and a picture of their national ID
(`id-photo`). Send them as `multipart/form-data` with the image in a field
named `file`.

- **JPEG, PNG or WebP, at most 5 MB.** The type is read from the file's own
  bytes, not its name. Anything else is a 400; too big is a 413. The app
  shrinks camera photos before sending (about 1200 px is plenty).
- **A new upload replaces the old image**; the old file is deleted.
- **Who can see them:** staff, and the saver their own (`/savers/me/...`).
  There are no public links. Saver details and the offline saver download
  (`/sync/savers`, photo only) give `photoUrl` and `nationalIdPhotoUrl`,
  API paths to fetch with the usual bearer token. The `?v=` part changes
  with each upload, so the app can cache by URL.
- **Field registrations** made offline sync first; the app sends the photos
  once the sync has given it the saver's id.
- **Sign-ups from the app** send theirs to `/savers/register/:id/...` (the
  id from the sign-up) within 24 hours, while still pending.

Audited as `saver.photo_set`, `saver.photo_removed`, `saver.id_photo_set`
and `saver.id_photo_removed`. Files are kept in `UPLOADS_DIR` on the
server: back it up with the database.

## Recording collections

`POST /collections` body: `idempotencyKey` (UUID made on the device),
`accountId` (the saver's account in the currency collected), `amount` (a
plain string: `"50000"`, `"12.50"`, no commas), `collectedAt` (time on the
device), and `latitude`, `longitude` from the field. The device is the one
the Admin logged in on: **Admins must log in on a registered device to record
collections** (403 otherwise). Super Admins may record without one.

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

## Staff accounts

The Super Admin manages Admin accounts at `/users`. Super Admin accounts
and savers aren't changed there (savers are under `/savers`).

- **New Admins and password resets** get a 12-character temporary password,
  shown to the Super Admin once and never stored readable. The login
  response then has `mustChangePassword: true`. Until the Admin picks their
  own password (`POST /users/me/password`), every other route returns 403,
  except `GET /auth/me`.
- **Suspending** takes effect on the next request: the user is checked on
  every call, so their access tokens stop working and their sessions can't
  be renewed. Reactivating undoes it.
- **Deactivating** is the "delete": it is final, deactivates their devices
  and ends their sessions, but keeps the account and every record they
  made. It is refused while they still hold collected cash, which must be
  handed over first.
- **Changing your own password** ends all your sessions, on every device,
  and gives this one a new token pair.

## Devices

Admins work in the field on registered phones and POS terminals.

1. The Super Admin registers the device (`POST /devices`) and gets an
   8-character setup code, valid for 24 hours, shown only once.
2. On the device, the Admin logs in with `enrollmentCode` added. The
   response includes `device: { id, secret }`, **only this once**. The app
   keeps both in secure storage (`flutter_secure_storage`).
3. Every later login from the device sends `deviceId` and `deviceSecret`.

The access token then carries the device. Every request checks the device
is still active, so deactivating a lost device (`POST /devices/:id/deactivate`)
locks it out at once: its tokens stop working, its sessions can't be
renewed and it can't log in. A new setup code brings it back (and voids the
old secret).

Logins without a device (the web portal) work as before, but can't record
collections for an Admin. Savers never send device details (400).

Only SHA-256 hashes of setup codes and secrets are stored. A refused device
login is audited (`auth.device_refused`) but doesn't count towards the
password lockout.

## PIN and fingerprint login

After the first password login on a linked device, staff open the app with
a 6-digit PIN or a fingerprint / Face ID instead.

- **PIN.** Chosen with `PUT /auth/pin`, which needs the password. One PIN
  per person, for all their devices. It only works together with a linked
  device's `deviceId` and `deviceSecret`, so a PIN alone is no use.
  **Admins must have one:** an Admin logged in on a device without a PIN
  gets `mustSetPin: true` at login, and every route but `PUT /auth/pin`,
  `GET /auth/me` and `POST /users/me/password` returns 403 until they
  choose it. Not needed on the web.
- **Wrong PINs.** After 5 wrong PINs in a row the PIN stops working
  (`Too many wrong PINs`) until the user logs in with their password. A
  right PIN or a password login clears the count. The password lockout
  still applies to PIN logins.
- **Fingerprint / Face ID.** The app makes an EC P-256 key pair in the
  device's secure hardware (Android Keystore, iOS Secure Enclave), usable
  only after the biometric check, and sends the public key (SPKI, DER,
  base64) to `PUT /auth/biometric-key` with the PIN. To log in it asks for
  a challenge, signs the challenge text with ECDSA SHA-256 (DER signature,
  base64) and sends it to `/auth/biometric-login`. Each challenge works
  once, for 2 minutes. The server checks the signature, so a modified app
  can't skip the fingerprint. Linking the device again (a new setup code)
  removes the key; `biometricLogin` on device details shows whether it is on.

## Locking after a time without use

Sessions on a linked phone or POS terminal lock when the device has made no
request for `DEVICE_IDLE_MINUTES` (15 by default). Its access tokens then
get 401 `Locked after 15 minutes without use. Unlock with your PIN or
fingerprint.`, and `/auth/refresh` refuses its refresh tokens (and ends
that login). A PIN or fingerprint login unlocks the device again.

- Device logins return `idleMinutes`, so the app can lock its screen at
  the same moment and ask for the PIN or fingerprint.
- Any request from the device counts as use, including ones made in the
  background, so the app should make none while its screen is locked.
- Work done offline sends no requests: when the device is back online
  after the limit, the app asks for the PIN once, then syncs.
- Web sessions (no device) don't lock.

Audited as `auth.pin_set`, `auth.pin_changed`, `auth.pin_failed`,
`auth.pin_locked`, `auth.login_pin`, `auth.login_biometric`,
`auth.biometric_failed`, `device.biometric_on` and `device.biometric_off`.

## Offline sync

With no network, the app saves registrations and collections on the device
("Pending sync") and sends them with `POST /sync` when it reconnects, from a
device session. Items are processed **in order, each on its own**; one bad
item doesn't stop the others.

```json
{ "items": [
  { "type": "saver_registration", "idempotencyKey": "<uuid>", "data": { ...body of POST /savers } },
  { "type": "collection", "idempotencyKey": "<uuid>",
    "data": { "saverKey": "<the registration's uuid>", "currency": "UGX",
              "amount": "20000", "collectedAt": "...", "latitude": 0.35, "longitude": 32.58 } }
] }
```

A collection names its account with `accountId`, or, for a saver registered
offline whose account id the device never got, with `saverKey` (the
registration's `idempotencyKey`) and `currency`. Put the registration
first. The `idempotencyKey` of each item is used as the record's key;
don't repeat it inside `data`.

The response (always 200 for a valid batch) has counts, `serverTime`, and
a result per item:

| `status` | Meaning | The app should |
| --- | --- | --- |
| `ACCEPTED` | Saved now; `result` is the saver or the receipt | remove it from the queue |
| `DUPLICATE` | Saved by an earlier sync; same `result` | remove it from the queue |
| `REJECTED` | Can't be saved as it is; `error` says why (same rules as online) | show it to the Admin; don't resend unchanged |
| `RETRY` | Not saved this time: server trouble, or its registration hasn't arrived | keep it and send it again |

A collection whose registration was rejected is rejected too. Everything
except `RETRY` is recorded in `sync_logs` with the device and Admin.

`GET /sync/savers` gives the device savers (including deactivated ones, so
it can drop them) with their customer number, QR and NFC codes, and
accounts, but no balances, which would be stale offline. `registrationKey`
matches a saver the device registered offline. Page with `nextCursor`; keep
the first page's `serverTime` and pass it as `since` next time to get only
what changed.

## Cash in hand and end of day

An Admin's cash in hand is worked out from the records every time, per
currency:

    cash in hand = collections (not rejected) - handovers (not flagged)
                   - their collections reversed

Withdrawals are paid out of office cash, so they never change it. A
reversal counts on the day it takes effect, not the day of the entry it
cancels, so days already reviewed don't change afterwards. Rows show it as
`collectionsReversed`.

A collection waiting for approval counts: the Admin has the cash. A
rejected one doesn't.

**Handovers.** The Admin hands cash over at the office (`CASH`) or banks
it (`BANK`, with one of the `/bank-accounts` in the same currency and the
deposit slip number as `reference`). A handover can't be for more than the
Admin holds (400, the message gives both amounts with commas). It lowers
cash in hand at once, shown as `awaitingConfirmation` until the Super Admin
confirms it. A flagged handover stops counting, so the cash is with the
Admin again until it is confirmed. Retrying with the same `idempotencyKey`
returns the saved handover.

**End of day.** The Admin counts their cash and declares it per currency
(`POST /day-end`). The server keeps what the records say they should hold
at the end of that business day (`BUSINESS_TIMEZONE`) as `expected`, and
`difference = declared - expected` (negative is a shortage).
`GET /day-end` lists every Admin who moved or held cash that day, with
`NOT_SUBMITTED` for those who haven't declared.
`changedSinceSubmitted` is true when `expected` has moved since the
declaration, for example because a collection synced late. The Super Admin
reconciles each row (final) or flags it.

## Withdrawals

1. The saver asks in the app (`POST /withdrawals/me`). The amount can't be
   more than `available` on `/accounts/me`: the balance minus their other
   requests not yet paid out (PENDING or APPROVED). The request doesn't
   change the balance.
2. An Admin or the Super Admin approves it (or rejects it with a reason).
   Approving checks the balance still covers it after other approved
   requests. The saver can cancel until it is paid.
3. The saver comes to the office for the cash. Staff send a code to the
   saver's phone (`POST .../payout-code`): "Your code to collect UGX
   100,000 is 482913. Give it to staff at the office only when they hand
   you the cash. It works for 10 minutes."
4. The saver reads out the code and staff record the payout with it
   (`POST .../pay` with `{ code }`). This posts the WITHDRAWAL debit to the
   ledger, saves the new balance for the receipt (`WD-...` receipt number)
   and tells the saver: "UGX 100,000 withdrawn. New balance: UGX 250,000.
   Receipt no. WD-...". It can't be for more than the balance at that
   moment.

The code works only for that request and is used up by the payout; a wrong
code counts as one of its 5 tries. The usual code limits apply (one a
minute, 5 an hour per saver; see One-time codes).

If the saver can't get the code (a lost phone, say), only the Super Admin
can pay out without it, giving `{ skipCodeReason }` (10 to 255 characters).
The payout shows `confirmedWithCode: false` and the reason
(`codeSkippedReason`), and the audit log keeps it.

Payouts are always cash; there are no bank transfers.

Savers always collect their withdrawals in cash at the office. Whoever
pays out, an Admin or the Super Admin, pays from the office cash and
records it in the web app there. Sending the code and recording the payout
are refused (403) from a phone or POS terminal: there are no payouts in the
field. A payout never touches an Admin's cash in hand (what they collected
in the field).

A paid withdrawal can't be undone here; corrections are reversals (below).

### Asking for a saver without the app

Staff can ask on a saver's behalf (`POST /withdrawals`) with the same body
and the same limit: at most the saver's `available`. There is no code to
enter. Instead the saver gets an SMS at once: "Grace Admin asked to
withdraw UGX 100,000 from your savings for you. If you did not ask for
this, contact LUAW Savings at once." The request shows `requestedBy`
(`{ id, fullName }`; null when the saver asked from the app), and the audit
log has `withdrawal.request_for_saver` with the device.

Whoever asked can't approve or pay it out (403); another Admin or the Super
Admin must. They can still reject it to call it off, and the saver can
cancel it in the app as usual.

## Reversals

Nothing in the ledger is ever changed or deleted. A mistake is cancelled by
a REVERSAL entry (`RV-...`) for the same amount in the other direction,
pointing at the entry it cancels.

- **What:** approved collections and withdrawal payouts, found by their
  receipt number. A collection still waiting for approval is rejected
  instead; a reversal can't be reversed.
- **Who:** an Admin asks to reverse collections they recorded and payouts
  they made; the request waits for the Super Admin, who approves or rejects
  it with a reason. A Super Admin's own reversal applies at once.
- **One at a time:** an entry can have one waiting or approved reversal. A
  rejected request can be asked again.
- **Never below zero:** reversing a collection is refused if the saver's
  balance, less open withdrawal requests and other waiting reversals, can't
  cover it. While a request waits, its amount is held back from what the
  saver can withdraw (`available`).
- **Effects when it takes effect:** the balance changes, a reversed
  collection lowers the Admin's cash in hand (a reversed payout is office
  cash and doesn't change it), and the saver is told by push and SMS with the new balance.
  The Admin who asked is told the decision.
- Collections and payouts show `reversal: { id, status, receiptNumber }`
  while one is waiting or done.

Audited as `reversal.request`, `reversal.apply` (Super Admin, at once),
`reversal.approve` and `reversal.reject`. Waiting requests are in
`/reports/pending-approvals`.

## One-time codes

Codes are 6 digits, sent by SMS to the phone on record, and work for 10
minutes. Each code allows 5 tries, right or wrong; then ask for a new one.
A new code replaces any unused earlier one. One code a minute and 5 an hour
per person and purpose; more is a 429 (except for password resets, which
answer as usual so nobody can tell whether an account exists).

Only a keyed hash of each code is stored. The SMS text is hidden in the
delivery log and wiped once it is sent. A code only works for the number it
was sent to: if the phone number changes, ask for a new one.

**Forgot password** works for savers and Admins. It is also how savers
registered by an Admin set their first password. A Super Admin can't reset
by SMS, so taking over their phone number can't take over the system: on
the server, run `npm run user:reset-password -- <username>`, which prints a
temporary password they must change at their next login.

**Collecting a withdrawal** needs a code sent to the saver's phone for that
request; see Withdrawals.

**Phone confirmation** sets `phoneVerifiedAt` (`phoneVerified` on saver
details and `/auth/me`). It doesn't block anything: approvers see it and
decide. Changing an Admin's phone clears it.

## Notifications

Every notification lands in the user's inbox (`/notifications/me`) and goes
out as a push notification to each app they are signed in to. Money
movements also go by SMS to the user's phone, prefixed with
`ORGANISATION_NAME`: collections recorded, approved or rejected, and
withdrawal payouts, and withdrawals staff asked for on the saver's behalf.
Monthly statements go by SMS too (see Statements). Account approval,
withdrawal approval and rejection, flags for staff and announcements are
inbox and push only.

Push and SMS are saved in an outbox with the change they report and sent
within a few seconds of it being committed. Failures that may pass are tried
again, waiting longer each time, up to 6 tries. The Super Admin sees every
delivery at `/notifications/deliveries` (status `PENDING`, `SENT`,
`FAILED`, `SKIPPED`, with `lastError`) and can send a failed one again.

Push data carries `type` (e.g. `collection_recorded`), `notificationId`
and the ids the app needs to open the right screen (`collectionId`,
`withdrawalId`, `accountId`, `announcementId`). FCM data values are always
strings.

Settings (all optional; a channel left unset is switched off and its
deliveries are marked `SKIPPED`):

- `FIREBASE_CREDENTIALS_FILE`: the Firebase service account JSON for push.
- `AT_USERNAME`, `AT_API_KEY`, `AT_SENDER_ID`: Africa's Talking for SMS.
  `AT_USERNAME=sandbox` uses their test service.

## Reports

Reports are worked out from the records each time; nothing is stored. Dates
are business days in `BUSINESS_TIMEZONE` (Africa/Kampala by default), from
local midnight to local midnight. `from` and `to` are `YYYY-MM-DD` and both
are included; left out, a report covers the last 30 days up to today.
Admins only ever get their own figures: the cash they collected, the
withdrawals they paid out and their own end-of-day differences.

- **Collections** count unless rejected. Ones still waiting for approval
  count too (the cash was taken) and are also shown as `pendingCollections`.
- **Activity** gives each currency its own series, since currencies can't
  be added together. Every day of the range is listed, zero when nothing
  happened, ready for a chart. `net` is collections minus withdrawals.
- **Savings totals** add up every account's ledger balance per currency.
  `heldForWithdrawals` (asked for, not yet paid) and `cashWithAdmins`
  (collected, not yet handed over) are parts of that balance, not extra.
- **Reconciliation** covers the days Admins declared. Days nobody declared
  are on `/day-end` as `NOT_SUBMITTED`.

### Statements

A statement covers one account for one calendar month: the opening
balance, each approved entry with the running balance, money in, money out
and the closing balance. Entries waiting for approval or rejected aren't on
it, as they aren't in the balance. For the month still running, `partial`
is true and the closing balance is the balance so far.

`/statement/pdf` returns the same as an A4 PDF (`Content-Disposition:
attachment`), headed with `ORGANISATION_NAME`. A month that hasn't started
is refused (400).

**Sent each month.** On the 1st from 08:00 (`BUSINESS_TIMEZONE`), every
active saver gets last month's statement for each active account opened
before the month ended, even with nothing in it. It goes by SMS and to the
inbox and push (`type: monthly_statement`, `data: { accountId, month }`, so
the app can open the full statement and PDF):

    LUAW Savings: Nov 2026 statement, UGX-000000001: opening UGX 200,000,
    in UGX 150,000, out UGX 50,000, closing UGX 300,000. Full statement in
    the app.

The server checks every 15 minutes, so if it was down at 08:00 it sends
them when it is back, for up to 7 days; after that they are only in the
app (a first start mid-month doesn't text everyone). Each statement is sent
once, even with several servers. An entry still waiting for approval on
the 1st isn't in the sent summary; the statement in the app shows it once
approved.

## Self-service ("me") endpoints

Routes under `/accounts/me`, `/notifications/me`, `/withdrawals/me` and
`/reports/me` serve the saver web portal and the mobile app. They take the
user from the token and include the owner in every database query, so there
is no way to ask for someone else's data.

Paged lists return `{ "items": [...], "nextCursor": "<id>" | null }`. Pass
`nextCursor` back as `?cursor=` for the next page.

## Next

Everything planned so far is built.
