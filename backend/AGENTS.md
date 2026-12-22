# AGENTS.md

Read `README.md` in this folder first: it has the commands, the layout and the
rules for new code (ledger-only balances, money as Decimal/string, role guards,
audit logs inside the same transaction).

Notes on the stack:

- NestJS 12 and this project are ESM: relative imports end in `.js`, and
  `__dirname` doesn't exist (use `import.meta.dirname`). Docs index:
  https://docs.nestjs.com/llms.txt
- Tests run on Vitest: mocks are `vi.fn()`. Unit tests sit beside the code as
  `*.spec.ts`; e2e tests are in `test/` and need a migrated, seeded MySQL.
- Don't `vi.mock('bcrypt')`: on this Windows setup the mock sometimes
  doesn't reach the code under test, so the tests fail now and then. Use
  real bcrypt: make test hashes with `bcrypt.hashSync(value, 4)` and check
  stored ones with `bcrypt.compare`.
- Prisma 7 uses the `prisma-client` generator. The client is generated into
  `src/generated/prisma/` (git-ignored) and connects through
  `@prisma/adapter-mariadb`. Import from `../generated/prisma/client.js`.
  The CLI reads `prisma.config.ts`, not the schema, for the database URL.
