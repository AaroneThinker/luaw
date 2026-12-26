# LUAW

Group savings system that records all the saving details for each saver.
Super Admins and field Admins collect savings in cash in the field, every change goes into a ledger, and savers see their
balances and get notified on their phones.

| Folder | What | Status |
| --- | --- | --- |
| [backend/](backend/) | NestJS API, Prisma, MySQL 8 | Built |
| [web/](web/) | React + Vite + Tailwind web app: admin portal for Super Admins and Admins, self-service portal for savers | Built |
| [mobile/](mobile/) | Flutter app for savers and field agents (phones and smart POS terminals) | Built; release signing still to do |
| [docs/](docs/) | Architecture, data model, API | Kept up to date |
| [deploy/](deploy/) | Putting it on an Ubuntu server: Nginx, PM2, MySQL, HTTPS, nightly backups | Ready; no server yet |

## Run the backend locally

Needs Node.js 22+ and Docker.

```bash
docker compose up -d mysql          # MySQL 8 on localhost:3306
cd backend
cp .env.example .env                # then set JWT_ACCESS_SECRET and the seed password
npm install
npm run db:migrate                  # create the tables
npm run db:seed                     # currencies + first Super Admin
npm run start:dev                   # http://localhost:3000/api/v1
```

Swagger docs: http://localhost:3000/api/docs

See [docs/architecture.md](docs/architecture.md) for how the parts fit together.

## Put it on a server

Follow [deploy/README.md](deploy/README.md): one Ubuntu server, step by step,
from an empty machine to HTTPS and nightly backups.
