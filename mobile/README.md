# mobile

One role-based Flutter app for Android and iOS:

- **Savers** see their own balances, history, statements and notifications, and
  send withdrawal requests. They never pay in through the app: all savings are
  cash collected by Admins.
- **Admins / Field Agents** collect cash in the field, register savers and
  work offline, on ordinary Android phones or **Android smart POS
  terminals** (brand not chosen yet). Receipts are digital only for now:
  the saver gets each one by SMS, push and in-app message; printing is
  paused.

## Running it

Needs Flutter 3.50 or later (stable).

```sh
flutter pub get
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:3000/api/v1
```

`API_BASE_URL` defaults to `http://10.0.2.2:3000/api/v1`, which is the
computer running the API as seen from the Android emulator. On a real phone,
use the computer's address on the network, or the hosted API.

Push notifications need a Firebase project; without one the app runs with
push off. See "Push notifications" below for the `--dart-define`s.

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
- **Scan card** (`core/scanning/qr_scanner.dart`, `mobile_scanner`): the
  camera reads the QR code on the saver's phone ("My card") and opens them
  straight away, with no signal too, since the codes are in the saver list.
  An unknown code says to update the saver list or search by name; a saver
  who isn't active is named and not opened. Savers without a smartphone are
  found by search.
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
  Admin's approval, with no new balance. Nothing is printed: receipt
  printing is paused, and the saver gets the receipt by SMS, push and
  in-app message.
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
  password or first time?" on the sign-in screen, and signs in with their
  customer number as the username.

**Signing up, and forgotten passwords** (`features/auth/`), from the
sign-in screen, with nobody signed in:

- **Forgot password or first time?** The saver types their phone number
  (the local way is fine), customer number or username; the server texts a
  code, and they choose a new password with it. The answer is the same
  whether or not the account exists. This is how savers registered by an
  Admin choose their first password. Admins can use it too.
- **New saver? Sign up** (not shown on a linked staff device): full name,
  phone, username and password, and optionally email, national ID and two
  photos, sent to `POST /savers/register`. When the office offers more than
  one currency (`GET /currencies/public`), "Save in" lets the saver tick
  them, UGX first; otherwise, or offline, the account opens in UGX.
  The saver then types the code texted to them to confirm their phone (or
  skips it), and can sign in once the office approves the sign-up. Photos
  the server doesn't take are reported, and the saver is told to bring the
  ID to the office.

**The saver's screens** (`features/saver/`), with tabs along the bottom:

- **Home:** each account's balance, what can be withdrawn when part is
  held for requests, a frozen or closed account said plainly, and requests
  not yet paid out. "History" and "Withdraw" on each account. Pull down to
  reload.
- **History** of an account, newest first, 25 at a time ("Show older"). A
  collection waiting for approval is marked and isn't in the balance.
- **Monthly statement:** opening and closing balance, money in and out, and
  every approved entry with the running balance; arrows move month by
  month. "Save or send as PDF" downloads the PDF and opens the phone's share
  sheet (`core/files/file_sharer.dart`, `share_plus`).
- **Withdraw:** the requests with what happens next (approved: collect the
  cash at the office with the code texted then), and "Call it off" while not
  paid out. "Ask to withdraw" takes the account, the amount (commas as you
  type, at most what is available) and what it is for, and confirms in a
  dialog before sending.
- **Messages:** receipts, approvals, statements and news, unread ones
  marked, with "Mark as read", "Mark all as read", and a link to the
  account, the statement or the requests a message is about. The tab shows
  the unread count, checked every minute.
- **My card** (Home and You): a QR code from `GET /savers/me`, with the
  saver's name and customer number to type in if a camera can't read it.
  The screen goes to full brightness while it shows
  (`core/display/brightness.dart`). The card only finds the saver; it
  can't take money out.
- **You:** name, username, phone and email; confirming the phone with a
  texted code; "Change password" (every other session ends); "Sign out".
- These need a connection: nothing is kept on the phone, except the card,
  which is kept (with whose it is) so it shows with no signal, and removed
  when the session ends. Without signal the other screens say so, with
  "Try again".

**Push notifications** (`core/push/`, `app/push_controller.dart`), for
savers and staff, through Firebase Cloud Messaging:

- **After sign-in** the app asks to show notifications (Android 13+, iOS)
  and sends this phone's token to `POST /notifications/me/devices`, again
  whenever Firebase replaces it (removing the old one). Whoever signs in
  last on a phone gets its pushes.
- **Before sign-out** it removes the token from the API and ends it on the
  phone, so nothing more arrives here, even with no signal at that moment.
- **With the app closed or in the background**, the phone shows the push
  itself (the API sends a title and text). Tapping it opens what it is
  about and marks the message read: a saver's withdrawal requests, a
  month's statement, an account, or their messages; staff go to their
  cash for a flagged handover or count, otherwise their messages. A tap
  on a locked staff device opens its screen after the PIN.
- **With the app open**, it shows at the bottom with "Open", and the unread
  count reloads (for a saver, the balances too).
- Refused permission, no Google Play services, or no Firebase project in
  the build: the app works on without push.

Setting it up (once, by whoever runs LUAW):

1. Create a Firebase project and add an Android app (package
   `com.luaw.luaw`, see `android/app/build.gradle.kts`) and an iOS app.
2. Build with the project's public settings (not secrets: every installed
   app carries them, so there are no config files in the code):

   ```sh
   flutter build apk \
     --dart-define=FIREBASE_API_KEY=... \
     --dart-define=FIREBASE_PROJECT_ID=... \
     --dart-define=FIREBASE_MESSAGING_SENDER_ID=... \
     --dart-define=FIREBASE_ANDROID_APP_ID=1:...:android:... \
     --dart-define=FIREBASE_IOS_APP_ID=1:...:ios:... \
     --dart-define=FIREBASE_IOS_BUNDLE_ID=...
   ```

3. Give the API a service account key: `FIREBASE_CREDENTIALS_FILE` (see
   `docs/api.md`, Notifications).
4. iOS, on a Mac: in Xcode turn on the Push Notifications capability and
   Background Modes > Remote notifications for Runner, and upload an APNs
   key to the Firebase project.

On Android a push shows LUAW's own white icon (a coin with an L,
`res/drawable/ic_notification.xml`) tinted brand green, on the "Savings
and alerts" channel (`luaw_alerts`). `MainActivity` makes that channel
with high importance, so a push pops up over other apps with a sound;
people can change that in the phone's settings. The names are in
`res/values/strings.xml`, the icon, colour and channel in
`AndroidManifest.xml`.

**Staff messages** (`/agent/messages`, the same screen as the saver's):
the bell on the Admin's home shows how many are unread. A flagged handover
or end of day opens cash in hand; reversals and news can only be read and
marked read. One or all can be marked read.

**Not now:** NFC cards (savers show the QR code in their app instead) and
receipt printing are both deferred.

## Release builds

The app goes to phones through Google Play, using Play App Signing:

- **Upload key:** release builds are signed with LUAW's upload key.
- **Play's own key:** Google checks the upload key, then signs the app for phones with its own app signing key.

If the upload key is ever lost or leaked, Play support can reset it. The app and the phones that have it stay as they are.

**The upload key** is kept outside this repository:

| File | What it is |
| --- | --- |
| `C:\Users\Home\.luaw-signing\luaw-upload.jks` | the key: RSA 4096, alias `upload`, valid until 2056 |
| `C:\Users\Home\.luaw-signing\key.properties` | its password, and where the key file is |
| `android/key.properties` | a copy of the above that the build reads; git ignores it |

Its certificate's SHA-256 fingerprint is
`58:BC:26:F6:78:EA:67:E2:AB:DD:1C:5E:EC:66:75:50:59:05:DD:2D:77:67:D2:D3:24:1C:24:A3:D1:D8:CA:BC`.
Play shows this fingerprint as the upload key, so you can check which key is which.

**Back up the key now.** Copy both files in `.luaw-signing` to a password manager, or to two separate safe places, not only on this computer. Anyone with both files can upload versions of LUAW, so never put them in the repository, a chat or an email.

**Building on another computer:** copy the two files there. Then edit `key.properties` so that `storeFile` is the key's path on that computer, using forward slashes, and put it at `android/key.properties`.

### Building for Play

```sh
flutter build appbundle --release \
  --dart-define=API_BASE_URL=https://<domain>/api/v1 \
  --dart-define=FIREBASE_API_KEY=... (the Firebase settings above)
```

Upload `build/app/outputs/bundle/release/app-release.aab` in the Play Console. Before each upload, raise `version` in `pubspec.yaml`:

- **The number after `+`:** it must be higher for every upload, for example `1.0.1+2`.
- **The part before `+`:** this is the version people see.

The first time, Play Console asks you to set up the app:

1. **Create the app:** package `com.luaw.luaw`.
2. **App signing:** accept Play App Signing, so Google makes the app signing key.
3. **First upload:** upload the bundle to a testing track first. Internal testing reaches up to 100 named testers within minutes.

Without `android/key.properties`, a release build stops with "No upload key". Debug and profile builds don't need the key.

## Layout

```
lib/
├── core/
│   ├── api/          # Dio client for the NestJS API, token refresh
│   ├── auth/         # session, PIN unlock
│   ├── config/       # environments, flavours
│   ├── display/      # full brightness while a QR code shows
│   ├── files/        # the share sheet, for statement PDFs
│   ├── photos/       # camera photos for registrations and sign-ups
│   ├── push/         # Firebase Cloud Messaging, off without a project
│   ├── scanning/     # the camera reading a saver's QR code
│   ├── storage/      # Drift (SQLite) database and the offline sync queue
│   ├── theme/        # normal and compact (POS terminal) layouts
│   └── utils/        # format.dart: commas in every number (amounts are strings from the API)
├── features/
│   ├── auth/         # login, sign up, forgot password, PIN
│   ├── saver/        # home, history, statements, withdraw request,
│   │                 # messages, my card, profile (saver_api.dart: their API calls)
│   └── agent/        # today's list, search / scan, register saver,
│                     # record collection, receipt, sync queue,
│                     # cash in hand, end of day, map
└── services/
    ├── pos/          # ONE interface for terminal hardware (scanner, kiosk;
    │                 # printer when printing returns). One implementation
    │                 # per brand, e.g. sunmi/. Choosing a brand only
    │                 # changes this folder.
    ├── nfc/          # NFC savings cards (nfc_manager), deferred
    ├── location/     # GPS for every collection and registration (geolocator)
    ├── sync/         # pushes queued records (POST /sync, see docs/api.md "Offline sync");
    │                 # downloads savers for offline use (GET /sync/savers)
    └── push/         # FCM
```

## Numbers

Every number on screen and in messages separates thousands with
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
drift (SQLite), geolocator, uuid, image_picker, share_plus, firebase_core,
firebase_messaging, qr_flutter, mobile_scanner, screen_brightness.
Deferred: nfc_manager (NFC cards). Paused with receipt printing:
esc_pos_utils / blue_thermal_printer.
