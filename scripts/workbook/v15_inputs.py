"""Parse only the formula view: literals, scheduling decisions and reference wiring."""

from __future__ import annotations

import math
from dataclasses import dataclass

from v15_types import (
    BASELINE,
    BLOCKS,
    FACILITIES,
    LAYOUTS,
    RATE_COLS,
    SITE_COLS,
    SUMMARY,
    SUMMARY_COLS,
    Assumptions,
    CatalogItem,
    Cells,
    EmptySlot,
    Facility,
    Inputs,
    Layout,
    LineItem,
    Profile,
    Quarters,
    RatePlan,
    Schedule,
    Site,
    Value,
)


class UnexpectedCell(ValueError):
    def __init__(self, sheet: str, address: str, value: Value | None) -> None:
        self.sheet, self.address, self.value = sheet, address, value
        super().__init__(f"{sheet}!{address}: missing or unexpected V15 value {value!r}")


@dataclass(frozen=True, slots=True)
class Sheet:
    name: str
    cells: Cells

    def number(self, address: str) -> float:
        value = self.cells.get(address)
        if isinstance(value, (int, float)) and math.isfinite(value):
            return value
        raise UnexpectedCell(self.name, address, value)

    def text(self, address: str) -> str:
        value = self.cells.get(address)
        if isinstance(value, str) and not value.startswith("="):
            return value
        raise UnexpectedCell(self.name, address, value)

    def require(self, address: str, expected: Value | None) -> None:
        if self.cells.get(address) != expected:
            raise UnexpectedCell(self.name, address, self.cells.get(address))

    def literal_override(self, address: str) -> float | None:
        """A formula is the normal calculation. A literal, including 0, replaces it."""
        return None if str(self.cells.get(address)).startswith("=") else self.number(address)


Book = dict[str, Sheet]


def quarters(first: float, count: int) -> Quarters:
    """Excel decimal years have exact quarter increments."""
    start = int(first * 4)
    return tuple(f"{i // 4}Q{i % 4 + 1}" for i in range(start, start + count))


def catalog_item(blocks: Sheet, row: int) -> CatalogItem:
    if row == 29:
        blocks.require("G29", "=100/140")
        kw = 100 / 140
    else:
        kw = blocks.number(f"G{row}")
    return CatalogItem(
        row, blocks.text(f"C{row}"), blocks.text(f"D{row}"), blocks.text(f"E{row}"),
        blocks.number(f"F{row}"), kw, blocks.number(f"H{row}"), blocks.number(f"I{row}"),
        blocks.text(f"N{row}"),
    )


def rate_plan(blocks: Sheet, row: int, horizon: Quarters) -> RatePlan:
    """Distinguish hard-coded 1.1 from the editable 1 + S4, even when equal."""
    base = (row - 11) // 2 + 4
    blocks.require(f"S{row}", f"=Q{base}")
    initial = blocks.number("Q4" if base == 6 else f"Q{base}")
    overrides: Schedule = {}
    fixed: Schedule = {}
    inflation: list[str] = []
    for prev, col, q in zip(RATE_COLS[:-1], RATE_COLS[1:], horizon[1:], strict=True):
        addr = f"{col}{row}"
        literal = blocks.literal_override(addr)
        previous = f"={prev}{row}"
        if literal is not None:
            overrides[q] = literal
        elif blocks.cells[addr] == previous + "*(1+$S$4)":
            inflation.append(q)
        elif blocks.cells[addr] == previous + "*1.1":
            fixed[q] = 1.1
        else:
            blocks.require(addr, previous)
    return RatePlan(initial, overrides, tuple(inflation), fixed)


def check_billing_links(summary: Sheet, blocks: Sheet) -> None:
    """A price-link error is invisible to a cache comparison when adjusted MW is zero."""
    annual_rows = {blocks.text(f"P{n}"): 2 * n + 4 for n in range(4, 7)}
    for i, layout in enumerate(LAYOUTS):
        overhead = "'Power Blocks'!$S$7+1" if i == 0 else "1+'Power Blocks'!$S$7"
        for s, p in zip(SUMMARY_COLS, RATE_COLS, strict=True):
            rate = f"'Power Blocks'!{p}{annual_rows[layout.rate]}"
            summary.require(f"{s}{66 + i}", f"={s}{59 + i}*{rate}/4*({overhead})")


def facility(baseline: Sheet, row: int, index: int) -> Facility:
    mechanical = f"{'TUVW'[index]}{row}"
    return Facility(
        baseline.number(f"{'NOPQ'[index]}{row}"),
        baseline.number(f"{'IJKL'[index]}{row}"),
        baseline.number(mechanical) if mechanical in baseline.cells else None,
    )


def profiles(book: Book, layout: Layout, dates: Quarters) -> dict[str, Profile]:
    site = book[layout.name]
    result: dict[str, Profile] = {}
    for i, q in enumerate(dates):
        parts = {FACILITIES[k]: facility(book[BASELINE], 5 + i, k) for k in layout.facilities}
        exempt: tuple[int, ...] = ()
        override = None
        if i < len(SITE_COLS):
            col = SITE_COLS[i]
            addr = f"{col}46"
            override = site.literal_override(addr)
            if site.cells[addr] == f"={col}48-{col}51":
                exempt = (51,)
            elif override is None:
                site.require(addr, f"={col}48")
        result[q] = Profile(
            sum(p.totalItCapacityMw for p in parts.values()),
            sum(p.legacyItLoadMw for p in parts.values()),
            sum(p.mechanicalLoadMw or 0 for p in parts.values()),
            parts, exempt, override,
        )
    return result


def activity(sheet: Sheet, row: int, dates: Quarters) -> Quarters:
    """Test presence, never truthiness of the referenced amount."""
    active: list[str] = []
    for col, q in zip(SITE_COLS, dates, strict=True):
        if f"{col}{row}" in sheet.cells:
            sheet.require(f"{col}{row}", f"=$H{row}")
            active.append(q)
    sheet.require(f"AE{row}", None)  # Last capex formula looks one cell ahead.
    return tuple(active)


def deployments(
    sheet: Sheet, layout: Layout, dates: Quarters,
) -> tuple[tuple[LineItem, ...], tuple[EmptySlot, ...]]:
    lines: list[LineItem] = []
    slots: list[EmptySlot] = []
    for r in range(51, layout.last_line + 1):
        name = sheet.text(f"C{r}")
        active = activity(sheet, r, dates)
        project = sheet.text(f"E{r}") if f"E{r}" in sheet.cells else None
        if name == "--":
            units = sheet.text(f"D{r}") if f"D{r}" in sheet.cells else None
            slots.append(EmptySlot(r, units, project, active))
            continue
        kind = None if str(sheet.cells[f"F{r}"]).startswith("=") else sheet.text(f"F{r}")
        lines.append(LineItem(
            r, name, sheet.number(f"D{r}") if f"D{r}" in sheet.cells else 0, project,
            active[0] if active else None, active[-1] if active else None, active,
            sheet.literal_override(f"H{r}"), kind, sheet.literal_override(f"J{r}"),
            layout.sources[2:].count(r), layout.sources[:21].count(r),
        ))
    return tuple(lines), tuple(slots)


def inputs(book: Book) -> Inputs:
    """The cached workbook is deliberately not a parameter."""
    blocks, baseline = book[BLOCKS], book[BASELINE]
    blocks.require("C31", "--")
    blocks.require("D31", " ")
    blocks.require("Q6", "=Q4")
    check_billing_links(book[SUMMARY], blocks)
    baseline.require("C4", 0.25)
    horizon = quarters(book[SUMMARY].number("E49"), len(SUMMARY_COLS))
    dates = quarters(baseline.number("C5"), 25)
    if dates[:len(horizon)] != horizon:
        raise UnexpectedCell(BASELINE, "C5", baseline.cells["C5"])
    for j, q in enumerate(horizon[:6]):
        year = int(q[:4]) + (int(q[-1]) - 1) / 4
        book[SUMMARY].require(f"{SUMMARY_COLS[j]}49", year)
        blocks.require(f"{RATE_COLS[j]}10", year)
        for layout in LAYOUTS:
            book[layout.name].require(f"{SITE_COLS[j]}47", year)
    assumptions = Assumptions(blocks.number("S4"), blocks.number("S7"))
    plans = {blocks.text(f"P{n}"): rate_plan(blocks, 2 * n + 3, horizon) for n in range(4, 7)}
    sites = tuple(
        Site(
            layout.name, layout.rate, plans[layout.rate].schedule(horizon, assumptions.inflationRate),
            profiles(book, layout, dates), *deployments(book[layout.name], layout, horizon),
        )
        for layout in LAYOUTS
    )
    return Inputs(
        horizon, dates, assumptions, tuple(catalog_item(blocks, r) for r in range(20, 31)),
        plans, sites,
    )
