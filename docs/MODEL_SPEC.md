# Infrastructure costs V15 — calculation contract

Source: `reference/Modeling-infrastructure-costs-V15.xlsx`, `Model Summary!Y4` (Version 15,
2025-07-24), SHA-256 `c528938f7d598d6d46f4a9964e46ed14b459c71c427730d6bd8002f655760966`.
This specifies **what the saved workbook calculates**, including copy/paste errors.
Keep the reporting exceptions as import data; do not make them defaults for new deployments.

## Time, units and sources

Use `year + (quarter - 1)/4` in Excel and `YYYYQn` in the app. `2024.5` is `2024Q3`.
Let `t = 0..19` index **2024Q1 through 2028Q4 inclusive**. In cell expressions below
`s`, `x`, `p` mean the following column at index `t` (not a lookup by displayed year):

| Sheet | Column sequence | Quarter headers |
|---|---|---|
| Model Summary | `s = E..X` | 49, 57, 65, 75, 83, 89, 94, 99 |
| BayView, Mt.Wash, Bloomberg | `x = K..AD` | 45, 47; BayView 102, 152; others 101, 151 |
| Power Blocks | `p = S..AL` | 10 |
| Baseline Power | row `b = 5+t` | C5 = 2024, C6:C29 = preceding C + `$C$4` (0.25) |

The first six horizontal dates are literals; subsequent dates add 0.25. Site row 50
shows only year ticks. `Baseline Power` continues through **2030Q1** (25 rows). The five
extra dates have profiles, not deployments, prices or Summary observations. Never
invent zero/repeated model outputs for them. `Power Blocks!C2:C7` refers to semesters,
old locations and 2024 dollars; follow the actual quarterly references below.

Use floating-point arithmetic without rounding counts, money, rates, blocks or MW
along the way. **Capex unit trap:** `Model Summary!C75` says `[$M]`, but 77:79 copy
site **thousands of dollars** with no conversion (number format `0.0`), and 76 sums
them. The compatibility field `capexM` preserves these **raw cached numbers**. For
actual dollars multiply by 1,000; for actual millions divide by 1,000. For example
`G77 = BayView!M103 = 5074.826` means $5,074,826, not $5,074,826,000.

## Power Blocks: catalog and costing

One catalog entry per `Power Blocks!C20:N30`, looked up by C name. D is the exact
reporting type, E build/vendor, F dollars/server, G kW/server, H capacity/server,
I servers/block and N capacity unit. Here are the inputs in workbook order:

| Row | C | D | E | F | G | H | I | N |
|---:|---|---|---|---:|---:|---:|---:|---|
| 20 | A100-8 | GPU | SMC | 112000 | 10 | 8 | 10 | GPU |
| 21 | H100-4 | GPU | Lenovo | 107000 | 6.25 | 4 | 16 | GPU |
| 22 | H100-8 | GPU | SMC | 250000 | 12.5 | 8 | 8 | GPU |
| 23 | H200-8 | GPU | Dell | 275000 | 10 | 8 | 10 | GPU |
| 24 | L40-8 | GPU | Lenovo | 61300 | 5 | 8 | 20 | GPU |
| 25 | NVL72 | GPU | Nvidia | 7000000 | 135 | 72 | 1 | GPU |
| 26 | HPC1 | CPU | Dell | 10000 | 1 | 128 | 100 | core |
| 27 | HPC2 | CPU | Dell | 15000 | 1.25 | 256 | 80 | core |
| 28 | SSD | Sdisk | SMC | 42000 | 0.8 | 0.3 | 125 | PB |
| 29 | HDD | Hdisk | SMC | 28571 | `=100/140` | 0.53 | 140 | PB |
| 30 | V100-4 | GPU | Dell | 20000 | 5 | 4 | 20 | GPU |

For a catalog row `a`: `J = I*G/1000` MW/block, `K = I*F` dollars/block,
`L = J*$R$4` annual $K/block at the **base Bayview** rate without cooling, and
`M = H*I` capacity/block. L is illustrative, **not** the utility calculation.
J is 0.1 MW except NVL72 (0.135); do not assume a fixed block MW. Row 31
(`C31="--"`, `D31=" "`, one space) is a dropdown sentinel, not hardware.

### Exact rate schedules

`P4:P6` = Bayview, MTW, Homewood. `Q4=0.10`, `Q5=0.0755`, `Q6=Q4`;
`R4:R6 = Q*24*365` in $/kW.year. `P11,P13,P15` link to P4:P6. `S4=0.10`
is editable inflation; `S7=0.20` is **additional cost overhead**, not a load multiplier.
For each hourly row, start in S with its Q value and carry the previous quarter
unless an event below replaces or multiplies it. Literal spans denote **each** cell
being entered independently, not a chain of references.

| Hourly / annual rows | Exact events in $/kWh |
|---|---|
| Bayview 11 / 12 | S:X = 0.10 through 2025Q2. At **Y, AC, AG, AK** (2025Q3, 2026Q3, 2027Q3, 2028Q3), multiply previous by `1+$S$4`. Resulting levels 0.11, 0.121, 0.1331, 0.14641. No July 2024 step. |
| MTW 13 / 14 | S:T = 0.0755. **U:AF** (2024Q3–2027Q2) are twelve literals of 0.091. **AG and AK** (2027Q3, 2028Q3) multiply previous by literal `1.1`, **not S4**, yielding 0.1001 and 0.11011. |
| Homewood 15 / 16 | S:V = 0.10. **W and AA** (2025Q1, 2026Q1) multiply previous by `1+$S$4`. **AC:AD** (2026Q3–Q4) literal 0.13165, carry through AF. **AG:AH** (2027Q3–Q4) literal 0.13377; **AI** (2028Q1) literal 0.1388, carry to AL. Unused in Summary. |

Each annual cell in rows 12, 14, 16 is the hourly cell immediately above times
`24*365`, including leap years. The resolved schedule is the input to billing;
do **not** inflate it again. `AM11,AM13,AM15` are notes, not rate events.

## Deployment matrix

Site rows 51:76 (BayView) or 51:74 (others) use C catalog name, D **servers**,
E project. For each row `r`, XLOOKUP in `Power Blocks!$C$20:$C$31` returns
the corresponding field of row `a`:

```text
F[r] = type D[a]
G[r] = D[r] / I[a]                   fractional blocks; blank D acts as 0
H[r] = J[a] * G[r]                   MW
I[r] = K[a] / 1000 * G[r]            purchase price, $K
J[r] = M[a] * G[r]                   GPU, core, or PB (not servers)
active(r,t) = NOT(ISBLANK(x[r]))     true exactly where the cell contains =$H<r>
```

F equal to a single space makes G:J return a space. A formula is nonblank even
when its result is zero or a space. Numeric sums ignore text. `Mt.Wash!F51="IT"`
and `J51=0` are literals overriding HPC1's CPU type and quantity. `Mt.Wash!H53`
is literal **0.06 MW**, not the 0.02 MW implied by 28 HDD servers. Its price and
PB still come from the catalog. Use nullable overrides, not a truthiness test.

The following is the full non-sentinel input. Each `quantity × name` corresponds
to one row in ascending order. Column spans are inclusive; a dash means **no
active cells**. Row identity matters even when project and catalog match.

| Site | Rows | Project E | D × C | Active columns |
|---|---|---|---|---|
| BayView | 51 | COLO | 150 × HPC2 | K:W |
| | 52 | RockFish | 375 × HPC1 | K:W |
| | 53–56 | ARCH | 31 × V100-4, 30 × HDD, 4 × SSD, 4 × L40-8 | K:W |
| | 57 | DSAI P1 | 15 × A100-8 | K:AD |
| | 58–60 | DSAI P1 | 32 × H100-4, 8 × L40-8, 80 × HPC1 | N:AB |
| | 61–62 | DSAI P1 | 6 × HDD, **4.5 × SSD** | N:AD |
| | 63–64 | Schmidt | 8 × H200-8, 16 × HDD | R:AD |
| | 65 | Schmidt | 5 × SSD | R:AB |
| | 66 | Schmidt | 4 × H200-8 | R:AD |
| | 67 | blank | blank × HPC1 (zero) | S:AD |
| | 73 | ARCH-2(*) | 200 × HPC1 | — |
| | 74–75 | Faculty(*) | 10 × H200-8, 10 × L40-8 | — |
| | 76 | ARCH-2(*) | 8 × H200-8 | — |
| Mt.Wash | 51 | Enterprise | 500 × HPC1 | K:W |
| | 52 | Discovery | 38 × HPC1 | K:AD |
| | 53 | Research | 28 × HDD | K:AD |
| | 54–56 | DSAI P1 | 40 × HPC1, 16 × H100-4, 16 × HDD | M:AD |
| | 57 | DSAI P2 | 120 × HDD | R:AD |
| Bloomberg | 51–54 | Existing | 150 × HPC1, 6 × V100-4, 140 × HDD, 18 × SSD | K:AD |
| | 55–58 | Schmidt | 4 × H100-4, 10 × HPC2, 20 × HDD, 16 × SSD | Q:AD |

`--` rows: BayView 68:70 have S:AB, 71 K:AD, 72 none; Mt.Wash 58 N:AB,
59:60 N:X, 61 Q:Z, 62:74 none; Bloomberg 59 S:AD, 60:74 none.
These 38 slots affect text/zero helper caches only. The 36 real catalog rows
include four unscheduled lines and one zero-quantity line. No individual V15
row has an interior gap across K:AD. **Use the mask**, not the span: a later
reactivation would also trigger a new purchase. Never infer activity from C:E.

The July 24, 2025 `Change Log!A4:B8`, comments `BayView!C63:C66`,
`Mt.Wash!C57`, and notes `BayView!E78,C79` describe plans (including possible
MI355s, new storage categories and recurring purchases). They do not modify the
lookups or schedule. `Mt.Wash!AF51:AF52` are notes outside the activity matrix.

## Per-site calculation, then Summary

### Power, billing and fiscal years

1. `powerMw = SUM(x51:x76)` at BayView `x48`, or `SUM(x51:x74)` at each other
   `x48`. Sum active H values **once**. This is neither baseline plus incremental
   power nor cooled facility power. No capacity clamp or baseline adjustment.
2. `adjustedMw` is the utility-bearing subset (`Model Summary!C62`). BayView
   `x46=x48`; Mt.Wash `x46=x48-x51`; Bloomberg `K46:AD46` are **literal zeros**.
   In data: honor `adjustedMwOverride` when non-null, otherwise subtract active
   power for `exemptLineRows` from `powerMw`. For Mt.Wash only row 51 is exempt:
   0.5 MW through 2027Q1 and zero thereafter, **not** a permanent credit,
   the legacy profile, or a deduction for all existing hardware. `Mt.Wash!N11`
   refers to budgeted purchases. No `MAX(0,...)`.
3. In Summary site order **BayView, Mt.Wash, Bloomberg**, `s51:s53` link to
   `x48`; `s59:s61` link to `x46`. `s50=SUM(s51:s53)`, `s58=SUM(s59:s61)`.
   `s66:s68 = corresponding adjustedMw * Power Blocks!p[12,14,14] / 4 * (1+S7)`,
   where S7 is on Power Blocks. **Bloomberg also uses MTW**, not Homewood,
   even though its zero charge hides the choice. Equivalently
   `utilityK = adjustedMw * ratePerKwh * 2190 * 1.20` in $K/quarter.
   MW→kW and dollars→$K cancel. No mechanical MW addend, actual-day count,
   2,160-hour convention or compounding between rate events.
4. `s69=SUM(s66:s68)`. `G71,K71,O71,S71` sum row 69 over `G:J,K:N,O:R,S:V`
   respectively, FY2025–FY2028 (prior calendar Q3 through named Q2). No partial
   fiscal years. E:F and W:X still have quarterly charges.

Check: in 2024Q1 Mt.Wash has 0.598 MW, 0.098 adjusted and $19.444572K utility.
Bloomberg has 0.2944 MW but zero adjusted and cost. Summary E50, E58, E69 are
approximately 1.804528571429 MW, 1.010128571429 MW and $259.151960571429K.

### Purchase timing and count weights

For a helper referencing deployment `r`, `next` is one column right of `x`.
The cost helper is `IF(AND(ISBLANK(x[r]),NOT(ISBLANK(next[r]))),$I[r],0)`.
Thus book **one quarter before each off→on transition**, not at first use or
every active quarter. A line active in K carries no in-window initial purchase.
AD looks at blank AE, so no final purchase. The capacity helper is
`IF(NOT(ISBLANK(x[r])),$J[r],0)`: a stock while active, not a cumulative sum.

| Site | Capex helper rows → source rows, in order | Capex total in $K | Count helper rows → source rows | SUMIF result rows / range |
|---|---|---|---|---|
| BayView | 104:108 → 52:56; 109:114 → 58:63; 115:128 → 63:76 | 103 = SUM(106:129) | 157:161 → 52:56; 162:167 → 58:63; 168:177 → 63:72 | 153:156 / 157:177 |
| Mt.Wash | 103:124 → 51:72 | 102 = SUM(105:128) | 156:177 → 51:72 | 152:155 / 156:176 |
| Bloomberg | 103:123 → 51:71 | 102 = SUM(105:128) | 156:176 → 51:71 | 152:155 / 156:176 |

All ranges operate in the **same quarter column** unless `next` is explicit.
Capex helper C:J mirror source C:J (`BayView!D118` is blank; the formula still
uses I66). Count helper C,F link to capex helper C,F 53 rows above. Blank
references in copies yield numeric zero; spaces stay text. For each count result
row `u`, `SUMIF($F$first:$F$last,$J[u],x$first:x$last)` uses the range above
and labels GPU, CPU, Hdisk, Sdisk in that order. CPU counts **cores**.

Derive two integer weights per line: occurrences of `r` **inside** the capex SUM
and inside the count SUMIF. Blank trailing helpers contribute nothing. Equivalent
engine rules for the non-sentinel rows:

* BayView `capexWeight=0` for 51,52,53,57; `capacityWeight=0` for 51,57,73:76.
  **Both weights are 2 for 63**, otherwise 1 except the listed zeros.
  Thus 51 and 57 draw MW but add no reported cores/GPUs. Rows 104:105 are
  outside the capex sum; row 63 is in 114 **and** 115, and in 167 **and** 168.
* Mt.Wash and Bloomberg `capexWeight=0` on 51:52, otherwise 1. Count weight
  is 1 on each real line, but Mt.Wash row 51 has type IT and J=0. The extra
  Mt.Wash count helper 177 is outside the SUMIF. No credit for template rows.

```text
capexM (raw) = sum(I[r] * capexWeight[r] for r if !active(r,t) && active(r,t+1))
stock[k]     = sum(J[r] * capacityWeight[r] for r if active(r,t) && F[r]==k)
capacity     = {GPU:stock[GPU], core:stock[CPU], PB:stock[Hdisk]+stock[Sdisk]}
```

`Model Summary!s77:s79` link to BayView `x103`, Mt.Wash `x102`, Bloomberg
`x102`; `s76=SUM(s77:s79)`. Nonzero site purchases (raw):
Mt.Wash 2024Q2 2569.136; BayView 2024Q3 5074.826; Bloomberg 2025Q2 1821.42;
BayView and Mt.Wash 2025Q3 6167.136 and 3428.52. In the last case
`BayView!Q114=Q115=2200` but `R63=0.08` MW only once.

Summary rows 90:93, 95:98, 100:103 copy the four site stocks in order.
`s84 = s90+s95+s100`, `s85 = s91+s96+s101`, `s87 = s92+s97+s102`,
`s88 = s93+s98+s103`, `s86 = s87+s88`. Use **cached row 86** for total PB;
there is **no combined site PB cell**. The fixture groups the two directly
cached site disk values (92+93, 97+98, 102+103), not reconstructed deployments.

## Capacity vs available power

`Baseline Power!C5:X29` is a **separate MW profile**, not an input to rows 46/48
or billing. In each profile row `b`:

| Facility | IT limit | Legacy IT | Available for new computing | Mechanical |
|---|---|---|---|---|
| MARCC | N | I | D = N − I | T |
| IDIES | O | J | E = O − J | U |
| Mt. Wash | P | K | F = P − K | V |
| BayView+ | Q | L | G = Q − L | W |

`H=SUM(D:G)`, `R=N+Q` (BayView total limit), `S=SUM(N:Q)`. M and X say
“Total” in row 4 but are empty below. No subtraction of mechanical load.
The following step inputs apply from the named quarter until replaced, inclusive
through 2030Q1. Entries without an initial date start in 2024Q1.

| Facility | Limit MW | Legacy MW | Mechanical MW |
|---|---|---|---|
| MARCC | 1.2; 2025Q4 2 | 0.75; 2024Q3 1.1; 2025Q1 1.2; 2027Q1 0.65; 2028Q1 0.45; 2028Q2 0.65 | 0.3; 2025Q4 0.4 |
| IDIES | 0.45; 2028Q2 0 | 0.325; 2025Q1 0.35; 2028Q2 0 | 0.1; 2025Q3 0.15; 2028Q2 0 |
| Mt. Wash | 1.05; 2028Q1 2.85 | 0.68; 2024Q4 0.58; 2025Q1 0.65 | 0.4; 2027Q1 0.8 |
| BayView+ | 0; 2027Q2 5 | 0 | blank; 2027Q2 0.8 |

The chart references establish the site mapping: BayView compares to **R**
(MARCC + BayView+), Mt.Wash to **P**, Bloomberg to **O** (IDIES), overall
to **S**. Sum the corresponding components for the site profile; preserve
blank W as null on its component and use zero in the site sum. Site available
is D+G, F or E, respectively. Compare modeled `powerMw` to the **IT limit**,
not to a limit with legacy added twice. There is no cached `limit − powerMw`
or `available − powerMw` result. If desired, label the former as derived
headroom; do not treat it as V15 available power. Example: IDIES capacity goes
to zero in 2028Q2 but Bloomberg still draws ~0.358986 MW through 2028Q4.
Notes about moves, a 150 kW foundation, or an estimated $20M facility upgrade
(`K4,I17,I21:J22,P19:P29`) create no extra charge, deployment or automatic move.

### Plot-only helpers

* `Baseline Power!C34:H81,M34:S81`: for `i=0..23`, even row `34+2i` gives
  date C/M = `2024+i/4` and D:H, N:S from row `5+i`. The next row holds
  those values at the next date. Last point is 2030 with **row 28** values.
  Chart 9 uses C/H. Rows 32:33 describe these helpers.
* Site `AU4:AW42`, Summary `AO4:AQ42`: at `4+2t`, date is the quarter,
  HLOOKUP returns power and adjusted from site 47:48 and 45:46, or Summary
  49:50 and 57:58. Intervening odd rows repeat the previous Y values at
  the next date. The last populated row is 42; chart ranges extending to
  49/51/52 do not extend the model. Charts 1, 6, 7, 8 overlay baseline limits
  with Summary AP or site AV (sites also use AW). Summary AQ is still calculated.
  Charts 2–5 use Summary rows 85,84,69,86 respectively, with dates 83 or 65.

## Replay and provenance

From the worktree root with Python 3.11+ and `openpyxl` installed:

```sh
python3 -I scripts/workbook/extract_workbook.py reference/Modeling-infrastructure-costs-V15.xlsx --out lib/engine/__fixtures__/workbook-v15.json
python3 -I scripts/workbook/extract_workbook.py reference/Modeling-infrastructure-costs-V15.xlsx --verify
```

`v15_inputs.py` reads literals and wiring from the formula view only. It checks
all 60 utility formulas explicitly because Bloomberg's zeros mask any tariff error.
`extract_workbook.py` obtains `expected` from the separate `data_only=True`
Summary view. `v15_reference.py` accepts only the serialized input model's
fields; no Excel evaluation, app engine, or expected values. It checks 20 ×
4 × 7 = **560** golden metrics. A separate, overlapping audit compares all
**6,883** formula caches (5,943 numeric, 940 text), including helper rows,
the two storage components, tariffs, fiscal years and baseline availability.
These are not 7,443 distinct Excel cells. A numeric mismatch is
`abs(actual-cache) > max(1e-12, 1e-9*abs(cache))`; text compares exactly.
Missing or invalid required cells are errors. Read-only processing never saves
the workbook; a validation-extension warning concerns the dropdown lists.

## Proposed data model

Keep V15 behavior in scenario data, so another scenario can fix a reporting
error without changing the calculation engine.

| Entity | Inputs / mapping |
|---|---|
| `Scenario`, `Assumption` | Inclusive `horizonStart=2024Q1`, `horizonEnd=2028Q4`, import version/hash, `coolingOverhead=0.20` (increment on cost), `inflationRate=0.10` (selected events only), `purchaseLeadQuarters=1`. Keep the profile horizon independent. |
| `CatalogItem` | C `name`, D `category` (retain Hdisk vs Sdisk), E `vendor`, F `cost` dollars, G `powerKw`, H `capacityVal` **per server**, N `capacityType` (`GPU/core/PB`), new `serversPerBlock` from I. Derive J:M; snapshot catalog inputs for historical replay. Exclude `--`. |
| `Site` | Scenario FK, sheet `name`, `ratePlanId`, facility memberships; no scalar rate/limit as the authoritative time series. |
| `LineItem` | Site + catalog FKs, source row/import ID, optional `projectTag`, **fractional** `quantityServers` (replace integer-only quantity), nullable `startQuarter`/`endQuarter` = first/last active inclusive, nullable whole-line `powerMwOverride`, `typeOverride`, `capacityOverride`, `capexWeight`, `capacityWeight` (new lines default to 1). Preserve duplicate project/catalog pairs; do not merge them. |
| `LineItemActivity(lineItemId,quarter)` | Unique active-quarter membership, or disjoint inclusive segments. The explicit set overrides bounds; empty set + null bounds is unscheduled, not perpetual. On a gap report zero, then book capex in the final inactive quarter before restart. Never fill gaps or infer purchases from `startQuarter` alone. `emptySlots` is import audit metadata only. |
| `SiteQuarterProfile(siteId,quarter)` | `totalItCapacityMw`, `legacyItLoadMw`, `mechanicalLoadMw`, nullable `adjustedMwOverride` (including zero). Retain `FacilityQuarter` components for MARCC, BayView+, IDIES and Mt. Wash. `availableMw=totalItCapacityMw−legacyItLoadMw`. No charge calculation depends on those three MW inputs. |
| `UtilityExemption(siteId,quarter,lineItemId)` | Resolve `profile.exemptLineRows` to line FKs; credited MW is the sum of **active** linked line MW. No fixed Mt.Wash deduction. A non-null profile override takes precedence. |
| `RatePlan`, `RateEvent`, `SiteQuarterRate(siteId,quarter)` | Persist initial $/kWh plus dated literal override, scenario-inflation step or fixed-factor event. Materialize a unique resolved `ratePerKwh` for each modeled site/quarter (`rateSchedule`). Share MTW with Bloomberg; preserve unused Homewood separately. Regenerate resolved prices on assumption edits, never apply escalation twice. |

Store monetary outputs with unambiguous units (`utilityK`, `capexK` or dollars).
Translate `capexK` to the raw fixture key `capexM` only at the compatibility
boundary. Retain per-disk subtotals internally even if the UI shows one PB number.
