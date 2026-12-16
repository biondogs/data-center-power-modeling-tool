"""Pure reference calculation. Inputs never include workbook objects, caches or expected values."""

from __future__ import annotations

from dataclasses import dataclass

from v15_types import (
    BASELINE,
    BLOCKS,
    FACILITIES,
    KINDS,
    LAYOUTS,
    RATE_COLS,
    SITE_COLS,
    SUMMARY,
    SUMMARY_COLS,
    Capacity,
    CatalogItem,
    Cells,
    Inputs,
    Layout,
    LineItem,
    Observation,
    Results,
    Site,
)


@dataclass(frozen=True, slots=True)
class Deployment:
    line: LineItem
    kind: str
    blocks: float
    mw: float
    cost_k: float
    quantity: float


def lookup(line: LineItem, item: CatalogItem) -> Deployment:
    """Only whole-line overrides replace a lookup; never round fractional blocks."""
    n = item.serversPerBlock
    blocks = line.quantityServers / n
    mw = n * item.powerKwPerServer / 1000 * blocks
    cost_k = n * item.pricePerServer / 1000 * blocks
    units = item.capacityPerServer * n * blocks
    return Deployment(
        line, line.typeOverride or item.type, blocks,
        mw if line.powerMwOverride is None else line.powerMwOverride,
        cost_k, units if line.capacityOverride is None else line.capacityOverride,
    )


@dataclass(frozen=True, slots=True)
class Point:
    power: float
    adjusted: float
    utility: float
    capex: float
    counts: dict[str, float]

    def observation(self) -> Observation:
        c = self.counts
        return Observation(
            self.power, self.adjusted, self.utility, self.capex,
            Capacity(c["GPU"], c["CPU"], c["Hdisk"] + c["Sdisk"]),
        )


def project(data: Inputs, site: Site, lines: tuple[Deployment, ...]) -> tuple[Point, ...]:
    """Compute from the activity mask and reporting weights, independent of Excel addresses."""
    points: list[Point] = []
    for i, q in enumerate(data.quarters):
        profile = site.profile[q]
        following = data.quarters[i + 1] if i + 1 < len(data.quarters) else None
        power = exempt = capex = 0.0
        counts = dict.fromkeys(KINDS, 0.0)
        for d in lines:
            line = d.line
            if q in line.activeQuarters:
                power += d.mw
                if line.sourceRow in profile.exemptLineRows:
                    exempt += d.mw
                if d.kind in counts:
                    counts[d.kind] += d.quantity * line.capacityWeight
            elif following is not None and following in line.activeQuarters:
                capex += d.cost_k * line.capexWeight
        adjusted = profile.adjustedMwOverride
        if adjusted is None:
            adjusted = power - exempt
        annual = site.rateSchedule[q] * 24 * 365
        utility = adjusted * annual / 4 * (1 + data.assumptions.coolingOverhead)
        points.append(Point(power, adjusted, utility, capex, counts))
    return tuple(points)


def total(points: tuple[Point, ...]) -> Point:
    return Point(
        sum(p.power for p in points), sum(p.adjusted for p in points),
        sum(p.utility for p in points), sum(p.capex for p in points),
        {k: sum(p.counts[k] for p in points) for k in KINDS},
    )


# The remaining functions expose the intermediate calculations for a cell-by-cell
# audit. They do not read the XLSX or participate in computing the golden targets.
def decimal_year(q: str) -> float:
    return int(q[:4]) + (int(q[-1]) - 1) / 4


def block_cells(data: Inputs) -> Cells:
    cells: Cells = {}
    for i, name in enumerate(("Bayview", "MTW", "Homewood")):
        row = 11 + 2 * i
        plan = data.ratePlans[name]
        cells[f"P{row}"] = name
        cells[f"Q{4 + i}"] = plan.initialPerKwh
        cells[f"R{4 + i}"] = plan.initialPerKwh * 24 * 365
        rates = plan.schedule(data.quarters, data.assumptions.inflationRate)
        for col, q in zip(RATE_COLS, data.quarters, strict=True):
            cells[f"{col}10"] = decimal_year(q)
            cells[f"{col}{row}"] = rates[q]
            cells[f"{col}{row + 1}"] = rates[q] * 24 * 365
    for item in data.catalog:
        r, n = item.sourceRow, item.serversPerBlock
        mw = n * item.powerKwPerServer / 1000
        cells[f"G{r}"] = item.powerKwPerServer
        cells[f"J{r}"] = mw
        cells[f"K{r}"] = n * item.pricePerServer
        cells[f"L{r}"] = mw * (data.ratePlans["Bayview"].initialPerKwh * 24 * 365)
        cells[f"M{r}"] = item.capacityPerServer * n
    return cells


def baseline_cells(data: Inputs) -> Cells:
    """The final baseline date is an endpoint, not a 25th pair of plotted values."""
    cells: Cells = {}
    for i, q in enumerate(data.baselineQuarters):
        parts = {k: v for s in data.sites for k, v in s.profile[q].components.items()}
        limits = [parts[k].totalItCapacityMw for k in FACILITIES]
        free = [parts[k].totalItCapacityMw - parts[k].legacyItLoadMw for k in FACILITIES]
        row = 5 + i
        cells[f"C{row}"] = decimal_year(q)
        values = [*free, sum(free), *limits, limits[0] + limits[3], sum(limits)]
        columns = dict(zip("DEFGHNOPQRS", values, strict=True))
        cells.update({f"{col}{row}": value for col, value in columns.items()})
        if i + 1 == len(data.baselineQuarters):
            break
        for offset in (0, 1):
            step = 34 + 2 * i + offset
            cells.update({f"{col}{step}": value for col, value in columns.items()})
            cells[f"C{step}"] = cells[f"M{step}"] = decimal_year(data.baselineQuarters[i + offset])
    return cells


def helper_cells(site: Site, layout: Layout, lines: tuple[Deployment, ...]) -> Cells:
    """Reproduce the actual detail rows, including those outside SUM/SUMIF ranges."""
    cells: Cells = {}
    for d in lines:
        r = d.line.sourceRow
        cells[f"C{r}"] = d.line.catalogName
        if d.line.quantityServers:
            cells[f"D{r}"] = d.line.quantityServers
        if d.line.projectTag is not None:
            cells[f"E{r}"] = d.line.projectTag
        cells[f"F{r}"], cells[f"G{r}"] = d.kind, d.blocks
        cells[f"H{r}"], cells[f"I{r}"], cells[f"J{r}"] = d.mw, d.cost_k, d.quantity
    for blank in site.emptySlots:
        r = blank.sourceRow
        cells[f"C{r}"] = "--"
        if blank.unitsCell is not None:
            cells[f"D{r}"] = blank.unitsCell
        if blank.projectCell is not None:
            cells[f"E{r}"] = blank.projectCell
        for col in "FGHIJ":
            cells[f"{col}{r}"] = " "
    dates = sorted(site.rateSchedule)
    for line in (*site.lineItems, *site.emptySlots):
        for col, q in zip(SITE_COLS, dates, strict=True):
            if q in line.activeQuarters:
                cells[f"{col}{line.sourceRow}"] = cells[f"H{line.sourceRow}"]
    for index, source in enumerate(layout.sources):
        cost_row, count_row = layout.capex_row + 1 + index, layout.count_row + 4 + index
        for col in "CDEFGHIJ":
            address = f"{col}{cost_row}"
            if address not in layout.omitted_copies:
                cells[address] = cells.get(f"{col}{source}", 0)
        # No sheet copies count details past 177, even when capex helpers continue.
        if count_row <= 177:
            for col in "CF":
                cells[f"{col}{count_row}"] = cells[f"{col}{source}"]
        for col, nxt in zip(SITE_COLS, (*SITE_COLS[1:], "AE"), strict=True):
            active = f"{col}{source}" in cells
            purchase = not active and f"{nxt}{source}" in cells
            cells[f"{col}{cost_row}"] = cells[f"I{source}"] if purchase else 0
            if count_row <= 177:
                cells[f"{col}{count_row}"] = cells[f"J{source}"] if active else 0
    return cells


def plot(cells: Cells, columns: tuple[str, str], points: tuple[Point, ...]) -> None:
    """Accumulate step-plot values at quarter start and immediately before the next step."""
    for step in range(2 * len(points) - 1):
        p = points[step // 2]
        cells[f"{columns[0]}{4 + step}"] = p.power
        cells[f"{columns[1]}{4 + step}"] = p.adjusted


def calculate(data: Inputs) -> tuple[Results, dict[str, Cells]]:
    """Produce the public metrics and their trace without access to any cached result."""
    summary: Cells = {}
    ledger = {SUMMARY: summary, BLOCKS: block_cells(data), BASELINE: baseline_cells(data)}
    catalog = {item.name: item for item in data.catalog}
    series: dict[str, tuple[Point, ...]] = {}
    for j, (layout, site) in enumerate(zip(LAYOUTS, data.sites, strict=True)):
        lines = tuple(lookup(line, catalog[line.catalogName]) for line in site.lineItems)
        points = series[site.name] = project(data, site, lines)
        cells = ledger[site.name] = helper_cells(site, layout, lines)
        plot(cells, ("AV", "AW"), points)
        summary[f"D{66 + j}"] = ("BayView", "Mt. Wash", "Bloomberg")[j]
        for i, p in enumerate(points):
            col, s = SITE_COLS[i], SUMMARY_COLS[i]
            for row in (45, 47, layout.capex_row - 1, layout.count_row - 1):
                cells[f"{col}{row}"] = decimal_year(data.quarters[i])
            cells[f"{col}48"] = summary[f"{s}{51 + j}"] = p.power
            cells[f"{col}46"] = summary[f"{s}{59 + j}"] = p.adjusted
            cells[f"{col}{layout.capex_row}"] = summary[f"{s}{77 + j}"] = p.capex
            summary[f"{s}{66 + j}"] = p.utility
            for k, kind in enumerate(KINDS):
                cells[f"{col}{layout.count_row + k}"] = summary[f"{s}{90 + 5*j + k}"] = p.counts[kind]
    totals = tuple(total(group) for group in zip(*series.values(), strict=True))
    series["total"] = totals
    plot(summary, ("AP", "AQ"), totals)
    for i, (s, p) in enumerate(zip(SUMMARY_COLS, totals, strict=True)):
        for row in (49, 57, 65, 75, 83, 89, 94, 99):
            summary[f"{s}{row}"] = decimal_year(data.quarters[i])
        summary[f"{s}50"], summary[f"{s}58"] = p.power, p.adjusted
        summary[f"{s}69"], summary[f"{s}76"] = p.utility, p.capex
        if i in (2, 6, 10, 14):
            summary[f"{s}71"] = sum(t.utility for t in totals[i:i + 4])
        for row, kind in zip((84, 85, 87, 88), KINDS, strict=True):
            summary[f"{s}{row}"] = p.counts[kind]
        summary[f"{s}86"] = p.counts["Hdisk"] + p.counts["Sdisk"]
    return {
        key: {q: p.observation() for q, p in zip(data.quarters, points, strict=True)}
        for key, points in series.items()
    }, ledger
