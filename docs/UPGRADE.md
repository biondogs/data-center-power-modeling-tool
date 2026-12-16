# Upgrade and recovery

## Choose the right database

**Packaged desktop:** follow [PORTABILITY.md](../PORTABILITY.md) for data
folders, backups, transfers and install steps. Startup applies pending SQL
using `_app_migrations` and seeds only when `data.db` did not exist. An
empty scenario list in an existing file does not trigger seeding.

**Source checkout** (including `electron:dev`): use the Prisma-managed
database selected by `DATABASE_URL`. Do not swap files between these two
migration histories. For containers, read the [startup warning](INSTALL.md)
before any restart.

## Back up and upgrade a source checkout

1. Record the current code revision, database path and a known scenario,
   deployment and rate to check later. Quit all writers, including the dev
   server, desktop dev shell and database editors.
2. Copy the SQLite file (normally `prisma/dev.db`) and any adjacent
   `-wal`, `-shm` and `-journal` companions as one dated set outside the
   checkout. Preserve the configuration separately. Verify the copy before
   proceeding. CSV, printouts and JSON exports cannot restore a database.
3. Update the checkout. Confirm that `.env` and the shell still target the
   intended file. Rehearse the migration on an isolated copy first.
   From the repository root, with the intended database selected, run:

   ```sh
   npm ci
   npx prisma generate
   npx prisma migrate deploy
   npx prisma migrate status
   ```

4. Confirm there are no failed or pending migrations. Start `npm run dev`;
   check the saved scenario, its horizon, last active quarters, actuals,
   rates and assumptions. Review changed costs using the [model rules](ARCHITECTURE.md).
   **Do not seed or reset** to resolve a mismatch.

## What changes at V15

After [the initial schema](../prisma/migrations/20260318155928_init/migration.sql),
the [workbook migration](../prisma/migrations/20261216191535_workbook_model/migration.sql)
rebuilds catalog and deployment tables, permits fractional planned quantities
and unscheduled starts, and adds source metadata, overrides, weights,
exemptions, activity masks, profiles and rates.

- Valid old **planned** exclusive ends move back one quarter to become
  inclusive (`2026Q1` → `2025Q4`). Open ends and actual dates are not shifted.
- The [legacy quarter repair](../prisma/migrations/20261216212000_legacy_quarters/migration.sql)
  normalizes hyphenated and lowercase dates on plans, actuals and horizons.
  It shifts only planned ends missed by the workbook migration. For example,
  `2026-Q2` through exclusive `2026q4` becomes `2026Q2` through inclusive
  `2026Q3`. Already converted ends stay unchanged.
- Stored `cooling_overhead` values ≥ 1 lose 1 (`1.20` → `0.20`).
  Do not repeat either conversion manually.
- The migration does not import V15 scenarios or populate quarterly rows
  for old sites. Empty series use site defaults; check the resulting
  projections before editing schedules. Billing and purchase timing changed,
  so preserving dates does not guarantee identical dollar totals.

## If a source upgrade fails

Stop writers, retain the failed file set and migration diagnostics separately,
and check for an incorrect path or unexpected migration history. For rollback,
use the matching previous code and dependencies and restore the **entire**
pre-upgrade set into a clean location. Point `DATABASE_URL` there and check
the recorded scenario before resuming work. Never mix old and new sidecars
or run older code against an upgraded file. Restoring replaces later edits;
it does not merge them.
