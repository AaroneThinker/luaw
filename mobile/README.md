# mobile

One role-based Flutter app for Android and iOS:

- **Savers** see their own balances, history, statements and notifications, and
  send withdrawal requests. They never pay in through the app: all savings are
  cash collected by Admins.
- **Admins / Field Agents** collect cash in the field, register savers, print
  receipts and work offline. This side must also run on **Android smart POS
  terminals** (brand not chosen yet).

## Running it

Needs Flutter 3.50 or later (stable).

```sh
flutter pub get
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:3000/api/v1
```

`API_BASE_URL` defaults to `http://10.0.2.2:3000/api/v1`, which is the
computer running the API as seen from the Android emulator. On a real phone,
use the computer's address on the network, or the hosted API.

Checks (CI runs the same, in `.github/workflows/mobile.yml`):

```sh
dart format --output=none --set-exit-if-changed lib test
flutter analyze
flutter test
```

## What is built

**Signing in** (`core/auth/session.dart`, `features/auth/`):

- **Savers** sign in with their username or email and password. The refresh
  token is kept in secure storage, so they stay signed in between launches.
- **Staff** sign in on a phone or POS terminal registered by the Super Admin.
  The first time they also enter the 8-character setup code. The device then
  gets a secret, kept in secure storage (Android Keystore, iOS Keychain), and
  sends it with every later sign-in. Signing out keeps the device linked.
- A saver can still sign in on a linked staff device.
- Someone on a temporary password chooses their own before anything else.
- An Admin on a device chooses a 6-digit PIN before anything else. The app
  refuses the same easy PINs as the API (`features/auth/pin_rules.dart`).
- When the server locks the device (15 minutes without use), the app shows
  the PIN screen. "Use my password instead" is always there.
- The access token lives in memory only. On a 401 the API client gets a new
  one once and repeats the request (`core/api/api_client.dart`).

The home screens for savers and Admins are placeholders for now.

**Next:** the Admin's field screens (offline storage and sync, collections,
registering savers, receipts and printing, NFC and QR, cash in hand, end of
day), then the saver's screens, fingerprint unlock and push notifications.

## Layout

```
lib/
├── core/
│   ├── api/          # Dio client for the NestJS API, token refresh
│   ├── auth/         # session, PIN / biometric unlock (local_auth)
│   ├── config/       # environments, flavours
│   ├── storage/      # Drift (SQLite) database and the offline sync queue
│   ├── theme/        # normal and compact (POS terminal) layouts
│   └── utils/        # format.dart: commas in every number (amounts are strings from the API)
├── features/
│   ├── auth/         # login, register (self-registration), OTP
│   ├── saver/        # dashboard, withdraw request,
│   │                 # transactions, statements, notifications, profile
│   └── agent/        # today's list, search / scan, register saver,
│                     # record collection, receipt, sync queue,
│                     # cash in hand, end of day, map
└── services/
    ├── pos/          # ONE interface for terminal hardware (printer, scanner,
    │                 # kiosk). One implementation per brand, e.g. sunmi/.
    │                 # Choosing a brand only changes this folder.
    ├── printing/     # receipt layout (58 mm) + Bluetooth printers on phones
    ├── nfc/          # NFC savings cards (nfc_manager)
    ├── location/     # GPS for every collection and registration (geolocator)
    ├── sync/         # pushes queued records (POST /sync, see docs/api.md "Offline sync");
    │                 # downloads savers for offline use (GET /sync/savers)
    └── push/         # FCM
```

## Numbers

Every number on screen and on printed receipts separates thousands with
commas. Use [`lib/core/utils/format.dart`](lib/core/utils/format.dart), never
your own code:

| Need | Use |
| --- | --- |
| Show an amount | `formatAmount(balance, currency)` → `UGX 350,000` (or the API's `balanceFormatted`) |
| Show a count or other number | `formatNumber(18)` → `18`, `formatNumber(2418)` → `2,418` |
| Amount box on the keypad (commas as you type) | `formatAmountInput(text, decimals)` on change, `parseAmountInput(text, decimals)` before saving |

**What gets commas:** amounts, balances, totals, counts, limits and any other
quantity: `UGX 350,000`, `USD 1,234.50`, `2,418 savers`.
**What never does:** identifiers, shown exactly as stored: account and
customer numbers (`UGX-482910375`), receipt numbers, phone numbers, national
IDs, PINs and OTP codes, years and dates, GPS coordinates.

Tests: `test/core/utils/format_test.dart`.

## Tests

- `test/support/fake_server.dart` stands in for the API: register replies with
  `server.on('POST /auth/login', Reply.ok({...}))` and read `server.calls`.
- `test/support/harness.dart` gives a session with the fake server and an
  in-memory secure store.
- Widget tests pump `LuawApp` with the same overrides
  (`secureStoreProvider`, `httpAdapterProvider`).

Packages in use: flutter_riverpod, go_router, dio, flutter_secure_storage.
Planned: drift, local_auth, geolocator, mobile_scanner, nfc_manager,
esc_pos_utils / blue_thermal_printer, firebase_messaging.
