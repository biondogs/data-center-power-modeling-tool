# Planning with DC Power Modeler

## Start a plan

1. In **Scenarios**, choose **Clone** beside a plan to test an alternative.
   This copies the horizon, assumptions, sites, profiles, rates, deployments
   and actuals. The **Baseline** label is not a lock: even a baseline can be
   edited or deleted. Deleting a scenario removes its sites and their records.
2. Or choose **New scenario**. Enter inclusive quarters like `2026Q3`
   (no hyphen). The default is `2024Q1` through `2028Q4`. Rename **Site 1**
   and set its IT limit under **Settings**; it starts at zero. **Add site**
   lets you specify a limit in MW and a starting electricity price in $/kWh.
3. In **Catalog**, search by name, vendor, model or category. **Add hardware**
   takes a unique name, category, kW, dollar price and capacity **per server**.
   Servers per block is a positive whole number, not a minimum order.
   Optional rack space uses U; electrical and cooling requirements use kW.

**The catalog is shared, including by clones.** Editing a definition can
change every plan that uses it. To model another price, add a differently
named item and use it only in the alternative. Bulk deletion removes unused
items and reports those it kept.

## Schedule and track equipment

Select a site, then **Deployments → Add deployment**. Choose hardware, a
positive server count (fractions allowed), a start and optionally a project
tag and end. The end is the **last active quarter**; blank means keep running.
For example, `2026Q2` to `2026Q3` runs for two quarters. With the default
one-quarter purchase lead, the purchase appears in `2026Q1` if in scope.

- **Edit** can change dates or hardware. Imported rows can specify individual
  quarters. Changing dates or choosing a continuous range replaces that set
  and can fill gaps. Switching hardware clears workbook power, type and
  capacity overrides. A row without a start or active quarters is unscheduled.
- **Actuals** records whole servers (including zero), actual dates and
  variance notes. Clear fields and save to remove recorded values.
  Variance compares actuals with the plan; it does **not** change projected
  load or spending. Edit the deployment to change the forecast.
- **Timeline** shows active periods. Use **Scenario total → Projects** for
  a cross-site view by project. Deleting a deployment also deletes its actuals.

## Change the assumptions, prices or planning period

**Assumptions** takes percentages, not multipliers. Enter `20` for a 20%
utility surcharge and `10` for 10% annual inflation (the defaults).
Neither increases IT power. Purchase lead is 0–8 whole quarters; zero
books purchases at activation. Purchases before the horizon are not shown.

In a site's **Settings**:

- **Edit profile** sets quarterly IT limit, legacy load and mechanical load
  in MW. **Fill forward** copies all three values into every later displayed
  quarter. Check for later planned changes before saving.
- **Edit rates** sets resolved quarterly $/kWh. Fill forward replaces later
  rates. **Rebuild rates** replaces the whole schedule with a flat price or
  automatic inflation each Q3 after the opening quarter.
- Inflation changes regenerate schedules matching the previous automatic
  pattern. Other schedules, including custom workbook prices, stay as entered.
  The app checks values, not how you originally entered them.

**Edit scenario** changes the horizon. Shortening it keeps deployments and
profiles but removes out-of-range prices. Extending it later cannot recover
discarded custom prices. Check the first and last quarters after saving;
later automatic prices continue stepping and custom prices carry forward.

## Preview, read and compare

Select a site and choose **What-if**. Try adding, changing or removing a
deployment, changing capacity, or adjusting cooling and inflation. **Preview
impact** shows changes in scenario peak IT, utility and capex, plus constraints
at or over their limits. **Revise** or cancel without saving. **Apply writes
to this scenario**, not a new one. Clone first to keep both versions.

Use **Analysis** for charts and capacity alerts, **Report** for quarterly
values, and **Scenario total** to combine sites. Warnings start at 80%;
critical means at least 100%. A zero IT limit with positive load is critical.
Alerts do not cap demand.

| Report field | Meaning |
| --- | --- |
| Raw IT | Active equipment MW, without adding legacy load again |
| Adjusted | Utility-bearing MW, not facility power; Bloomberg can draw power but owe zero utility in V15 |
| Available / Headroom | IT limit minus legacy / IT limit minus raw IT, respectively |
| Utility / Capex | Quarterly electricity / purchases in $K (thousands of dollars) |
| GPU, core, PB | Active capacity, not cumulative purchases or server counts |

On **Dashboard**, the cards and quarterly report describe the selected plan;
the IT chart plots multiple plans. Current fiscal-year utility requires all
four quarters from the preceding Q3 through the named year's Q2. Total
capex covers the entire horizon.

In **Compare**, choose A (reference) and B (alternative). Changes are **B − A**.
A dash means missing data or an undefined percentage against zero. Summary
figures use each plan's own horizon; match dates for like-for-like costs.

## Share results

**Export** on a scenario offers CSV (all sites by quarter, MW, utility and
capex in dollars, GPU count), configuration JSON with referenced hardware,
or **Print / PDF** via the print dialog. **Export all data** in navigation
includes every scenario and the whole catalog as JSON. These files are not
restorable database backups, even if the filename says “backup”. Follow
[Upgrade and recovery](UPGRADE.md) to preserve your work.
