# Developer guide

Follow [Installation](INSTALL.md) for a local database. Use a disposable
copy for mutation tests. See [Architecture](ARCHITECTURE.md) for the model
and [AGENTS.md](../AGENTS.md) for the public action signatures.

## Change the right layer

- **Reads:** keep Prisma access in `lib/services/data.ts`. Update the shared
  include and `toSiteInput` in `lib/services/projection.ts` together. Keep
  that mapping free of runtime database imports; clients also use the types.
- **Writes:** define input validation in `lib/schemas.ts`, implement a typed
  async action in the appropriate `"use server"` module under `lib/actions/`,
  then export through `index.ts`. Keep `shared.ts` internal. Reuse its
  transaction helpers for rules common to normal edits and what-if batches.
- **Responses:** handle `ActionResult` by checking `success`, then `data`
  or `error` and optional dotted `fieldErrors`. `createScenario` takes
  `FormData` and redirects on success, outside the database catch block.
  Other edits use IDs and typed inputs. Catalog bulk deletion may succeed
  with per-item failures; inspect `data.failed`.
- **Refresh:** after a successful write, `revalidateScenario` covers dashboard,
  list, comparison and detail. `revalidateCatalog` covers catalog and the
  root layout because hardware is shared. Exports are reads: format `2.0`
  includes inputs and actuals, not migration history or a restore endpoint.
- **UI:** server pages supply data to interactive client components. Keep
  validation feedback and pending state visible. Use `components/ui/` and
  the theme in `app/globals.css`. Do not duplicate calculation logic in charts.

## Contracts worth testing

| Action input | Stored key | Default and range |
| --- | --- | --- |
| `coolingOverhead` | `cooling_overhead` | 0.20; fraction 0–1, cost only |
| `inflationRate` | `inflation_rate` | 0.10; fraction 0–1, automatic prices |
| `purchaseLeadQuarters` | `purchase_lead_quarters` | 1; integer 0–8 |

The UI converts percentages to fractions. Blank creation sets all three
and `2024Q1`–`2028Q4` explicitly; the schema alone defaults the end to
`2026Q4`. The fixture seed writes only cooling and inflation; the projector
defaults the lead to one. Do not infer missing assumptions from the UI alone.

For line edits, omitting `activeQuarters` preserves the mask, supplying an
array replaces it, and `[]` restores range semantics. Planned quantities
must be positive on input; the imported zero row is not a new-line default.
Actual counts are nullable nonnegative integers. Preserve zero overrides.

`WhatIfEngine.applyChanges` computes on copies. When changing a scalar in a
preview, account for authoritative profile and rate rows. The dialog mirrors
IT-limit propagation and automatic inflation before computing impact.
`applyWhatIf` validates the original changes, checks site and line membership,
and writes in order in one transaction. Test cancellation, rollback on a bad
later change and agreement between preview and the reloaded plan.

## Verify a change

```sh
npm run lint
npx tsc --noEmit
npm test
npm run build
```

Use `npm run test:watch` for iteration. Vitest defaults to Node with `@/`
mapped to the repository root. Pair engine changes with focused tests for
quarter boundaries, gaps, zero limits, overrides or price steps. Exercise
validation, persistence and revalidation in action tests. For visible
changes, open the affected page and verify saved state after a reload.

`lib/engine/golden.test.ts` compares each site and total across all 20
quarters against cached workbook outputs. `seed-parity.test.ts` checks
`buildV15` mapping and endpoint quarters, not an installed database.
See [Model specification](MODEL_SPEC.md) for independent workbook verification.
Do not rewrite expected values to accommodate a regression.

## Schema and desktop changes

Create new migrations with `npx prisma migrate dev` only against a disposable
development database. Stop if prompted to reset. Regenerate types with
`npx prisma generate`. Test fresh and upgraded copies using both migration
paths in [Upgrade](UPGRADE.md); do not edit previously applied SQL.

`npm run build:standalone` generates the client, builds against a temporary
migrated database, stages assets, migrations and engines, then bundles the
seed and fixture. `scripts/packaging/after-pack.mjs` copies the server and
seed into resources and filters engines by platform. `electron/main.mjs`
starts the packaged server on loopback and waits for readiness. Development
mode bypasses this startup path. Follow [PORTABILITY.md](../PORTABILITY.md)
for package targets and launch checks; compilation alone is not desktop QA.
