# API

Base URL: `/api/v1`. Interactive docs (Swagger) at `/api/docs` when not in
production.

## Conventions

- JSON in and out. Unknown fields in a request body are rejected (400).
- Money amounts are strings, with the currency's decimals (`"350000"` for UGX).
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
| GET | `/currencies` | any role | active currencies |
| POST | `/currencies` | Super Admin | add a currency |
| PATCH | `/currencies/:code` | Super Admin | edit or deactivate a currency |

## Next

Savers (registration, approval, OTP), collections and the offline `/sync`
endpoint, deposits, withdrawals, cash handovers, devices, notifications,
reports.
