"use server";

import { prisma } from "@/lib/db";
import {
    ActualsSchema,
    IdSchema,
    LineItemCreateSchema,
    LineItemUpdateSchema,
    type ActualsInput,
    type LineItemCreateInput,
    type LineItemUpdateInput,
} from "@/lib/schemas";
import type { ActionResult } from "@/lib/useServerAction";
import { ActionError, createLineItemRow, failure, invalid, revalidateScenario, updateLineItemRow } from "./shared";

export async function addLineItem(siteId: string, input: LineItemCreateInput): Promise<ActionResult<{ id: string }>> {
    const parsed = LineItemCreateSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    let created: { scenarioId: string; id: string };
    try {
        created = await prisma.$transaction((tx) => createLineItemRow(tx, siteId, parsed.data));
    } catch (e) {
        return failure("addLineItem", e);
    }
    revalidateScenario(created.scenarioId);
    return { success: true, data: { id: created.id } };
}

/** `activeQuarters`, when given, replaces the activity mask; `[]` clears it so start/end apply. */
export async function updateLineItem(id: string, input: LineItemUpdateInput): Promise<ActionResult> {
    const parsed = LineItemUpdateSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    let scenarioId: string;
    try {
        scenarioId = await prisma.$transaction((tx) => updateLineItemRow(tx, id, parsed.data));
    } catch (e) {
        return failure("updateLineItem", e);
    }
    revalidateScenario(scenarioId);
    return { success: true };
}

export async function deleteLineItem(id: string): Promise<ActionResult> {
    const parsed = IdSchema.safeParse(id);
    if (!parsed.success) return invalid(parsed.error);
    let scenarioId: string;
    try {
        const deleted = await prisma.lineItem.delete({
            where: { id: parsed.data },
            select: { site: { select: { scenarioId: true } } },
        });
        scenarioId = deleted.site.scenarioId;
    } catch (e) {
        return failure("deleteLineItem", e);
    }
    revalidateScenario(scenarioId);
    return { success: true };
}

export async function updateActuals(id: string, input: ActualsInput): Promise<ActionResult> {
    const parsed = ActualsSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const data = parsed.data;
    let scenarioId: string;
    try {
        scenarioId = await prisma.$transaction(async (tx) => {
            const existing = await tx.lineItem.findUnique({
                where: { id },
                select: { actualStartQuarter: true, actualEndQuarter: true, site: { select: { scenarioId: true } } },
            });
            if (!existing) throw new ActionError("Line item not found");
            const start = data.actualStartQuarter !== undefined ? data.actualStartQuarter : existing.actualStartQuarter;
            const end = data.actualEndQuarter !== undefined ? data.actualEndQuarter : existing.actualEndQuarter;
            if (start && end && start > end) {
                const message = "actualEndQuarter must not be before actualStartQuarter";
                throw new ActionError(message, { actualEndQuarter: [message] });
            }
            await tx.lineItem.update({ where: { id }, data });
            return existing.site.scenarioId;
        });
    } catch (e) {
        return failure("updateActuals", e);
    }
    revalidateScenario(scenarioId);
    return { success: true };
}
