# Installation

**Using a desktop package?** Follow [PORTABILITY.md](../PORTABILITY.md).
The packaged app manages its own database. The commands below are for a
source checkout only. For existing data, start with [Upgrade](UPGRADE.md).

## New local checkout

Use Node.js 24 with `npm` in a writable local folder. Install development
dependencies too: they include Prisma and its client. From the repository root:

```sh
npm ci
```

Copy `.env.example` to `.env` **only if `.env` does not exist**. Check the
effective `DATABASE_URL`, including any shell override. The example
`DATABASE_URL="file:./dev.db"` resolves relative to `prisma/schema.prisma`,
so the file is `prisma/dev.db`. Use a fresh file, not a desktop database.

```sh
npx prisma generate
npx prisma migrate deploy
```

This prepares the schema, not the examples. For a blank workspace skip
straight to startup. For sample data on a **new database only**, run
`npx prisma db seed`. Its configured runner invokes `npx tsx` and may need
network access. The input is `lib/engine/__fixtures__/workbook-v15.json`.

**Seeding is not a repair or upgrade.** It updates shared catalog items by
name and deletes and recreates every scenario matching either seed name,
including edits and actuals. Other scenarios can still change through the catalog.

| Seed scenario | What to expect |
| --- | --- |
| V15 Baseline | BayView, Mt.Wash and Bloomberg, 2024Q1–2028Q4; unscheduled rows stay inactive. |
| V15 + Planned (ARCH-2, Faculty) | The otherwise unscheduled rows run from 2027Q1 through 2028Q4. This is an alternative, not a workbook observation. |

## Start one development mode

- Browser: `npm run dev`, then open `http://localhost:3000` or the address printed by the server.
- Desktop shell: `npm run electron:dev` starts its own development server on
  `127.0.0.1:3210` by default (`DCPM_DEV_PORT` changes the port). It uses
  the same development database, not packaged first-run setup.

Open **Scenarios**. Expect an empty list without the seed or the two named
plans on a freshly seeded database. If tables are missing, stop the server
and verify the database path and migration status before changing data.
Continue with the [user guide](USER_GUIDE.md).

## Docker limitations

Treat `npm run docker:build` and `npm run docker:run` as experimental.
The latter calls `docker-compose up`. [Compose](../docker-compose.yml)
defines one app on port 3000 and a `db_data` volume at `/data` for
`/data/dev.db`, not a separate database service or Adminer.

**Do not attach valuable data.** [The entrypoint](../entrypoint.sh) runs
migrations and then seeds on **every** start, with no empty-database check.
The [runner](../Dockerfile) attempts client generation before copying the
schema, omits development dependencies and does not explicitly stage the
seed fixture. Check tooling, non-root volume permissions and the health
check's `curl` dependency before relying on it. The build context also
does not exclude local database files; use a clean, data-free checkout.
