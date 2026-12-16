# AGENTS.md

DC Power Modeler plans quarterly capacity, power and costs across sites.
Use the [guide index](docs/README.md) for current instructions and historical
records. The V15 workbook contract is not a software release number.

## Development

- Follow [Installation](docs/INSTALL.md) for `npm ci`, `DATABASE_URL`,
  `npx prisma generate` and `npx prisma migrate deploy`. Verify the target
  before writes. Never reset a working database. Seeding replaces named
  scenarios and updates shared hardware; it is not an upgrade.
- `npm run dev` starts the browser app; `npm run electron:dev` uses the
  development database too. For packaged builds and data, use
  [PORTABILITY.md](PORTABILITY.md). Docker startup unconditionally seeds.
- Run `npm run lint`, `npx tsc --noEmit`, `npm test` and `npm run build`
  as appropriate. `npm run test:watch` runs Vitest interactively. See
  [Developer guide](docs/DEVELOPER_GUIDE.md) for test and migration scope.

## Project conventions

- Next.js App Router pages in `app/` fetch through `lib/services/data.ts`.
  Use `lib/db.ts`'s Prisma singleton. Never import a server component into
  a client component. Mark interactive React components `"use client"`.
- Use strict TypeScript, explicit action parameter types, inline component
  props interfaces and generated Prisma types. Regenerate after schema
  changes. `@/` resolves from the repository root in TypeScript and Vitest.
- Reuse shadcn/ui primitives in `components/ui/`, Tailwind v4 `@theme` and
  CSS variables in `app/globals.css`. Preserve responsive navigation.
  Follow existing form patterns (FormData or React Hook Form where used);
  validate server inputs with Zod in `lib/schemas.ts`.
- Mutate via server actions, not client database access or new API routes.
  Use `"use server"` in public modules, typed `ActionResult` responses,
  Prisma transactions for dependent writes and path revalidation after
  mutations. Keep `lib/actions/shared.ts` private.
- Keep `lib/engine/` free of I/O and mutations of caller data. Test calculations
  directly and isolate Prisma and Next cache dependencies in action unit tests.
  Map stored inputs through `lib/services/projection.ts`, not ad hoc UI formulas.

## Server Actions Reference

Public surface of [lib/actions/index.ts](lib/actions/index.ts). Inputs and
return types live in the linked modules and [schemas](lib/schemas.ts).

| Action | Contract |
| --- | --- |
| `createScenario(formData)` | Create with Site 1 or clone via `cloneFromId`; redirect to detail |
| `updateScenario(id, input)` | Edit metadata and synchronize profiles/rates on horizon change |
| `deleteScenario(id)` | Delete scenario and owned records; no baseline lock |
| `deleteScenarios(ids)` | Bulk delete and return `deletedCount` |
| `updateScenarioAssumptions(scenarioId, input)` | Update assumptions; report regenerated and preserved rate schedules |
| `createSite(scenarioId, input)` | Initialize profiles and resolved prices |
| `updateSite(siteId, input)` | Edit defaults, propagate matching profile values and report rate regeneration |
| `deleteSite(siteId)` | Cascade to deployments, activities, profiles and rates |
| `updateSiteProfile(siteId, rows)` | Upsert supplied quarters, keeping omitted fields on existing rows |
| `updateSiteRates(siteId, input)` | Replace horizon prices from initial rate and optional events |
| `addLineItem(siteId, input)` | Create a planned deployment with optional activity mask |
| `updateLineItem(id, input)` | Patch plan; supplied `activeQuarters` replaces the mask |
| `deleteLineItem(id)` | Remove deployment, actuals and activity rows |
| `updateActuals(id, input)` | Record or clear actual dates, count and variance notes only |
| `createCatalogItem(input)` | Add uniquely named shared hardware |
| `updateCatalogItem(id, input)` | Edit a definition across all referencing scenarios |
| `deleteCatalogItems(ids)` | Delete unused items; inspect `deletedIds` and `failed` |
| `applyWhatIf(scenarioId, changes)` | Persist validated changes atomically in the target scenario |
| `exportScenario(scenarioId)` | Return one configuration and referenced catalog items |
| `exportAllScenarios()` | Return all scenarios and the full catalog |

## Model invariants

Use `YYYYQN` (`2026Q3`), inclusive ends and each scenario's own horizon.
Nonempty activity masks override ranges. Project planned servers, not actuals
or rounded blocks. Preserve workbook exceptions as data. Cost overhead is
an increment, not a power multiplier. Do not inflate resolved rates again.
Use [Architecture](docs/ARCHITECTURE.md) for units and defaults and
[MODEL_SPEC.md](docs/MODEL_SPEC.md) for workbook parity.

<!-- OPENWIKI:START -->

## OpenWiki

This repository uses OpenWiki for recurring code documentation. Start with `openwiki/quickstart.md`, then follow its links to architecture, workflows, domain concepts, operations, integrations, testing guidance, and source maps.

OpenWiki doc updates run locally via a scheduled Hermes cron job (not GitHub Actions). Docs are refreshed only when the repo has code changes since the last update. Do not hand-edit generated OpenWiki pages unless explicitly asked; prefer updating source code/docs and letting OpenWiki regenerate.

<!-- OPENWIKI:END -->
