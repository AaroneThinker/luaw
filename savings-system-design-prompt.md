# Savings Management System design prompt

Latest version: field collection by Admin / Collectors (cash only), smart POS terminals, web saver portal.

```
You are a senior solutions architect and UI/UX designer. Design a complete
Savings Management System made of two connected parts:

1. A WEB APPLICATION (backend API + one role-based React web app) – the
   single source of truth. The web app serves both the admin portal for
   Super Admins and Admins, and a self-service saver portal where savers
   can view their own savings from any browser.
2. A MOBILE APPLICATION (Android & iOS) – one role-based app used by:
   - Users (savers), to view and manage their own savings, and
   - Admins / Collectors, who move around in the field to collect money
     from users and register them on the spot.
   The mobile app fetches all data from the web application's API and
   receives push notifications from it. The Admin / Collector app must
   also run on Android smart POS payment terminals (e.g. Sunmi, PAX,
   Telpo, Nexgo) as well as ordinary phones.

=== BUSINESS CONTEXT ===
The system helps a Super Admin and Admins collect and manage people's
savings. Admins travel to users in the field, collect cash savings and
record them immediately on their mobile devices or smart POS terminals.
The saver gets a digital receipt on the spot (push notification, in-app
message and SMS); printed receipts are paused for now, and the record is
kept on both the saver's and the Admin's side. Savers never send money
to the administrator themselves: every saving is hand-picked in cash by an
Admin / Collector, who enters the amount picked up. When a collection is
recorded, the user's account balance is updated to the new current
amount and the user is notified on their phone straight away.

=== USER ROLES & PERMISSIONS ===
1. Super Admin (web portal, optionally mobile)
   - Full control of the system.
   - Creates, edits, suspends and deletes Admin accounts; registers and
     deactivates Admin devices.
   - Manages supported currencies and the administrator's bank accounts
     per currency where Admins bank the cash they collect.
   - Registers users (savers) and records their savings – same as an Admin.
   - Approves/reverses any collection or withdrawal, including
     those entered by Admins.
   - Reviews and reconciles each Admin's daily cash collections.
   - Views all reports, all users' accounts and the full audit log.
   - Manages system settings (notification templates, password policy,
     lockout rules, collection limits, statement settings).

2. Admin / Collector (mobile app in the field + web portal)
   - Uses the mobile app in the field, on a phone or an Android smart POS
     terminal, to visit users, collect cash savings and register new users
     on the spot.
   - Registers users (savers) and creates their savings accounts in one or
     more currencies, from the mobile app or the web portal.
   - Hand-picks cash savings from each saver and enters the amount
     picked up at the point of collection, with currency, date/time and
     GPS location. Collections are cash only in the MVP.
   - Approves or rejects users who self-registered from the mobile app.
   - Processes withdrawal requests.
   - Views any user's balances and transaction history.
   - Submits end-of-day cash collection summaries for reconciliation.
   - Cannot manage Admin accounts, currencies or system settings, and
     cannot delete transactions (only request a reversal, which the
     Super Admin approves).

3. User / Saver (mobile app and the web saver portal)
   - Registers themselves or is registered by an Admin/Super Admin.
   - Logs in with username + password OR email + password.
   - Views savings balances per currency and full transaction history.
   - Submits withdrawal requests. Savers do not send money or submit
     deposits themselves; all savings are collected by Admins.
   - Downloads statements (PDF) and receives push notifications whenever
     their savings are updated.
   - Can log in to the web saver portal with the same account to see
     their balances, transaction history, statements and notifications.
   - Can only see their own information (enforced by the API, not just
     the app screens).

Include a role–permission matrix (table of features vs. Super Admin,
Admin, User) in the design.

=== FUNCTIONAL REQUIREMENTS ===
1. Registration
   - Super Admin/Admin can register users from the web portal or, in the
     field, from the mobile app.
   - Users can self-register from the mobile app; self-registrations stay
     "Pending" until an Admin or Super Admin approves them.
   - Capture: full name, phone number, email (optional), username,
     national ID/NIN (optional), photo, next of kin, preferred currency.
   - Phone number verified with an SMS OTP.

2. Authentication
   - Login with EITHER username + password OR email address + password.
   - Passwords hashed (bcrypt/Argon2); JWT access + refresh tokens for the API.
   - Forgot password via email or SMS OTP.
   - PIN / fingerprint / Face ID login on mobile after first login
     (mandatory for Admins).
   - Account lockout after repeated failed attempts.

3. Multi-currency accounts
   - Each user can hold balances in one or more currencies (e.g. UGX, USD,
     KES, EUR), selected at registration or added later.
   - Each currency is a separate wallet/balance; no silent conversion.
   - Super Admin manages the list of supported currencies.
   - Each Admin's cash in hand and the administrator's bank accounts are
     also tracked per currency.

4. How savings come in
   - All savings are collected by Admins / Collectors, in person on a
     phone or a smart POS terminal (see sections 9 and 10). There are no
     remote deposits: savers never transfer money to the administrator
     and there is no deposit-notice or deposit-approval flow.
   - Each collection immediately updates the saver's balance and sends
     a push notification/SMS ("UGX 50,000 received. New balance:
     UGX 350,000. Receipt no. R-10234").
   - Phase 2: card payments on the smart POS terminals as another way
     for a saver to pay the Admin at the point of collection.

5. Withdrawals
   - User requests a withdrawal from the app; Admin/Super Admin approves and
     records the payout; balance and notification update accordingly.

6. Notifications
   - Push notifications via Firebase Cloud Messaging (FCM), triggered by the
     backend: collection recorded, collection reversed, withdrawal
     processed, account approved, announcements from the administrator.
   - SMS for collection receipts and OTPs (users may not have data).
   - In-app notification inbox (mobile app and web saver portal);
     optional email.

7. Reports & statements
   - User: transaction history, monthly statement (PDF download) per currency.
   - Admin: own collections by day, cash in hand.
   - Super Admin: total savings per currency, collections per Admin,
     collections/withdrawals by date range, reconciliation differences,
     list of users, pending approvals, map of collections, audit log.

8. Security & audit
   - Every balance change is a ledger entry (never overwrite balances directly;
     balance = sum of approved transactions).
   - Corrections are made with reversal entries approved by the Super Admin;
     no transaction is ever deleted.
   - Full audit trail: who did what, when, on which device and where (GPS).
   - HTTPS everywhere, role-based access control, input validation.

9. Field Collection (Admin mobile app)
   - Role-based mobile app: Admins see field-collection screens; Users see
     only their own savings.
   - Register new users in the field: capture details, photo, national ID
     photo and phone number; verify the phone number with an SMS OTP.
   - Search for users by name, phone number or account number, or by
     scanning the QR code the saver shows on their own phone ("My card"
     in the mobile app and saver portal: a random code, with their name
     and customer number). The code only identifies the saver; it moves
     no money. Savers without a smartphone are found by search. NFC
     savings cards are deferred.
   - Record a cash collection: select the user and currency, enter the
     amount, and confirm.
   - Saver confirmation: the user instantly receives a push notification
     and/or SMS with the amount, new balance and receipt number, so every
     collection is confirmed by the saver.
   - Receipts: digital only for now: the saver gets the receipt by push
     notification, in-app message and SMS, and the Admin sees it on the
     device and in the web portal. No paper is printed. Printing (on a
     smart POS terminal's built-in printer, or a Bluetooth thermal printer
     on a phone) is paused and may return in a later phase; see section
     10.
   - Offline mode: collections and registrations are saved on the device
     when there is no network and synced automatically when connection
     returns. Each record has a unique ID so it is never saved twice
     (idempotent sync). Offline records show as "Pending sync".
   - Location & time: record GPS coordinates and timestamp for every
     collection and registration.
   - Cash reconciliation: each Admin has a "cash in hand" balance per
     currency. Collections increase it; handing over or banking the cash
     (with deposit slip/reference) reduces it. Super Admin reviews daily
     summaries per Admin and flags differences.
   - No assignments: every Admin can serve every saver and route; there
     is no assigning of users, areas or routes to Admins. Admins see
     their own daily collection list.
   - Device security: Admin accounts are linked to registered devices;
     PIN/biometric to open the app; auto-logout after inactivity;
     Super Admin can remotely deactivate a lost device.
   - Limits: configurable maximum collection amount per transaction and
     per day per Admin; amounts above the limit need Super Admin approval.

10. Smart POS Terminal Support (Admin / Collector app)
   - The Admin / Collector app installs and runs on Android smart POS
     terminals. Design for one chosen terminal brand first
     ([chosen brand, e.g. Sunmi]), keeping the hardware code behind an
     interface so other brands (PAX, Telpo, Nexgo) can be added later.
   - Receipt printing (PAUSED: receipts are digital only for now; kept
     here for when printing returns): use the terminal's built-in thermal
     printer through the vendor's printer SDK (wrapped in a small Flutter
     plugin) instead of a Bluetooth printer. Receipt layout fits 58 mm
     paper: logo, receipt number, saver name and account number, amount
     and currency, new balance, date/time, Admin name, and a QR code for
     verification.
     Support reprinting a receipt and handle "out of paper" errors.
   - Compact layout: field-collection screens use a compact layout for
     small terminal screens (about 5–6 inches), with large touch targets,
     a numeric keypad for amounts, few fields per screen and high-contrast
     text that is readable outdoors.
   - Built-in scanner: use the terminal's hardware barcode/QR scanner (or
     the camera) to read the QR code on the saver's phone. NFC (DEFERRED):
     the terminal's NFC reader would identify savers from NFC savings
     cards, which Admins would issue and link during field registration.
   - Kiosk / lock mode: the terminal can be locked to run only the savings
     app (Android lock task mode or the vendor's device-management tools),
     so Admins cannot use it for anything else. Terminals are registered
     as Admin devices and can be remotely deactivated like phones.
   - Card payments are out of scope for the MVP. Taking card payments on
     the terminal is a Phase 2 item and needs an agreement with a bank or
     payment processor and their certified payment app.

11. Web Saver Portal
   - Part of the same React web app as the admin portal, not a separate
     app. After login, role-based routes send savers to the saver portal
     and Super Admins/Admins to the admin portal.
   - Savers log in with the same credentials as the mobile app (username
     or email + password), with forgot-password and account lockout.
   - Saver pages: dashboard with balances per currency, transaction
     history with filters (date range, currency, type), statement
     download (PDF) per currency and month, notifications inbox, and
     profile (view details, change password).
   - Savers see only their own data: the API checks ownership on every
     request, and saver routes never load admin pages or data.
   - Read-only for money in the first release: withdrawal requests stay
     in the mobile app (can be added to the web portal later).
   - Responsive layout that works well on phone browsers as well as
     desktops.

=== TECHNICAL STACK ===
- Backend & API: NestJS (Node.js, TypeScript)
  - REST API with modular structure (Auth, Users, Savers, Currencies,
    Accounts, Transactions, Collections, CashHandovers,
    Withdrawals, Devices, Sync, Notifications, Reports,
    AuditLogs modules)
  - ORM: Prisma (or TypeORM) for MySQL, with migrations and seed data
  - Authentication: Passport.js + JWT (access & refresh tokens),
    bcrypt password hashing, role-based guards
  - Validation: class-validator / class-transformer DTOs
  - Database transactions for every balance-changing operation
  - Idempotency keys on collection/sync endpoints to prevent duplicates
  - Scheduled jobs & queues: @nestjs/schedule and BullMQ (Redis) for
    notifications, SMS, statements and reports
  - API documentation: Swagger / OpenAPI (@nestjs/swagger)
- Web app (frontend): React (TypeScript) with Vite – one app with the
  admin portal (Super Admin, Admin) and the saver portal (User)
  - Styling: Tailwind CSS (responsive, clean dashboard design)
  - UI components: shadcn/ui or Headless UI
  - Data fetching: TanStack Query (React Query) + Axios
  - Forms & validation: React Hook Form + Zod
  - Charts for dashboards: Recharts; maps: Leaflet (collection locations)
  - Routing: React Router with protected, role-based routes (/admin/*
    for Super Admin and Admin, /saver/* for savers)
- Database: MySQL 8 (InnoDB, utf8mb4; DECIMAL(18,2) for all money fields,
  never FLOAT)
- Mobile app: Flutter (single role-based codebase for Android & iOS),
  consuming the NestJS REST API
  - Offline storage: Drift (SQLite) for local data and the sync queue
  - Location: geolocator package; QR scanning: mobile_scanner
  - Bluetooth thermal printing: esc_pos / blue_thermal_printer packages
    (phones); paused with receipt printing
  - Smart POS terminals: a Flutter plugin (platform channels) wrapping the
    chosen vendor's SDK for the built-in scanner (and the printer, when
    printing returns); NFC via nfc_manager (deferred); kiosk mode via
    Android lock task mode or the vendor's device-management tools
  - Responsive layouts with a compact variant for small terminal screens
  - Secure storage for tokens: flutter_secure_storage; biometrics: local_auth
- Push notifications: Firebase Cloud Messaging (FCM), sent from NestJS via
  firebase-admin SDK
- SMS gateway (e.g. Africa's Talking) for OTPs and receipts
- File storage: local disk or S3-compatible storage for photos, ID images,
  receipt photos and PDF statements
- Deployment: Ubuntu server with Nginx reverse proxy, PM2 or Docker,
  SSL via Let's Encrypt

Use a monorepo with backend/, web/, mobile/ and docs/ folders,
organised by feature module in each.

=== DELIVERABLES ===
1. System architecture diagram (web app with admin and saver portals,
   API, database, mobile, smart POS terminals, FCM, SMS gateway, offline
   sync, and the Phase 2 card payment processor).
2. Use-case diagram, role–permission matrix (covering mobile app, admin
   portal and saver portal) and user stories for each role.
3. Database design: ERD plus table definitions (Users, Roles, Savers,
   Currencies, Accounts/Wallets, Transactions, Collections,
   CashHandovers, WithdrawalRequests, Devices, SyncLogs, Notifications,
   DeviceTokens, AuditLogs) with keys, data
   types and relationships.
4. REST API specification: endpoints, methods, request/response JSON,
   authentication, error codes, and the offline sync endpoint design.
5. Workflow/sequence diagrams for: self-registration & approval, field
   registration, login, field cash collection (record → receipt → saver
   notification → cash in hand), offline collection and sync,
   withdrawal, end-of-day cash reconciliation.
6. UI/UX design:
   - Mobile screens (User): splash, login, register, dashboard (balances per
     currency), withdraw request, transaction history,
     statement, notifications, my card (QR code), profile/settings.
   - Mobile screens (Admin / Collector): login with PIN/biometric, today's
     collection list, search/scan user, register new user, record
     collection, receipt (on screen; printing paused), pending sync
     queue, cash in hand, end-of-day summary, map of today's collections.
   - Smart POS terminal variants of the Admin screens in a compact
     layout (plus the NFC card linking screen and the printed receipt
     layout, when those return).
   - Web saver portal screens: login, dashboard (balances per currency),
     transaction history, statements, notifications, my card (QR code),
     profile.
   - Web admin screens: dashboard, user management, pending approvals,
     collections, withdrawals, cash reconciliation per Admin,
     devices, currencies, reports, users & roles,
     audit log.
   - Describe layout, components and colour scheme for each screen.
7. Security design and non-functional requirements (performance,
   availability, offline operation, backup, scalability, fraud controls).
8. A phased implementation plan (MVP first on phones and the chosen smart
   POS terminal, then Phase 2: card payments on the terminals).

Present the output in clear numbered sections, with tables where useful.
```
