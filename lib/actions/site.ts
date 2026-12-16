"use server";

import { prisma } from "@/lib/db";
import { buildRateSchedule, type RateRow } from "@/lib/engine";
import {
    IdSchema,
    SiteCreateSchema,
    SiteProfileUpdateSchema,
    SiteRatesSchema,
    SiteUpdateSchema,
    type SiteCreateInput,
    type SiteProfileRowInput,
    type SiteRatesInput,
    type SiteUpdateInput,
} from "@/lib/schemas";
import type { ActionResult } from "@/lib/useServerAction";
import {
    ActionError,
    applySiteUpdate,
    DEFAULT_ASSUMPTIONS,
    DEFAULT_RATE_PER_KWH,
    defaultProfile,
    failure,
    horizonQuarters,
    inflationFor,
    invalid,
    revalidateScenario,
    writeRates,
} from "./shared";

/**
 * Materializes one profile row (from capacity/baseline values) and one rate row per horizon
 * quarter. Without `rateEvents` rates escalate each Q3 by the scenario inflation; with events
 * (even an empty list) only the events change the rate.
 */
export async function createSite(scenarioId: string, input: SiteCreateInput): Promise<ActionResult<{ id: string }>> {
    const parsed = SiteCreateSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const { rateEvents, ...fields } = parsed.data;
    let id: string;
    try {
        const scenario = await prisma.scenario.findUnique({ where: { id: scenarioId }, include: { assumptions: true } });
        if (!scenario) throw new ActionError("Scenario not found");
        const site = {
            ...fields,
            totalItCapacityMw: fields.totalItCapacityMw ?? 0,
            baselineItPowerMw: fields.baselineItPowerMw ?? 0,
            baselineMechanicalMw: fields.baselineMechanicalMw ?? 0,
            electricityRatePerKwh: fields.electricityRatePerKwh ?? DEFAULT_RATE_PER_KWH,
            inflationRate: fields.inflationRate ?? DEFAULT_ASSUMPTIONS.inflation_rate,
        };
        const quarters = horizonQuarters(scenario);
        const created = await prisma.site.create({
            data: {
                ...site,
                scenarioId,
                profiles: { create: defaultProfile(site, quarters) },
                rates: {
                    create: buildRateSchedule({
                        initialRate: site.electricityRatePerKwh,
                        quarters,
                        events: rateEvents,
                        inflationRate: inflationFor(scenario.assumptions, site),
                    }),
                },
            },
            select: { id: true },
        });
        id = created.id;
    } catch (e) {
        return failure("createSite", e);
    }
    revalidateScenario(scenarioId);
    return { success: true, data: { id } };
}

/**
 * Capacity/baseline edits also update profile quarters still at the previous value.
 * `ratesRegenerated` is false when a rate/inflation edit hit a custom schedule; use updateSiteRates.
 */
export async function updateSite(siteId: string, input: SiteUpdateInput): Promise<ActionResult<{ ratesRegenerated: boolean }>> {
    const parsed = SiteUpdateSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    let result: Awaited<ReturnType<typeof applySiteUpdate>>;
    try {
        result = await prisma.$transaction((tx) => applySiteUpdate(tx, siteId, parsed.data));
    } catch (e) {
        return failure("updateSite", e);
    }
    revalidateScenario(result.scenarioId);
    return { success: true, data: { ratesRegenerated: result.ratesRegenerated } };
}

export async function deleteSite(siteId: string): Promise<ActionResult> {
    const parsed = IdSchema.safeParse(siteId);
    if (!parsed.success) return invalid(parsed.error);
    let scenarioId: string;
    try {
        ({ scenarioId } = await prisma.site.delete({ where: { id: parsed.data }, select: { scenarioId: true } }));
    } catch (e) {
        return failure("deleteSite", e);
    }
    revalidateScenario(scenarioId);
    return { success: true };
}

/** Upserts the given quarters; omitted fields keep their stored value (or the site default for new rows). */
export async function updateSiteProfile(siteId: string, rows: SiteProfileRowInput[]): Promise<ActionResult> {
    const parsed = SiteProfileUpdateSchema.safeParse(rows);
    if (!parsed.success) return invalid(parsed.error);
    let scenarioId: string;
    try {
        scenarioId = await prisma.$transaction(async (tx) => {
            const site = await tx.site.findUnique({ where: { id: siteId } });
            if (!site) throw new ActionError("Site not found");
            for (const { quarter, ...row } of parsed.data) {
                await tx.siteQuarterProfile.upsert({
                    where: { siteId_quarter: { siteId, quarter } },
                    create: {
                        siteId,
                        quarter,
                        totalItCapacityMw: row.totalItCapacityMw ?? site.totalItCapacityMw,
                        legacyItLoadMw: row.legacyItLoadMw ?? site.baselineItPowerMw,
                        mechanicalLoadMw: row.mechanicalLoadMw === undefined ? site.baselineMechanicalMw : row.mechanicalLoadMw,
                        adjustedMwOverride: row.adjustedMwOverride ?? null,
                    },
                    update: row,
                });
            }
            return site.scenarioId;
        });
    } catch (e) {
        return failure("updateSiteProfile", e);
    }
    revalidateScenario(scenarioId);
    return { success: true };
}

/** Replaces the whole resolved schedule for the scenario horizon and stores `initialRate` on the site. */
export async function updateSiteRates(siteId: string, input: SiteRatesInput): Promise<ActionResult<RateRow[]>> {
    const parsed = SiteRatesSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const { initialRate, events } = parsed.data;
    let result: { scenarioId: string; rates: RateRow[] };
    try {
        result = await prisma.$transaction(async (tx) => {
            const site = await tx.site.findUnique({
                where: { id: siteId },
                include: { scenario: { include: { assumptions: true } } },
            });
            if (!site) throw new ActionError("Site not found");
            const rates = buildRateSchedule({
                initialRate,
                quarters: horizonQuarters(site.scenario),
                events,
                inflationRate: inflationFor(site.scenario.assumptions, site),
            });
            await tx.site.update({ where: { id: siteId }, data: { electricityRatePerKwh: initialRate } });
            await writeRates(tx, siteId, rates);
            return { scenarioId: site.scenarioId, rates };
        });
    } catch (e) {
        return failure("updateSiteRates", e);
    }
    revalidateScenario(result.scenarioId);
    return { success: true, data: result.rates };
}
