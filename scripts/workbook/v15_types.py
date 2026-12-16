"""V15 layout and serializable domain values. No dependency on Excel or the app."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Final

SUMMARY: Final = "Model Summary"
BLOCKS: Final = "Power Blocks"
BASELINE: Final = "Baseline Power"
SUMMARY_COLS: Final = "EFGHIJKLMNOPQRSTUVWX"
SITE_COLS: Final = (*"KLMNOPQRSTUVWXYZ", "AA", "AB", "AC", "AD")
RATE_COLS: Final = (*"STUVWXYZ", *(f"A{c}" for c in "ABCDEFGHIJKL"))
FACILITIES: Final = ("MARCC", "IDIES", "Mt. Wash", "BayView+")
KINDS: Final = ("GPU", "CPU", "Hdisk", "Sdisk")

Value = float | str
Cells = dict[str, Value]
Quarters = tuple[str, ...]
Schedule = dict[str, float]


@dataclass(frozen=True, slots=True)
class Layout:
    """Helper sources are ordered *multisets*, not a range of deployment IDs."""

    name: str
    rate: str
    facilities: tuple[int, ...]
    last_line: int
    capex_row: int
    sources: tuple[int, ...]
    omitted_copies: tuple[str, ...] = ()

    @property
    def count_row(self) -> int:
        return self.capex_row + 50


LAYOUTS: Final = (
    Layout(
        "BayView", "Bayview", (0, 3), 76, 103,
        (*range(52, 57), *range(58, 64), *range(63, 77)), ("D118",),
    ),
    Layout("Mt.Wash", "MTW", (2,), 74, 102, tuple(range(51, 73))),
    Layout("Bloomberg", "MTW", (1,), 74, 102, tuple(range(51, 72))),
)


@dataclass(frozen=True, slots=True)
class Assumptions:
    inflationRate: float
    coolingOverhead: float


@dataclass(frozen=True, slots=True)
class RatePlan:
    initialPerKwh: float
    overrides: Schedule
    inflationQuarters: Quarters
    fixedFactors: Schedule

    def schedule(self, quarters: Quarters, inflation: float) -> Schedule:
        """Resolve level changes, not a fractional annual growth curve."""
        result: Schedule = {}
        rate = self.initialPerKwh
        for q in quarters:
            rate = self.overrides.get(q, rate)
            rate *= 1 + inflation if q in self.inflationQuarters else self.fixedFactors.get(q, 1)
            result[q] = rate
        return result


@dataclass(frozen=True, slots=True)
class CatalogItem:
    sourceRow: int
    name: str
    type: str
    vendor: str
    pricePerServer: float
    powerKwPerServer: float
    capacityPerServer: float
    serversPerBlock: float
    capacityUnit: str


@dataclass(frozen=True, slots=True)
class Facility:
    totalItCapacityMw: float
    legacyItLoadMw: float
    mechanicalLoadMw: float | None


@dataclass(frozen=True, slots=True)
class Profile(Facility):
    components: dict[str, Facility]
    exemptLineRows: tuple[int, ...]
    adjustedMwOverride: float | None


@dataclass(frozen=True, slots=True)
class LineItem:
    sourceRow: int
    catalogName: str
    quantityServers: float
    projectTag: str | None
    startQuarter: str | None
    endQuarter: str | None
    activeQuarters: Quarters
    powerMwOverride: float | None
    typeOverride: str | None
    capacityOverride: float | None
    capexWeight: int
    capacityWeight: int


@dataclass(frozen=True, slots=True)
class EmptySlot:
    """Only for auditing text/zero results in the Excel template."""

    sourceRow: int
    unitsCell: str | None
    projectCell: str | None
    activeQuarters: Quarters


@dataclass(frozen=True, slots=True)
class Site:
    name: str
    ratePlan: str
    rateSchedule: Schedule
    profile: dict[str, Profile]
    lineItems: tuple[LineItem, ...]
    emptySlots: tuple[EmptySlot, ...]


@dataclass(frozen=True, slots=True)
class Inputs:
    quarters: Quarters
    baselineQuarters: Quarters
    assumptions: Assumptions
    catalog: tuple[CatalogItem, ...]
    ratePlans: dict[str, RatePlan]
    sites: tuple[Site, ...]


@dataclass(frozen=True, slots=True)
class Capacity:
    GPU: float
    core: float
    PB: float


@dataclass(frozen=True, slots=True)
class Observation:
    powerMw: float
    adjustedMw: float
    utilityK: float
    capexM: float  # Raw Summary 76:79, labelled $M but numerically $K.
    capacity: Capacity


Series = dict[str, Observation]
Results = dict[str, Series]
