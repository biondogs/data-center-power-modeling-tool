# Architecture and calculation boundaries

## From storage to a report

1. Server pages use [data.ts](../lib/services/data.ts) and the shared
   [Prisma client](../lib/db.ts). `scenarioDetailsInclude` loads assumptions,
   sites, profiles, rates and deployments with their catalog entries and
   activity quarters.
2. [projection.ts](../lib/services/projection.ts) maps planned fields to
   `SiteInput`. `projectScenario` uses the scenario's own inclusive dates,
   keys site series by ID and sums aligned quarters before computing peaks.
   The total rate is weighted by adjusted MW, or the arithmetic mean when
   total adjusted MW is zero. No sites yields an empty series.
3. Dashboard and comparison use compact totals; scenario detail also receives
   site series and editable records. Client editors call [server actions](../lib/actions/index.ts).
   Successful mutations invalidate affected views. Projections are derived,
   not stored; `actual*` fields and variance notes stay outside the forecast.

## Ownership and persistence

The [eight models](../prisma/schema.prisma) form two ownership boundaries:

```text
Scenario ─┬─ Assumption (key per scenario)
          └─ Site ─┬─ SiteQuarterProfile
                   ├─ SiteQuarterRate
                   └─ LineItem ── LineItemActivity
                          └── references global CatalogItem
```

Deletion cascades down the scenario tree, never into the catalog. A clone
copies owned records and source metadata with new identities, retaining
catalog references. Source version and SHA identify the import, not a frozen
snapshot. Profile and rate rows are keyed by site and quarter; activities
by line and quarter. The database stores resolved prices, not rate events.

## Quarterly calculations

[Projector](../lib/engine/projector.ts) resolves a nonempty activity set
before considering bounds. Without a set, a null start is inactive; a null
end is open. Fractional server counts are not rounded to blocks.

| Quantity | Rule |
| --- | --- |
| Active line MW | Whole-line override or `quantity × powerKw / 1000` |
| Active capacity | `(capacityOverride ?? quantity × capacityVal) × capacityWeight`; missing catalog capacity contributes zero |
| Capex ($) | `quantity × cost × capexWeight` per activation, shifted earlier by the purchase lead |

Only activations and bookings inside the modeled window contribute capex.
With lead 1, equipment already active in the opening quarter has no initial
purchase in the report. Reactivation after a gap can trigger another purchase.
Reporting weights default to one and never scale MW. GPU counts, CPU cores
and combined disk PB are stocks; Hdisk and Sdisk also have separate subtotals.

[Aggregator](../lib/engine/aggregator.ts) sums active MW once. Raw IT,
`totalItPowerMw` and `usedPowerMw` represent that same load. Legacy IT is
profile context, not an addend. A non-null adjusted override wins even at zero.

```text
adjusted MW = adjustedMwOverride ?? (raw IT − active utility-exempt MW)
utility $   = adjusted MW × 1000 × resolved $/kWh × 2190 × (1 + cooling_overhead)
facility MW = raw IT + mechanical MW (missing mechanical = 0)
available   = IT limit − legacy IT
headroom    = IT limit − raw IT
```

The quarter uses `24 × 365 / 4` hours. Do not apply inflation twice or add
mechanical demand to the bill. In V15, Mt.Wash row 51 is exempt only while
active, Bloomberg has a zero adjusted override, and BayView row 63 has
double reporting weights but contributes power once. These are imported
inputs, not site-name conditionals. The [workbook contract](MODEL_SPEC.md)
uses thousands for both `utilityK` and the misleading `capexM`; divide
engine dollars by 1,000 for either comparison.

[CapacityAnalyzer](../lib/engine/capacity.ts) compares IT with the quarterly
limit, not with available MW. Positive electrical and rack limits enable
those checks. Electrical demand includes equipment, mechanical and baseline
electrical load. If either cooling limit is positive, both circuits are
checked separately with their baselines. Constraints report utilization;
they do not reject deployments.

## Schedule edits

[Schedule builders](../lib/engine/schedule.ts) supply defaults when a series
is empty. A nonempty series must cover every modeled quarter or aggregation
throws. Profiles can outlast the horizon (V15 through `2030Q1`); these extra
rows do not extend the workbook's 20 modeled quarters.

- Automatic rates start at the initial price and step each subsequent Q3.
  Scenario inflation takes precedence over site inflation. Explicit events
  replace automatic escalation: `set` assigns a price, `multiply` applies a
  factor, and an empty event list yields a flat schedule.
- [Shared write logic](../lib/actions/shared.ts) recognizes automatic schedules
  by contiguous quarters and agreement with prior calculated prices, not a
  stored flag. Initial-rate or effective inflation edits regenerate only
  matching schedules. `updateSiteRates` replaces the entire resolved series.
- Changing site IT, legacy or mechanical defaults updates only profile values
  equal to the old default. `updateSiteProfile` upserts supplied quarters.
  Horizon edits retain existing profiles and fill missing ones from the
  nearest earlier row, otherwise a later row, otherwise site defaults.
  Rates are trimmed to the horizon; earlier extensions copy the first rate,
  later ones continue automatic steps or carry the last custom rate. The
  site's initial price follows the new first quarter. Lines are not clipped
  in storage.
