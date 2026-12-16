#!/usr/bin/env -S python3 -I
# /// script
# requires-python = ">=3.11"
# dependencies = ["openpyxl>=3.1"]
# ///
# ─── How to run ───
# python3 -I scripts/workbook/extract_workbook.py reference/Modeling-infrastructure-costs-V15.xlsx --verify
# Use --out lib/engine/__fixtures__/workbook-v15.json to regenerate the fixture.
"""Extract V15 from the formula and cache views; never recalculate or save the workbook."""

from __future__ import annotations

import hashlib
import json
import math
import sys
from contextlib import closing
from dataclasses import asdict
from getopt import GetoptError, getopt
from pathlib import Path
from typing import Final

from openpyxl import load_workbook

# -I excludes even the script's own directory. Load only the adjacent V15 modules,
# never a module from the launch directory or the workbook's directory.
sys.path.insert(0, str(Path(__file__).resolve().parent))

from v15_inputs import Book, Sheet, UnexpectedCell, inputs
from v15_types import (
    LAYOUTS,
    SUMMARY,
    SUMMARY_COLS,
    Capacity,
    Cells,
    Inputs,
    Observation,
    Quarters,
    Results,
    Value,
)

USAGE: Final = "usage: python3 -I extract_workbook.py FILE.xlsx [--out FILE.json] [--verify]"


def read_book(path: Path, *, cached: bool) -> Book:
    """Read once per view, retaining addressable values but not formatting or empty cells."""
    sheets: Book = {}
    with closing(load_workbook(path, read_only=True, data_only=cached)) as book:
        for ws in book:
            cells: Cells = {}
            for row in ws.iter_rows():
                for cell in row:
                    value = cell.value
                    if value is None:
                        continue
                    if cell.data_type == "e":
                        raise UnexpectedCell(ws.title, cell.coordinate, str(value))
                    cells[cell.coordinate] = value if isinstance(value, (int, float)) else str(value)
            sheets[ws.title] = Sheet(ws.title, cells)
    return sheets


def golden(summary: Sheet, dates: Quarters) -> Results:
    """Project cached Summary cells to public keys. No catalog, schedules or model code."""
    result: Results = {layout.name: {} for layout in LAYOUTS}
    result["total"] = {}
    for q, col in zip(dates, SUMMARY_COLS, strict=True):
        def cached(row: int, column: str = col) -> float:
            return summary.number(f"{column}{row}")

        for i, layout in enumerate(LAYOUTS):
            row = 90 + 5 * i
            # There is no per-site combined PB cell: group the two cached subtotals.
            result[layout.name][q] = Observation(
                cached(51 + i), cached(59 + i), cached(66 + i), cached(77 + i),
                Capacity(cached(row), cached(row + 1), cached(row + 2) + cached(row + 3)),
            )
        result["total"][q] = Observation(
            cached(50), cached(58), cached(69), cached(76),
            Capacity(cached(84), cached(85), cached(86)),
        )
    return result


def fixture_json(source: Path, data: Inputs, expected: Results) -> str:
    """Serialize the cache view independently of the reference implementation."""
    payload = {
        "source": {
            "file": source.name,
            "sha256": hashlib.sha256(source.read_bytes()).hexdigest(),
            "version": 15,
            "expectedSheet": SUMMARY,
            "capexM": "Raw rows 76:79; labelled $M, numerically $K. Divide by 1000 for $M.",
            "sitePB": "Cached Hdisk + Sdisk (92+93, 97+98, 102+103); total is cached row 86.",
        },
        **asdict(data),
        "expected": {
            site: {q: asdict(point) for q, point in series.items()}
            for site, series in expected.items()
        },
    }
    return json.dumps(payload, indent=2, allow_nan=False) + "\n"


def compare(label: str, cached: Value | None, actual: Value | None) -> bool:
    """Relative to the oracle, not the larger of the two values. Text must match exactly."""
    if isinstance(cached, (float, int)) and isinstance(actual, (float, int)):
        error = abs(actual - cached)
        if math.isfinite(error) and error <= max(1e-12, 1e-9 * abs(cached)):
            return True
        detail = f"{error:.12g}"
    else:
        if cached is not None and cached == actual:
            return True
        detail = "missing/text"
    print(f"{label}\t{cached!r}\t{actual!r}\t{detail}")
    return False


def metrics(point: Observation) -> Cells:
    return {
        "powerMw": point.powerMw, "adjustedMw": point.adjustedMw,
        "utilityK": point.utilityK, "capexM": point.capexM,
        "capacity.GPU": point.capacity.GPU, "capacity.core": point.capacity.core,
        "capacity.PB": point.capacity.PB,
    }


def verify(data: Inputs, expected: Results, views: tuple[Book, Book]) -> int:
    """Compare the output contract and audit every formula, including intermediate cells."""
    from v15_reference import calculate

    formulas, caches = views
    actual, ledger = calculate(data)
    fields = numeric = text = failed = 0
    print("Location\tExcel cache\tReference\tAbsolute error")
    for site, series in expected.items():
        for q, point in series.items():
            values = metrics(actual[site][q])
            for name, target in metrics(point).items():
                fields += 1
                failed += not compare(f"{site}/{q}/{name}", target, values[name])
    for name, sheet in formulas.items():
        for addr, formula in sheet.cells.items():
            if isinstance(formula, str) and formula.startswith("="):
                target = caches[name].cells.get(addr)
                text += isinstance(target, str)
                numeric += isinstance(target, (int, float))
                failed += not compare(f"{name}!{addr}", target, ledger.get(name, {}).get(addr))
    print(f"Formula audit: {numeric} numeric + {text} text caches ({numeric + text} cells)")
    if failed:
        print(f"FAILED: {failed} mismatches")
        return 1
    print(f"ALL MATCH: {fields} golden values; {numeric + text} formula caches checked separately")
    return 0


def main(argv: list[str]) -> int:
    if len(argv) < 2:
        raise SystemExit(USAGE)
    options, extra = getopt(argv[1:], "", ["out=", "verify"])
    args = dict(options)
    if extra or not args:
        raise SystemExit(USAGE)
    source = Path(argv[0])
    formulas = read_book(source, cached=False)
    data = inputs(formulas)
    caches = read_book(source, cached=True)
    expected = golden(caches[SUMMARY], data.quarters)
    if "--verify" in args and verify(data, expected, (formulas, caches)):
        return 1
    if "--out" in args:
        dest = Path(args["--out"])
        if dest.resolve() == source.resolve():
            raise SystemExit("Output must not overwrite the source workbook")
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text(fixture_json(source, data, expected), encoding="utf-8")
        print(f"Wrote {dest} ({len(data.sites)} sites, {len(data.quarters)} model quarters, "
              f"{len(data.baselineQuarters)} baseline dates, {len(data.catalog)} catalog items)")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:]))
    except (GetoptError, OSError, UnexpectedCell, KeyError) as exc:
        raise SystemExit(f"V15 extraction failed: {exc}") from exc
