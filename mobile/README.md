# mobile

One role-based Flutter app for Android and iOS:

- **Savers** see their own balances, history, statements and notifications, and
  send withdrawal requests. They never pay in through the app: all savings are
  cash collected by Admins.
- **Admins / Field Agents** collect cash in the field, register savers, print
  receipts and work offline. This side must also run on **Android smart POS
  terminals** (brand not chosen yet).

Not built yet; the folders below are the agreed layout. Run
`flutter create . --org com.luaw --platforms android,ios` in this folder to add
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
│   └── utils/        # money formatting (amounts are strings from the API)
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
    ├── sync/         # pushes queued records; each has an idempotency key
    └── push/         # FCM
```

Key packages: drift, dio, flutter_secure_storage, local_auth, geolocator,
mobile_scanner, nfc_manager, esc_pos_utils / blue_thermal_printer,
firebase_messaging.
