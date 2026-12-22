# mobile

One role-based Flutter app for Android and iOS:

- **Savers** see their own balances, history, statements and notifications, and
  send withdrawal requests. They never pay in through the app: all savings are
  cash collected by Admins.
- **Admins / Field Agents** collect cash in the field, register savers, print
  receipts and work offline. This side must also run on **Android smart POS
  terminals** (brand not chosen yet).

Not built yet; the folders below are the agreed layout. Run
`flutter create . --org com.luaw --project-name luaw --platforms android,ios` in this folder to add
the platform projects when work starts.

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

Key packages: drift, dio, flutter_secure_storage, local_auth, geolocator,
mobile_scanner, nfc_manager, esc_pos_utils / blue_thermal_printer,
firebase_messaging.
