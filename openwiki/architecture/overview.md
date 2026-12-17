---
type: Documentation
title: Architecture Overview
description: Next.js 16 data center power modeling app architecture. Covers routing, V15 engine modules and schedule fallbacks, ScenarioView decomposition, server-client data flow, and Electron desktop packaging.
resource: /app/
tags: [architecture, routing, engine, components, electron]
---

# Architecture Overview

## App Routing (Next.js App Router)

| Route | Server Page | Client Component | Purpose |
|---|---|---|---|
| `/` | `app/page.tsx` | `<DashboardView>` | Dashboard — scenario projections and catalog summary |
| `/catalog` | `app/catalog/page.tsx` | `<CatalogList>` | Hardware/equipment catalog browser |
| `/scenarios` | `app/scenarios/page.tsx` | `<ScenariosList>` | Scenario index |
| `/scenarios/[id]` | `app/scenarios/[id]/page.tsx` | `<ScenarioView>` | Single scenario detail (dynamic route) |
| `/scenarios/compare` | `app/scenarios/compare/page.tsx` | `<ScenarioComparisonClient>` | Side-by-side scenario comparison |

Shared layout (`app/layout.tsx`) provides an `<AppSidebar>` (responsive sidebar), Inter font, Tailwind CSS globals, and a max-7xl container.

## Engine Modules (`lib/engine/`)

The engine is a set of **pure, stateless utility classes and functions** with no framework dependencies, exported through `lib/engine/index.ts`. Projection happens in the `getScenarioWithProjection` service (`lib/services/projection.ts`), which maps stored Prisma rows to engine inputs via `toSiteInput()` and returns a `ScenarioProjection` (per-site and scenario-total quarterly series).

| Module | Responsibility |
|---|---|
| **Projector** (`projector.ts`) | Lowest-level calculation — one line item × one quarter. A nonempty `LineItemActivity` mask supersedes the start/end quarter range; `endQuarter` is inclusive. Applies `powerMwOverride`/`capacityOverride`/`typeOverride` and weights, and books capex `purchaseLeadQuarters` (default 1) before go-live. |
| **Schedule** (`schedule.ts`) | Derives per-quarter series when a site has no stored rows: `buildRateSchedule` (automatic Q3 inflation escalation, or explicit `set`/`multiply` rate events that replace escalation entirely) and `buildProfile` (constant capacity/legacy defaults). |
| **Aggregator** (`aggregator.ts`) | Core calculation — iterates all quarters per site, sums line-item power, tracks exempt power, rack/cooling/electrical consumption, and per-project breakdowns; computes utility cost from the materialized profile and rate with the cooling-overhead multiplier. Provides `calculateSummary()`. |
| **CapacityAnalyzer** (`capacity.ts`) | Constraint analysis — evaluates power, electrical, rack space, and liquid/air cooling constraints per quarter against profile values. Assigns `ok` / `warning` / `critical`. |
| **TimelineEngine** (`timeline.ts`) | Gantt-chart positioning — groups line items into lanes and converts quarters to CSS percentages (exported, largely superseded in the scenario UI by `ActivityTimeline` in `ScheduleReports.tsx`). |
| **ProjectAggregator** (`project.ts`) | Portfolio rollups by project tag, including `calculateProjectMetrics`. Used by the scenario Projects panel and `<ProjectPortfolioView>`. |
| **WhatIfEngine** (`whatif.ts`) | Ad-hoc simulation — applies mutations (add/modify/remove line items, change assumptions, modify sites) to cloned data, re-aggregates, computes delta impact vs. base. |
| **ScenarioComparison** (`comparison.ts`) | Two-scenario delta — quarter-by-quarter comparison of adjusted power, peak power delta, total capex/utility deltas. |
| **time.ts** | Quarter arithmetic — parse/generate `YYYYQ#` formats, range generation, offset calculations. |

**Execution order** in the projection service:

```
Projector.projectLineItem()  (per line item, per quarter; schedule fallbacks from schedule.ts)
    ↓
Aggregator.aggregateSite()  (per site: sums + profile/rate rows + costs)
    ↓
sumSiteProjections()  (scenario total; rate = adjusted-power-weighted mean)
CapacityAnalyzer / WhatIfEngine / ScenarioComparison  (per feature)
```

## ScenarioView Decomposition

`<ScenarioView>` (`components/scenario/ScenarioView.tsx`) is the master client component shell for the scenario detail page. It renders a **site selector** (each site plus a "Scenario total" tab) and a second-level panel bar. Panels are per-site `Deployments / Analysis / Report / Timeline / Settings`; the total view shows `Analysis / Report / Projects`.

| Concern | Sub-component | File |
|---|---|---|
| Header + What-If trigger | `<ScenarioHeader>` | `ScenarioHeader.tsx` |
| Site deployments + actuals/variance table | `<SitePlanEditor>` (embeds `<Actuals>`) | `SitePlanEditor.tsx`, `Actuals.tsx` |
| Quarterly power chart + capacity alerts | `<PowerChart>` | `PowerChart.tsx` |
| Quarterly report table (power, capacity, spending) | `<ReportTable>` | `ReportTable.tsx` |
| Activity timeline + project report | `<ActivityTimeline>`, `<ProjectReport>` | `ScheduleReports.tsx` |
| Site settings (profile/rate editors) | `<SiteSettingsEditor>` | `SiteSettingsEditor.tsx` |
| Dialog-based edit forms | `<Editor>`, `<Field>` | `Editor.tsx` |
| Presentation/capacity logic | `model.ts` | `model.ts` (+ `model.test.ts`) |
| Number/quarter formatting | `format.ts` | `format.ts` |
| What-If modal | `<WhatIfDialog>` | `components/whatif/WhatIfDialog.tsx` |

**State management** (all local, `useState`): selected site id and active panel. The server supplies the pre-computed `ScenarioProjection`; ScenarioView selects the per-site series (or totals) and passes it to children. Presentation helpers in `model.ts` (assumption fallbacks, capacity alerts/status, line schedule runs, sorting) and `format.ts` keep calculation logic out of the JSX.

**Writes** go through server actions re-exported from `lib/actions/index.ts` (`createSite`, `updateSite`, `deleteSite`, `updateActuals`, `applyWhatIf`, etc.; validation schemas live in `lib/schemas.ts`, shared transaction logic in the internal `lib/actions/shared.ts`).

**Other scenario sub-components**: `<CreateScenarioDialog>`, `<DeleteScenarioButton>`, `<ExportScenarioButton>`, `<ScenariosList>`, `<ComparisonTable>`, `<ScenarioSelector>`, `<ProjectPortfolioView>`, `<TimelineView>`.

## Data Flow

```
Prisma (SQLite)
    ↑
lib/services/data.ts + projection.ts (fetch + project)
    ├── Aggregator.aggregateSite()  ← core projection logic
    │     ├── Projector.projectLineItem()  ← per-item quarterly math
    │     └── schedule.ts  ← profile/rate fallbacks (Q3 escalation)
    ├── CapacityAnalyzer / WhatIfEngine / ScenarioComparison  ← features
    ↓
Server Pages (app/, incl. error/loading/not-found for /scenarios/[id])
    ↓
Client Components (UI + server-action writes)
    ├── DashboardView  ← home dashboard
    ├── ScenarioView  ← detail workspace shell
    ├── ScenarioComparisonClient  ← compare page
    ├── CatalogList  ← catalog
    └── ScenariosList  ← scenario index
    ↓ (writes)
lib/actions/ server actions → revalidateScenario / revalidateCatalog
```

Server pages/services handle all data fetching and projection. The client receives pre-computed projection arrays and manages only UI state (site/panel selection, modal toggles), submitting edits via typed server actions. The engine modules **[depend on the data model](../data-model.md)** — the Aggregator consumes `Site`, `LineItem`, `CatalogItem`, `Assumption`, and the per-quarter profile/rate rows to perform its calculations.

## Desktop Packaging (Electron)

`electron-builder.yml` packages the Next.js standalone server with an Electron shell. `electron/main.mjs` migrates/seeds the user's SQLite DB via `electron/migrate.mjs` (tracked with an `_app_migrations` table, separate from the Prisma migration history), spawns the standalone server on a free loopback port using Electron's bundled Node, and displays it. Build entry points: `npm run dist` / `dist:mac` / `dist:win` (see `PORTABILITY.md`; `scripts/packaging/` holds the build steps). All Electron/packaging modules are ES modules (`.mjs`).

Detailed architecture notes are also available in [`docs/ARCHITECTURE.md`](../../docs/ARCHITECTURE.md) and the workbook contract in [`docs/MODEL_SPEC.md`](../../docs/MODEL_SPEC.md).