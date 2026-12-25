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

**Collections** (`features/agent/`), for Admins in the field:

- **The saver list lives on the phone** (`core/storage/local_db.dart`,
  Drift/SQLite), so Admins can find savers with no signal. It downloads
  from `GET /sync/savers` when the home screen opens and on pull to refresh,
  and after the first download it only fetches what changed. Search matches
  any words of the name, the phone number typed the local way (0700 111 222),
  or the customer or account number. Only active savers show.
- **Recording:** find the saver, pick the account if they have more than
  one currency, type the amount (commas appear as you type), and confirm in a
  dialog that names the amount, the saver and the account. GPS is added when
  the phone can get it within 10 seconds; a collection is never held up
  without it.
- **Saved first, then sent.** Each collection goes into the phone's database
  before anything is sent, then straight to `POST /collections`. With no
  signal, or if the server has trouble, it waits on the phone ("Saved on this
  phone") and goes later through `POST /sync`, in batches of 100, under the
  same idempotency key, so it is never saved twice. The phone retries every
  minute while anything waits, and "Send now" retries at once.
- **A clear no from the server** (a frozen account, too many decimals) while
  the Admin is still with the saver is shown on the spot and nothing is kept.
  A refusal that comes back from a later sync stays on the list with its
  reason until the Admin removes it.
- **Receipt:** receipt number, saver, account, amount, new balance, who
  collected it and when. Above a limit it says it waits for the Super
  Admin's approval, with no new balance. Printing comes in a later slice.
- **Home:** today's collections with their state, the day's total per
  currency, and how many are waiting to be sent.

**Cash in hand and end of day** (`features/agent/cash/`), from the wallet
button on the Admin's home:

- **Cash in hand** per currency: collected, handed over, how much of that the
  Super Admin hasn't confirmed yet, and collections reversed. The screen sends
  waiting collections first; any still on the phone are shown on top
  ("Plus UGX 20,000 in collections still on this phone").
- **Hand over cash** at the office, or banked (choose the bank account and
  enter the deposit slip number). "All of it" fills in the whole amount, and
  more than the Admin holds is refused before sending. A confirm dialog names
  the amount. The handover's key is made when the form opens, so a retry after
  a dropped connection isn't saved twice.
- **End of day** (Admins only; the Super Admin doesn't declare): the Admin
  types the cash counted per currency (0 is allowed), with what the records
  say shown under each box, and an optional note. The answer shows short,
  over or balanced. It can be declared again until the Super Admin reconciles
  it. A flagged count, or one whose records changed after it was declared,
  says to count again.
- **Recent handovers** with their status and the Super Admin's note.
- These need a connection: the server has no offline queue for them, and the
  office has signal.

**Registering savers in the field** (`features/agent/registrations/`), from
"Register a saver" on the Admin's home. It works with no signal:

- **The form:** full name and phone number, then optional national ID, area,
  email, next of kin, and photos of the saver and their national ID card.
  Phone numbers can be typed the local way (0700 123 456); the app sends
  +256... (`core/utils/phone.dart`). Tick the currencies to open accounts in;
  the first ticked is the preferred one. A phone number already on the
  phone's saver list is caught before anything is sent.
- **Photos** are taken with the camera, shrunk to about 1200 px
  (`core/photos/photo_taker.dart`), kept in the app's folder, and uploaded
  once the server has numbered the saver. A photo the server refuses is
  dropped with the reason shown; with no signal it waits.
- **Saved first, then sent,** like collections. The registration goes into
  the phone's database with a key made when the form opens, then straight to
  `POST /savers`. A clear no (a phone, national ID or email already in use)
  is shown on the form, which stays filled in.
- **With no signal** it waits ("Saved on this phone"), and a stand-in saver
  joins the saver list at once, with a "New UGX account", so the Admin can
  take the first deposit before leaving. The next `POST /sync` sends the
  registration ahead of its collections, which name the saver by the
  registration's key and the currency. Once the server answers, the
  stand-in is replaced by the real saver and those collections move to the
  real account and customer number.
- **Refused in a sync** (the phone was taken meanwhile, say): the saver
  leaves the list, so no more cash is taken for them, and the home screen
  shows the reason. "Correct and send again" reopens the form filled in, with
  the photos; any cash recorded for them is refused too and must be recorded
  again.
- **After registering:** the customer number and account numbers, "Collect
  cash from …", and an optional phone check: the server texts a code and the
  saver reads it out. The saver chooses a password later with "Forgot
  password" in the app.

The saver's home screen is a placeholder for now.

**Next:** receipts and printing, NFC cards and QR codes (both wait for the
POS terminal brand), then the saver's screens, fingerprint unlock and push
notifications.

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
- `test/support/harness.dart`: `Fakes` holds every outside dependency faked
  (the API, secure storage, an in-memory database, GPS and the clock), and
  `Harness` gives a provider container with them.
- Widget tests pump `LuawApp` in a `ProviderScope` with `fakes.overrides`.
  A test that opens the Admin's home must end by pumping an empty widget,
  then a frame of a second, then closing the database: Drift tidies up
  finished queries on a timer.

After changing a table in `local_db.dart`, regenerate its code (and add a
migration if the app has shipped):

```sh
dart run build_runner build
```

Packages in use: flutter_riverpod, go_router, dio, flutter_secure_storage,
drift (SQLite), geolocator, uuid.
Planned: local_auth, mobile_scanner, nfc_manager,
esc_pos_utils / blue_thermal_printer, firebase_messaging.
