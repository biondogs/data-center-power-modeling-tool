import type { Site } from "@prisma/client";
import { CapacityAnalyzer, type CapacityConstraint, type SiteCapacityStatus } from "@/lib/engine/capacity";
import type { SiteProjection } from "@/lib/engine/aggregator";
import { activityMask, linePowerMw, Projector, type Deployment, type ProjectorSettings } from "@/lib/engine/projector";
import { buildRateSchedule, type RateEvent, type RateRow } from "@/lib/engine/schedule";
import { TimeUtils } from "@/lib/engine/time";
import type { ScenarioWithDetails } from "@/lib/services/projection";
import { formatMw, formatNumber, formatPercent, formatQuarterRange, plural } from "./format";

// Pure view-model helpers for the scenario workspace: no React, no I/O.

export type WorkspaceSite = ScenarioWithDetails["sites"][number];
export type WorkspaceLine = WorkspaceSite["lineItems"][number];

/** What the engine assumes when a scenario has no row for an assumption. */
export const ASSUMPTION_FALLBACKS = { cooling_overhead: 0.2, inflation_rate: 0.1, purchase_lead_quarters: 1 } as const;
export type AssumptionKey = keyof typeof ASSUMPTION_FALLBACKS;

export function assumptionValue(
    assumptions: readonly { key: string; value: number }[],
    key: AssumptionKey,
    fallback: number = ASSUMPTION_FALLBACKS[key],
): number {
    return assumptions.find((a) => a.key === key)?.value ?? fallback;
}

export function settingsRows(projection: readonly SiteProjection[], profiles: WorkspaceSite["profiles"]) {
    const stored = new Map(profiles.map((row) => [row.quarter, row]));
    return projection.map((point) => ({
        quarter: point.quarter,
        rate: point.electricityRatePerKwh,
        // A recorded null means blank in Settings, even though Report counts it as zero.
        profile: stored.get(point.quarter) ?? {
            totalItCapacityMw: point.totalItCapacityMw,
            legacyItLoadMw: point.baselineItPowerMw,
            mechanicalLoadMw: point.mechanicalLoadMw,
        },
    }));
}

export function projectorSettings(scenario: Pick<ScenarioWithDetails, "horizonStart" | "horizonEnd" | "assumptions">): ProjectorSettings {
    return {
        horizonStart: scenario.horizonStart,
        horizonEnd: scenario.horizonEnd,
        purchaseLeadQuarters: assumptionValue(scenario.assumptions, "purchase_lead_quarters"),
    };
}

/** Sites carry no position or creation date, so name order is the only stable order. */
export function sortSites<T extends { name: string }>(sites: readonly T[]): T[] {
    return [...sites].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

/** Workbook rows keep their sheet order; rows added in the app follow in creation order. */
export function sortLines(lines: readonly WorkspaceLine[]): WorkspaceLine[] {
    return [...lines].sort((a, b) =>
        (a.sourceRow ?? Infinity) - (b.sourceRow ?? Infinity) ||
        a.createdAt.getTime() - b.createdAt.getTime() ||
        a.id.localeCompare(b.id));
}

export type QuarterRun = { start: string; end: string };

/** Contiguous runs of a sorted quarter list. */
export function quarterRuns(sorted: readonly string[]): QuarterRun[] {
    const runs: QuarterRun[] = [];
    for (const quarter of sorted) {
        const last = runs[runs.length - 1];
        if (last && TimeUtils.diff(last.end, quarter) === 1) last.end = quarter;
        else runs.push({ start: quarter, end: quarter });
    }
    return runs;
}

export const describeRuns = (runs: readonly QuarterRun[]) =>
    runs.map((run) => formatQuarterRange(run.start, run.end)).join(", ");

export type LineSchedule = {
    /** How the schedule is stored: an explicit quarter set, a start/end range, or neither. */
    kind: "quarters" | "range" | "unscheduled";
    /** One flag per horizon quarter. */
    active: boolean[];
    activeCount: number;
    /** The stored schedule as contiguous runs; `end: null` runs with no end quarter. */
    runs: { start: string; end: string | null }[];
    first: string | null;
    /** Last active quarter; null when the range has no end or nothing is scheduled. */
    last: string | null;
};

export function lineSchedule(line: Deployment & Pick<WorkspaceLine,"activities">, quarters: readonly string[]): LineSchedule {
    const active = activityMask(line, quarters);
    const activeCount = active.filter(Boolean).length;
    const mask = [...new Set(line.activities.map((a) => a.quarter))].sort();
    if (mask.length) {
        const runs = quarterRuns(mask);
        return { kind: "quarters", active, activeCount, runs, first: mask[0], last: mask[mask.length - 1] };
    }
    if (line.startQuarter) {
        return {
            kind: "range", active, activeCount,
            runs: [{ start: line.startQuarter, end: line.endQuarter }],
            first: line.startQuarter, last: line.endQuarter,
        };
    }
    return { kind: "unscheduled", active, activeCount, runs: [], first: null, last: null };
}

export function describeSchedule(schedule: LineSchedule): string {
    if (schedule.kind === "unscheduled") return "Not scheduled";
    return schedule.runs
        .map((run) => (run.end === null ? `From ${run.start}, no end` : formatQuarterRange(run.start, run.end)))
        .join(", ");
}

export type LineMetrics = {
    powerMw: number;
    blocks: number;
    /** Dollars paid each time the line switches on, after the capex weight. */
    purchaseCost: number;
    /** Purchases that fall inside the horizon, booked ahead of go-live by the purchase lead. */
    purchases: { quarter: string; capex: number }[];
    capexInHorizon: number;
};

export function lineMetrics(line: WorkspaceLine, settings: ProjectorSettings): LineMetrics {
    const purchases = Projector.projectLineItem(line, settings)
        .filter((point) => point.capex > 0)
        .map((point) => ({ quarter: point.quarter, capex: point.capex }));
    return {
        powerMw: linePowerMw(line),
        blocks: line.quantity / (line.catalogItem.serversPerBlock || 1),
        purchaseCost: line.quantity * line.catalogItem.cost * line.capexWeight,
        purchases,
        capexInHorizon: purchases.reduce((sum, purchase) => sum + purchase.capex, 0),
    };
}

/** Same definition as CapacityAnalyzer: a zero limit with load on it is over, not unknown. */
export const utilizationOf = (point: Pick<SiteProjection, "totalItPowerMw" | "totalItCapacityMw">) =>
    point.totalItCapacityMw ? point.totalItPowerMw / point.totalItCapacityMw : point.totalItPowerMw > 0 ? Infinity : 0;

export type PowerSummary = {
    peak: SiteProjection | null;
    /** Quarter with the highest share of the IT limit in use. */
    tightest: SiteProjection | null;
    totalUtility: number;
    totalCapex: number;
    purchaseQuarters: number;
};

export function powerSummary(projection: readonly SiteProjection[]): PowerSummary {
    let peak: SiteProjection | null = null;
    let tightest: SiteProjection | null = null;
    let totalUtility = 0, totalCapex = 0, purchaseQuarters = 0;
    for (const point of projection) {
        if (!peak || point.totalItPowerMw > peak.totalItPowerMw) peak = point;
        if (!tightest || utilizationOf(point) > utilizationOf(tightest)) tightest = point;
        totalUtility += point.utilityCost;
        totalCapex += point.capex;
        if (point.capex > 0) purchaseQuarters += 1;
    }
    return { peak, tightest, totalUtility, totalCapex, purchaseQuarters };
}

/** The all-sites total has only a power limit, so every other constraint is switched off. */
const ALL_SITES: Site = {
    id: "all", scenarioId: "", name: "All sites",
    totalItCapacityMw: 0, electricalCapacityMw: 0, liquidCoolingCapacityKw: 0, airCoolingCapacityKw: 0,
    totalRackSpaceU: 0, usedRackSpaceU: 0, electricityRatePerKwh: 0, electricityRatePerKwy: null, inflationRate: 0,
    baselineItPowerMw: 0, baselineMechanicalMw: 0, baselineLiquidCoolingKw: 0, baselineAirCoolingKw: 0, baselineElectricalKw: 0,
};

/** Capacity status per quarter of the profile; pass no site for the all-sites total. */
export function capacityStatus(projection: readonly SiteProjection[], site: Site = ALL_SITES): SiteCapacityStatus {
    return CapacityAnalyzer.analyzeSiteCapacity(site, [...projection]);
}

export type CapacityAlert = { key: string; level: CapacityConstraint["status"]; title: string; detail: string };

const CONSTRAINT_LABELS: Record<string, string> = {
    "IT Power Capacity": "IT power",
    "Electrical Infrastructure": "Electrical load",
    "Rack Space": "Rack space",
    "Liquid Cooling": "Liquid cooling",
    "Air Cooling": "Air cooling",
};

export function capacityAlerts(status: SiteCapacityStatus): CapacityAlert[] {
    return status.constraints.map((constraint) => {
        const label = CONSTRAINT_LABELS[constraint.name] ?? constraint.name;
        const amount = (value: number) => (constraint.type === "rack" ? `${formatNumber(value)} U` : formatMw(value));
        const peak = `${amount(constraint.used)} against a limit of ${amount(constraint.limit)}`;
        const over = constraint.quartersOverLimit;
        if (constraint.status === "critical") {
            return {
                key: constraint.name, level: "critical",
                title: `${label} is at or over the limit in ${plural(over.length, "quarter")}`,
                detail: `${describeRuns(quarterRuns(over))}. Tightest quarter: ${peak}.`,
            };
        }
        const share = formatPercent(constraint.utilization);
        return constraint.status === "warning"
            ? { key: constraint.name, level: "warning", title: `${label} reaches ${share} of the limit`, detail: `Tightest quarter: ${peak}.` }
            : { key: constraint.name, level: "ok", title: `${label} stays within the limit in every quarter`, detail: `Tightest quarter: ${share} in use, ${peak}.` };
    });
}

export type ActualsVariance = {
    recorded: boolean;
    /** Quarters late (+) or early (-); null when either side is unknown. */
    startSlip: number | null;
    endSlip: number | null;
    /** Servers over (+) or short (-) of plan. */
    quantityDelta: number | null;
    onPlan: boolean;
};

export function actualsVariance(
    line: Pick<WorkspaceLine, "quantity" | "actualStartQuarter" | "actualEndQuarter" | "actualQuantity">,
    schedule: Pick<LineSchedule, "first" | "last">,
): ActualsVariance {
    const recorded = line.actualStartQuarter !== null || line.actualEndQuarter !== null || line.actualQuantity !== null;
    const startSlip = line.actualStartQuarter && schedule.first ? TimeUtils.diff(schedule.first, line.actualStartQuarter) : null;
    const endSlip = line.actualEndQuarter && schedule.last ? TimeUtils.diff(schedule.last, line.actualEndQuarter) : null;
    const quantityDelta = line.actualQuantity === null ? null : line.actualQuantity - line.quantity;
    const comparable = (line.actualStartQuarter === null || startSlip !== null)
        && (line.actualEndQuarter === null || endSlip !== null);
    return { recorded, startSlip, endSlip, quantityDelta, onPlan: recorded && comparable && !startSlip && !endSlip && !quantityDelta };
}

export function describeVariance(variance: ActualsVariance): string[] {
    if (!variance.recorded) return [];
    if (variance.onPlan) return ["On plan"];
    const parts: string[] = [];
    const slip = (quarters: number, verb: string) =>
        `${verb} ${plural(Math.abs(quarters), "quarter")} ${quarters > 0 ? "late" : "early"}`;
    if (variance.startSlip) parts.push(slip(variance.startSlip, "Started"));
    if (variance.endSlip) parts.push(slip(variance.endSlip, "Ended"));
    if (variance.quantityDelta) {
        parts.push(`${plural(Math.abs(variance.quantityDelta), "server")} ${variance.quantityDelta > 0 ? "over" : "short"}`);
    }
    return parts.length ? parts : ["No matching planned date"];
}

const sameRate = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

/**
 * True when the stored rates are what yearly Q3 escalation from `initialRate` produces. The
 * server applies the same test before it regenerates a schedule on an inflation change, so the
 * what-if preview has to agree with it.
 */
export function isAutoEscalated(rates: readonly RateRow[], initialRate: number, inflationRate: number): boolean {
    if (rates.length === 0) return true;
    const sorted = [...rates].sort((a, b) => a.quarter.localeCompare(b.quarter));
    const quarters = sorted.map((row) => row.quarter);
    if (TimeUtils.diff(quarters[0], quarters[quarters.length - 1]) !== quarters.length - 1) return false;
    return buildRateSchedule({ initialRate, quarters, inflationRate })
        .every((row, i) => sameRate(row.ratePerKwh, sorted[i].ratePerKwh));
}

/** The rate events that reproduce a per-quarter rate column: one literal step per change. */
export function rateEventsFrom(rows: readonly RateRow[]): RateEvent[] {
    return rows.flatMap((row, i) =>
        i > 0 && row.ratePerKwh !== rows[i - 1].ratePerKwh
            ? [{ quarter: row.quarter, kind: "set" as const, value: row.ratePerKwh }]
            : []);
}
