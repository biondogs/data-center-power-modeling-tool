---
type: Documentation
title: Data Model
description: Prisma schema for the data center power modeling tool. Eight models (CatalogItem, Scenario, Site, LineItem, LineItemActivity, SiteQuarterProfile, SiteQuarterRate, Assumption) with workbook V15 fields, entity relationships, and engine calculation formulas.
resource: /prisma/schema.prisma
tags: [data-model, prisma, schema, calculations, v15]
---

# Data Model

The application uses **Prisma 6** with an **SQLite** database (`prisma/dev.db`). The schema defines eight models that represent the planning domain, shaped by the workbook V15 contract (see `docs/MODEL_SPEC.md` for the workbook rules the storage mirrors).

## Entity-Relationship Diagram

```
Scenario
 ├── [Site] ──┬── [LineItem] ──→ CatalogItem
 │            │        └── [LineItemActivity]   (per-quarter activity mask)
 │            ├── [SiteQuarterProfile]          (per-quarter capacity/legacy loads)
 │            └── [SiteQuarterRate]             (per-quarter electricity rate)
 └── [Assumption]
```

A **Scenario** is a top-level planning container. It contains one or more **Site** records (data center locations). Each Site has **LineItem** records (hardware deployment schedules) that reference **CatalogItem** definitions, optional **LineItemActivity** rows (an explicit set of active quarters), and per-quarter **SiteQuarterProfile** / **SiteQuarterRate** rows that materialize capacity, legacy loads, and electricity prices. Scenarios also carry **Assumption** records for scenario-wide parameters.

These models implement the [core concepts](quickstart.md) of scenarios, sites, line items, and quarterly granularity described in the quickstart.

## Models

### `CatalogItem`

Global hardware catalog — the shared dictionary of equipment types.

| Field | Purpose |
|---|---|
| `category` | GPU, CPU, Storage types (incl. `Hdisk`/`Sdisk`), Network |
| `powerKw` | Per-server power draw (kW) |
| `cost` | Capital cost per server |
| `serversPerBlock` | Servers per deployment block (default 1); fractional quantities are blocks |
| `capacityType` / `capacityVal` | Compute capacity metric (e.g., GPU, cores, PB) |
| `liquidCoolingCapacityKw` / `airCoolingCapacityKw` | Cooling resource requirements per unit |
| `rackSpaceU` | Rack space consumption (U) |
| `electricalCapacityKw` | Electrical infrastructure draw (falls back to `powerKw` when null) |

### `Scenario`

Top-level planning sandbox.

| Field | Purpose |
|---|---|
| `name` | Human-readable scenario name |
| `description` | Free-text notes |
| `horizonStart` / `horizonEnd` | Time window in `YYYYQ#` format (defaults `2024Q1`–`2026Q4`) |
| `isBase` | Flag marking the baseline/reference scenario |
| `sourceVersion` / `sourceSha256` | Workbook import provenance |

### `Site`

A data center location within a scenario. Site scalars act as defaults; per-quarter rows in `SiteQuarterProfile` / `SiteQuarterRate` override them when present.

| Field | Purpose |
|---|---|
| `name` | Site identifier, unique per scenario (e.g., BayView, Mt.Wash) |
| `totalItCapacityMw` | Total IT power capacity (MW) |
| `electricalCapacityMw` | Total electrical facility capacity (MW) |
| `liquidCoolingCapacityKw` / `airCoolingCapacityKw` | Cooling capacity |
| `totalRackSpaceU` / `usedRackSpaceU` | Available / baseline-used rack space |
| `electricityRatePerKwh` | Base electricity rate ($/kWh) |
| `inflationRate` | Annual rate increase used by the auto rate schedule |
| `baselineItPowerMw` / `baselineMechanicalMw` | Pre-existing legacy IT and mechanical load (MW) |
| `baselineLiquidCoolingKw` / `baselineAirCoolingKw` / `baselineElectricalKw` | Baseline resource consumption |

**Relationships**: has many `LineItem`, `SiteQuarterProfile`, `SiteQuarterRate`.

### `SiteQuarterProfile` / `SiteQuarterRate`

Composite-key (`siteId`, `quarter`) rows that materialize the site's quarterly plan, so a site's capacity, legacy load, mechanical load, `adjustedMwOverride`, and electricity rate can vary quarter to quarter instead of following site defaults. When a site has no rows, the engine derives series from site defaults via [`lib/engine/schedule.ts`](../lib/engine/schedule.ts) — the rate schedule escalates each Q3 by the inflation rate unless explicit rate events replace it entirely.

### `LineItem`

A hardware deployment schedule row.

| Field | Purpose |
|---|---|
| `startQuarter` / `endQuarter` | Active window in `YYYYQ#` format; `startQuarter` null means unscheduled, `endQuarter` is **inclusive** (changed from exclusive at V15) and null means indefinite |
| `quantity` | Units, fractional allowed (fractional blocks and servers) |
| `projectTag` / `sourceRow` | Project grouping label / workbook row order |
| `powerMwOverride` / `typeOverride` / `capacityOverride` | Per-line overrides of catalog-derived power, category, and capacity |
| `capexWeight` / `capacityWeight` | Multipliers applied to capex and capacity contributions (default 1) |
| `utilityExempt` | Excludes the line's power from the utility-billed adjusted power |
| `activities` → `LineItemActivity` | Nonempty per-quarter activity mask supersedes both quarter bounds |
| `actualStartQuarter` / `actualEndQuarter` / `actualQuantity` / `varianceNotes` | Actuals vs. planned variance tracking |

**Relationships**: belongs to `Site`, belongs to `CatalogItem`, has many `LineItemActivity`.

### `Assumption`

Scenario-wide key-value parameters. Defaults (documented in `prisma/schema.prisma` and mirrored by `ASSUMPTION_FALLBACKS` in `components/scenario/model.ts`): `cooling_overhead = 0.20`, `inflation_rate = 0.10`, `purchase_lead_quarters = 1`.

| Field | Purpose |
|---|---|
| `key` | Parameter name |
| `value` | Numeric value |

**Relationships**: belongs to `Scenario`. `cooling_overhead` stored ≥ 1 at V15 loses 1 (`1.20` → `0.20`) during the workbook migration — see `docs/UPGRADE.md`.

## Engine Calculation Formulas

The [engine modules](architecture/overview.md) compute projections from these models using the following formulas:

**Per-line-item, per-quarter** (Projector, `lib/engine/projector.ts`):
```
active   = activity mask if present, else startQuarter ≤ q ≤ endQuarter (inclusive)
powerMw  = powerMwOverride ?? quantity × catalogItem.powerKw / 1000
capex    = quantity × catalogItem.cost × capexWeight
           (booked `purchaseLeadQuarters` before the go-live quarter, default 1)
capacity = (capacityOverride ?? quantity × capacityVal) × capacityWeight
```

**Per-site, per-quarter** (Aggregator, `lib/engine/aggregator.ts`):
```
adjustedPowerMw = adjustedMwOverride ?? Σ powerMw − Σ utilityExempt powerMw
utilityCost     = adjustedPowerMw × 1000 × rate × (24 × 365 / 4) × (1 + cooling_overhead)
totalFacilityPowerMw = Σ powerMw + profile mechanicalLoadMw
```
Rates come from `SiteQuarterRate` rows when present, otherwise `buildRateSchedule`; profiles from `SiteQuarterProfile` rows, otherwise `buildProfile`.

**Constraint ratios** (CapacityAnalyzer, `lib/engine/capacity.ts`):
```
powerRatio = totalItPowerMw / totalItCapacityMw
electricalRatio = totalFacilityPowerMw / electricalCapacityMw
coolingRatio = mechanicalLoadKw / (liquidCoolingKw + airCoolingKw)
rackRatio = usedRackSpaceU / totalRackSpaceU
```

Status thresholds: `ok` (≤80%), `warning` (>80% and <100%), `critical` (≥100%).

## Source Files

| Evidence | Path |
|---|---|
| Prisma schema | `prisma/schema.prisma` |
| Database migrations | `prisma/migrations/` |
| Seed data | `prisma/seed.ts` |
| DB client | `lib/db.ts` |
| Server actions | `lib/actions/` |
| Projection service | `lib/services/projection.ts` |