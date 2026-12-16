"use server";

import { redirect } from "next/navigation";
import type { z } from "zod";
import { prisma } from "@/lib/db";
import { buildRateSchedule } from "@/lib/engine";
import {
    ASSUMPTION_KEYS,
    AssumptionsSchema,
    IdListSchema,
    IdSchema,
    ScenarioCreateSchema,
    ScenarioUpdateSchema,
    type AssumptionsInput,
    type ScenarioUpdateInput,
} from "@/lib/schemas";
import type { ActionResult } from "@/lib/useServerAction";
import {
    ActionError,
    applyAssumptions,
    DEFAULT_ASSUMPTIONS,
    DEFAULT_HORIZON,
    DEFAULT_RATE_PER_KWH,
    defaultProfile,
    failure,
    horizonQuarters,
    inflationFor,
    invalid,
    revalidateScenario,
    syncSiteHorizon,
    type AssumptionKey,
    type RateRegeneration,
} from "./shared";

type ScenarioCreate = z.output<typeof ScenarioCreateSchema>;
type Horizon = { horizonStart: string; horizonEnd: string };

function formText(formData: FormData, key: string): string | undefined {
    const value = formData.get(key);
    return typeof value === "string" && value.trim() !== "" ? value : undefined;
}

function assertHorizon(horizon: Horizon) {
    if (horizon.horizonStart > horizon.horizonEnd) {
        const message = "horizonEnd must not be before horizonStart";
        throw new ActionError(message, { horizonEnd: [message] });
    }
}

async function createBlankScenario(input: ScenarioCreate): Promise<string> {
    const horizon = {
        horizonStart: input.horizonStart ?? DEFAULT_HORIZON.horizonStart,
        horizonEnd: input.horizonEnd ?? DEFAULT_HORIZON.horizonEnd,
    };
    assertHorizon(horizon);
    const quarters = horizonQuarters(horizon);
    const inflationRate = DEFAULT_ASSUMPTIONS.inflation_rate;
    const scenario = await prisma.scenario.create({
        data: {
            name: input.name,
            description: input.description,
            ...horizon,
            assumptions: {
                create: Object.entries(DEFAULT_ASSUMPTIONS).map(([key, value]) => ({ key, value })),
            },
            sites: {
                create: [{
                    name: "Site 1",
                    electricityRatePerKwh: DEFAULT_RATE_PER_KWH,
                    inflationRate,
                    profiles: {
                        create: defaultProfile({ totalItCapacityMw: 0, baselineItPowerMw: 0, baselineMechanicalMw: 0 }, quarters),
                    },
                    rates: { create: buildRateSchedule({ initialRate: DEFAULT_RATE_PER_KWH, quarters, inflationRate }) },
                }],
            },
        },
        select: { id: true },
    });
    return scenario.id;
}

async function cloneScenario(sourceId: string, input: ScenarioCreate): Promise<string> {
    const source = await prisma.scenario.findUnique({
        where: { id: sourceId },
        include: {
            assumptions: { select: { key: true, value: true } },
            sites: {
                omit: { id: true, scenarioId: true },
                include: {
                    profiles: { omit: { siteId: true } },
                    rates: { omit: { siteId: true } },
                    lineItems: {
                        omit: { id: true, siteId: true, createdAt: true, updatedAt: true },
                        include: { activities: { select: { quarter: true } } },
                    },
                },
            },
        },
    });
    if (!source) throw new ActionError("Source scenario not found", { cloneFromId: ["Source scenario not found"] });
    const scenario = await prisma.scenario.create({
        data: {
            name: input.name,
            description: input.description ?? source.description,
            isBase: false,
            horizonStart: source.horizonStart,
            horizonEnd: source.horizonEnd,
            sourceVersion: source.sourceVersion,
            sourceSha256: source.sourceSha256,
            assumptions: { create: source.assumptions },
            sites: {
                create: source.sites.map(({ profiles, rates, lineItems, ...site }) => ({
                    ...site,
                    profiles: { create: profiles },
                    rates: { create: rates },
                    lineItems: {
                        create: lineItems.map(({ activities, ...line }) => ({ ...line, activities: { create: activities } })),
                    },
                })),
            },
        },
        select: { id: true },
    });
    return scenario.id;
}

/**
 * Form fields: name, description?, horizonStart?, horizonEnd?, cloneFromId?.
 * A blank scenario gets default assumptions and one editable "Site 1" with zero capacity;
 * a clone deep-copies sites, profiles, rates, line items (with masks, overrides, weights,
 * actuals) and assumptions. Redirects to the new scenario on success.
 */
export async function createScenario(formData: FormData): Promise<ActionResult<{ id: string }>> {
    const parsed = ScenarioCreateSchema.safeParse({
        name: formText(formData, "name") ?? "",
        description: formText(formData, "description"),
        horizonStart: formText(formData, "horizonStart"),
        horizonEnd: formText(formData, "horizonEnd"),
        cloneFromId: formText(formData, "cloneFromId"),
    });
    if (!parsed.success) return invalid(parsed.error);

    let id: string;
    try {
        id = parsed.data.cloneFromId
            ? await cloneScenario(parsed.data.cloneFromId, parsed.data)
            : await createBlankScenario(parsed.data);
    } catch (e) {
        return failure("createScenario", e);
    }
    revalidateScenario(id);
    redirect(`/scenarios/${id}`);
}

/** Horizon changes add profile/rate rows for new quarters and trim rates outside the horizon. */
export async function updateScenario(id: string, input: ScenarioUpdateInput): Promise<ActionResult<{ id: string }>> {
    const parsed = ScenarioUpdateSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const data = parsed.data;
    try {
        await prisma.$transaction(async (tx) => {
            const scenario = await tx.scenario.findUnique({
                where: { id },
                include: { assumptions: true, sites: { include: { profiles: true, rates: true } } },
            });
            if (!scenario) throw new ActionError("Scenario not found");
            const horizon = {
                horizonStart: data.horizonStart ?? scenario.horizonStart,
                horizonEnd: data.horizonEnd ?? scenario.horizonEnd,
            };
            assertHorizon(horizon);
            await tx.scenario.update({ where: { id }, data });
            if (horizon.horizonStart !== scenario.horizonStart || horizon.horizonEnd !== scenario.horizonEnd) {
                const quarters = horizonQuarters(horizon);
                for (const site of scenario.sites) {
                    await syncSiteHorizon(tx, site, quarters, inflationFor(scenario.assumptions, site));
                }
            }
        });
    } catch (e) {
        return failure("updateScenario", e);
    }
    revalidateScenario(id);
    return { success: true, data: { id } };
}

export async function deleteScenario(id: string): Promise<ActionResult> {
    const parsed = IdSchema.safeParse(id);
    if (!parsed.success) return invalid(parsed.error);
    try {
        await prisma.scenario.delete({ where: { id: parsed.data } });
    } catch (e) {
        return failure("deleteScenario", e);
    }
    revalidateScenario(parsed.data);
    return { success: true };
}

export async function deleteScenarios(ids: string[]): Promise<ActionResult<{ deletedCount: number }>> {
    const parsed = IdListSchema.safeParse(ids);
    if (!parsed.success) return invalid(parsed.error);
    let deletedCount: number;
    try {
        ({ count: deletedCount } = await prisma.scenario.deleteMany({ where: { id: { in: parsed.data } } }));
    } catch (e) {
        return failure("deleteScenarios", e);
    }
    parsed.data.forEach(revalidateScenario);
    return { success: true, data: { deletedCount } };
}

/**
 * Changing inflation regenerates automatic rate schedules; imported/event-based schedules
 * are preserved and listed in `data.preserved` (edit them with updateSiteRates).
 */
export async function updateScenarioAssumptions(
    scenarioId: string,
    input: AssumptionsInput,
): Promise<ActionResult<RateRegeneration>> {
    const parsed = AssumptionsSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const values: Partial<Record<AssumptionKey, number>> = {};
    for (const [field, key] of Object.entries(ASSUMPTION_KEYS) as [keyof typeof ASSUMPTION_KEYS, AssumptionKey][]) {
        values[key] = parsed.data[field];
    }
    let rates: RateRegeneration;
    try {
        rates = await prisma.$transaction((tx) => applyAssumptions(tx, scenarioId, values));
    } catch (e) {
        return failure("updateScenarioAssumptions", e);
    }
    revalidateScenario(scenarioId);
    return { success: true, data: rates };
}
