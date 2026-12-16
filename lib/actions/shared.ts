import { Prisma, type Site } from "@prisma/client";
import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { buildProfile, buildRateSchedule, TimeUtils, type ProfileRow, type RateRow } from "@/lib/engine";
import type { LineItemCreateSchema, LineItemUpdateSchema, SiteUpdateSchema } from "@/lib/schemas";
import type { ActionFailure } from "@/lib/useServerAction";

// Plain module (no "use server"): helpers shared by the action modules, never exposed as endpoints.

export type Tx = Prisma.TransactionClient;

export const DEFAULT_HORIZON = { horizonStart: "2024Q1", horizonEnd: "2028Q4" } as const;
export const DEFAULT_ASSUMPTIONS = { cooling_overhead: 0.2, inflation_rate: 0.1, purchase_lead_quarters: 1 } as const;
export const DEFAULT_RATE_PER_KWH = 0.1;

export class ActionError extends Error {
    constructor(message: string, readonly fieldErrors?: Record<string, string[]>) {
        super(message);
    }
}

export function invalid(error: z.ZodError): ActionFailure {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of error.issues) {
        const key = issue.path.map(String).join(".") || "_form";
        (fieldErrors[key] ??= []).push(issue.message);
    }
    const first = error.issues[0];
    const where = first?.path.length ? `${first.path.join(".")}: ` : "";
    return { success: false, error: first ? `Invalid input - ${where}${first.message}` : "Invalid input", fieldErrors };
}

export function failure(action: string, e: unknown): ActionFailure {
    if (e instanceof ActionError) return { success: false, error: e.message, fieldErrors: e.fieldErrors };
    if (e instanceof Prisma.PrismaClientKnownRequestError) {
        if (e.code === "P2002") {
            const target = e.meta?.target;
            const fields = Array.isArray(target) ? target.map(String) : typeof target === "string" ? [target] : [];
            return {
                success: false,
                error: `A record with this ${fields.join(", ") || "value"} already exists`,
                fieldErrors: Object.fromEntries(fields.map((f) => [f, ["Already exists"]])),
            };
        }
        if (e.code === "P2025") return { success: false, error: "Record not found" };
        if (e.code === "P2003") return { success: false, error: "A referenced record does not exist or is still in use" };
    }
    console.error(`[${action}]`, e);
    return { success: false, error: e instanceof Error ? e.message : "Operation failed" };
}

export function revalidateScenario(scenarioId: string) {
    revalidatePath("/");
    revalidatePath("/scenarios");
    revalidatePath("/scenarios/compare");
    revalidatePath(`/scenarios/${scenarioId}`);
}

export function revalidateCatalog() {
    revalidatePath("/catalog");
    revalidatePath("/", "layout");
}

export function horizonQuarters(horizon: { horizonStart: string; horizonEnd: string }): string[] {
    return TimeUtils.generateRange(horizon.horizonStart, horizon.horizonEnd);
}

/** Same precedence as Aggregator.aggregateSite: scenario assumption, then the site's own rate. */
export function inflationFor(assumptions: readonly { key: string; value: number }[], site: { inflationRate: number }) {
    return assumptions.find((a) => a.key === "inflation_rate")?.value ?? site.inflationRate;
}

const byQuarter = (a: { quarter: string }, b: { quarter: string }) => a.quarter.localeCompare(b.quarter);
const close = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

/**
 * True when stored rates are exactly what automatic Q3 escalation from `initialRate` produces.
 * Only such schedules are regenerated on rate/inflation edits; imported or event-based
 * schedules (literal sets, fixed factors) cannot be re-derived and are left untouched.
 */
export function isAutomaticSchedule(rows: readonly RateRow[], initialRate: number, inflationRate: number): boolean {
    if (rows.length === 0) return true;
    const sorted = [...rows].sort(byQuarter);
    const quarters = sorted.map((r) => r.quarter);
    if (TimeUtils.diff(quarters[0], quarters[quarters.length - 1]) !== quarters.length - 1) return false;
    const expected = buildRateSchedule({ initialRate, quarters, inflationRate });
    return expected.every((row, i) => close(row.ratePerKwh, sorted[i].ratePerKwh));
}

/** Missing quarters copy the nearest earlier row, else the nearest later row, else `fallback`. */
export function fillMissing<T extends { quarter: string }>(
    rows: readonly T[],
    quarters: readonly string[],
    fallback: (quarter: string) => T,
): T[] {
    const sorted = [...rows].sort(byQuarter);
    const present = new Set(sorted.map((r) => r.quarter));
    return quarters
        .filter((q) => !present.has(q))
        .map((quarter) => {
            const source = sorted.findLast((r) => r.quarter < quarter) ?? sorted.find((r) => r.quarter > quarter);
            return source ? { ...source, quarter } : fallback(quarter);
        });
}

type SiteDefaults = Pick<Site, "totalItCapacityMw" | "baselineItPowerMw" | "baselineMechanicalMw">;

export function defaultProfile(site: SiteDefaults, quarters: readonly string[]): ProfileRow[] {
    return buildProfile({
        quarters,
        totalItCapacityMw: site.totalItCapacityMw,
        legacyItLoadMw: site.baselineItPowerMw,
        mechanicalLoadMw: site.baselineMechanicalMw,
    });
}

const profileData = (siteId: string, row: ProfileRow) => ({
    siteId,
    quarter: row.quarter,
    totalItCapacityMw: row.totalItCapacityMw,
    legacyItLoadMw: row.legacyItLoadMw,
    mechanicalLoadMw: row.mechanicalLoadMw,
    adjustedMwOverride: row.adjustedMwOverride,
});

export async function writeRates(tx: Tx, siteId: string, rows: readonly RateRow[]) {
    await tx.siteQuarterRate.deleteMany({ where: { siteId } });
    if (rows.length) {
        await tx.siteQuarterRate.createMany({
            data: rows.map((r) => ({ siteId, quarter: r.quarter, ratePerKwh: r.ratePerKwh })),
        });
    }
}

type SiteForHorizon = SiteDefaults & Pick<Site, "id" | "electricityRatePerKwh"> & {
    profiles: readonly ProfileRow[];
    rates: readonly RateRow[];
};

/**
 * Rates for a new horizon without changing any retained quarter. Later quarters continue the
 * schedule (automatic ones keep escalating each Q3, custom ones carry the last rate); earlier
 * quarters carry the first rate back.
 */
export function extendRates(
    site: { electricityRatePerKwh: number; rates: readonly RateRow[] },
    quarters: readonly string[],
    inflationRate: number,
): RateRow[] {
    if (site.rates.length === 0) {
        return buildRateSchedule({ initialRate: site.electricityRatePerKwh, quarters, inflationRate });
    }
    const sorted = [...site.rates].sort(byQuarter).map(({ quarter, ratePerKwh }) => ({ quarter, ratePerKwh }));
    const last = sorted[sorted.length - 1];
    const later = quarters.filter((q) => q > last.quarter);
    const continued = isAutomaticSchedule(sorted, site.electricityRatePerKwh, inflationRate)
        ? buildRateSchedule({ initialRate: last.ratePerKwh, quarters: [last.quarter, ...later], inflationRate }).slice(1)
        : later.map((quarter) => ({ quarter, ratePerKwh: last.ratePerKwh }));
    const known = [...sorted, ...continued];
    const inHorizon = new Set(quarters);
    return [
        ...known.filter((r) => inHorizon.has(r.quarter)),
        ...fillMissing(known, quarters, (quarter) => ({ quarter, ratePerKwh: site.electricityRatePerKwh })),
    ].sort(byQuarter);
}

/**
 * Guarantees a profile and rate row for every horizon quarter. Profiles are only added
 * (profile-only dates outside the model horizon are kept); rates outside the horizon are
 * trimmed. The site's initial rate follows the new first quarter so automatic schedules
 * stay recognizable.
 */
export async function syncSiteHorizon(tx: Tx, site: SiteForHorizon, quarters: readonly string[], inflationRate: number) {
    const missing = fillMissing(site.profiles, quarters, (q) => defaultProfile(site, [q])[0]);
    if (missing.length) {
        await tx.siteQuarterProfile.createMany({ data: missing.map((row) => profileData(site.id, row)) });
    }
    const rates = extendRates(site, quarters, inflationRate);
    await writeRates(tx, site.id, rates);
    const initialRate = rates[0]?.ratePerKwh;
    if (initialRate !== undefined && initialRate !== site.electricityRatePerKwh) {
        await tx.site.update({ where: { id: site.id }, data: { electricityRatePerKwh: initialRate } });
    }
}

export function profileCreateData(siteId: string, rows: readonly ProfileRow[]) {
    return rows.map((row) => profileData(siteId, row));
}

export type RateRegeneration = { regenerated: string[]; preserved: string[] };

export async function rescheduleInflation(
    tx: Tx,
    scenario: { id: string; horizonStart: string; horizonEnd: string },
    previous: number | undefined,
    next: number,
): Promise<RateRegeneration> {
    const quarters = horizonQuarters(scenario);
    const sites = await tx.site.findMany({ where: { scenarioId: scenario.id }, include: { rates: true } });
    const result: RateRegeneration = { regenerated: [], preserved: [] };
    for (const site of sites) {
        if (isAutomaticSchedule(site.rates, site.electricityRatePerKwh, previous ?? site.inflationRate)) {
            await writeRates(tx, site.id, buildRateSchedule({ initialRate: site.electricityRatePerKwh, quarters, inflationRate: next }));
            result.regenerated.push(site.name);
        } else {
            result.preserved.push(site.name);
        }
    }
    return result;
}

export type AssumptionKey = keyof typeof DEFAULT_ASSUMPTIONS;

export async function applyAssumptions(
    tx: Tx,
    scenarioId: string,
    values: Partial<Record<AssumptionKey, number>>,
): Promise<RateRegeneration> {
    const scenario = await tx.scenario.findUnique({ where: { id: scenarioId }, include: { assumptions: true } });
    if (!scenario) throw new ActionError("Scenario not found");
    const previousInflation = scenario.assumptions.find((a) => a.key === "inflation_rate")?.value;
    for (const [key, value] of Object.entries(values)) {
        if (value === undefined) continue;
        await tx.assumption.upsert({
            where: { scenarioId_key: { scenarioId, key } },
            create: { scenarioId, key, value },
            update: { value },
        });
    }
    const nextInflation = values.inflation_rate;
    if (nextInflation === undefined || nextInflation === previousInflation) return { regenerated: [], preserved: [] };
    return rescheduleInflation(tx, scenario, previousInflation, nextInflation);
}

type SiteUpdate = z.output<typeof SiteUpdateSchema>;

/**
 * Updates site scalars. Capacity/baseline edits propagate to profile quarters still holding the
 * previous scalar value (per-quarter edits survive); rate/inflation edits regenerate automatic
 * rate schedules only.
 */
export async function applySiteUpdate(tx: Tx, siteId: string, data: SiteUpdate) {
    const site = await tx.site.findUnique({
        where: { id: siteId },
        include: { rates: true, scenario: { include: { assumptions: true } } },
    });
    if (!site) throw new ActionError("Site not found");
    await tx.site.update({ where: { id: siteId }, data });

    const changed = <K extends keyof SiteUpdate & keyof Site>(key: K) =>
        data[key] !== undefined && data[key] !== site[key];
    if (changed("totalItCapacityMw")) {
        await tx.siteQuarterProfile.updateMany({
            where: { siteId, totalItCapacityMw: site.totalItCapacityMw },
            data: { totalItCapacityMw: data.totalItCapacityMw },
        });
    }
    if (changed("baselineItPowerMw")) {
        await tx.siteQuarterProfile.updateMany({
            where: { siteId, legacyItLoadMw: site.baselineItPowerMw },
            data: { legacyItLoadMw: data.baselineItPowerMw },
        });
    }
    if (changed("baselineMechanicalMw")) {
        await tx.siteQuarterProfile.updateMany({
            where: { siteId, mechanicalLoadMw: site.baselineMechanicalMw },
            data: { mechanicalLoadMw: data.baselineMechanicalMw },
        });
    }

    const assumptions = site.scenario.assumptions;
    const previousInflation = inflationFor(assumptions, site);
    const nextInflation = inflationFor(assumptions, { inflationRate: data.inflationRate ?? site.inflationRate });
    const nextRate = data.electricityRatePerKwh ?? site.electricityRatePerKwh;
    let ratesRegenerated = false;
    if ((nextRate !== site.electricityRatePerKwh || nextInflation !== previousInflation) &&
        isAutomaticSchedule(site.rates, site.electricityRatePerKwh, previousInflation)) {
        await writeRates(tx, siteId, buildRateSchedule({
            initialRate: nextRate, quarters: horizonQuarters(site.scenario), inflationRate: nextInflation,
        }));
        ratesRegenerated = true;
    }
    return { scenarioId: site.scenarioId, ratesRegenerated };
}

async function assertCatalogItem(tx: Tx, catalogItemId: string) {
    const item = await tx.catalogItem.findUnique({ where: { id: catalogItemId }, select: { id: true } });
    if (!item) throw new ActionError("Catalog item not found", { catalogItemId: ["Catalog item not found"] });
}

const activityRows = (quarters: readonly string[]) => [...new Set(quarters)].sort().map((quarter) => ({ quarter }));

export async function createLineItemRow(tx: Tx, siteId: string, input: z.output<typeof LineItemCreateSchema>) {
    const site = await tx.site.findUnique({ where: { id: siteId }, select: { scenarioId: true } });
    if (!site) throw new ActionError("Site not found");
    await assertCatalogItem(tx, input.catalogItemId);
    const { activeQuarters, ...fields } = input;
    const created = await tx.lineItem.create({
        data: {
            ...fields,
            siteId,
            activities: activeQuarters?.length ? { create: activityRows(activeQuarters) } : undefined,
        },
    });
    return { scenarioId: site.scenarioId, id: created.id };
}

/** `activeQuarters`, when given, replaces the whole activity mask. */
export async function updateLineItemRow(tx: Tx, id: string, input: z.output<typeof LineItemUpdateSchema>) {
    const existing = await tx.lineItem.findUnique({
        where: { id },
        select: { startQuarter: true, endQuarter: true, site: { select: { scenarioId: true } } },
    });
    if (!existing) throw new ActionError("Line item not found");
    const start = input.startQuarter !== undefined ? input.startQuarter : existing.startQuarter;
    const end = input.endQuarter !== undefined ? input.endQuarter : existing.endQuarter;
    if (start && end && start > end) {
        const message = "endQuarter must not be before startQuarter";
        throw new ActionError(message, { endQuarter: [message] });
    }
    if (input.catalogItemId) await assertCatalogItem(tx, input.catalogItemId);
    const { activeQuarters, ...fields } = input;
    await tx.lineItem.update({ where: { id }, data: fields });
    if (activeQuarters) {
        await tx.lineItemActivity.deleteMany({ where: { lineItemId: id } });
        if (activeQuarters.length) {
            await tx.lineItemActivity.createMany({
                data: activityRows(activeQuarters).map(({ quarter }) => ({ lineItemId: id, quarter })),
            });
        }
    }
    return existing.site.scenarioId;
}
