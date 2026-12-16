"use server";

import { prisma } from "@/lib/db";
import type { WhatIfChange } from "@/lib/engine";
import { WhatIfChangesSchema } from "@/lib/schemas";
import type { ActionResult } from "@/lib/useServerAction";
import {
    ActionError,
    applyAssumptions,
    applySiteUpdate,
    createLineItemRow,
    failure,
    invalid,
    revalidateScenario,
    updateLineItemRow,
} from "./shared";

function notInScenario(index: number, field: string): ActionError {
    const message = "Does not belong to this scenario";
    return new ActionError(`Change ${index}: ${field} ${message.toLowerCase()}`, { [`${index}.${field}`]: [message] });
}

/**
 * Persists WhatIfChange[] (lib/engine/whatif.ts) in order, all-or-nothing. Every referenced
 * site/line item must belong to `scenarioId`; line items added earlier in the batch can be
 * modified or removed by later changes.
 */
export async function applyWhatIf(
    scenarioId: string,
    changes: WhatIfChange[],
): Promise<ActionResult<{ applied: number; createdLineItemIds: string[] }>> {
    const parsed = WhatIfChangesSchema.safeParse(changes);
    if (!parsed.success) return invalid(parsed.error);
    let createdLineItemIds: string[];
    try {
        createdLineItemIds = await prisma.$transaction(async (tx) => {
            const scenario = await tx.scenario.findUnique({
                where: { id: scenarioId },
                select: { sites: { select: { id: true, lineItems: { select: { id: true } } } } },
            });
            if (!scenario) throw new ActionError("Scenario not found");
            const siteIds = new Set(scenario.sites.map((s) => s.id));
            const lineItemIds = new Set(scenario.sites.flatMap((s) => s.lineItems.map((l) => l.id)));
            const created: string[] = [];

            for (const [index, change] of parsed.data.entries()) {
                switch (change.type) {
                    case "addLineItem": {
                        const { siteId, activities, ...line } = change.lineItem;
                        if (!siteIds.has(siteId)) throw notInScenario(index, "lineItem.siteId");
                        const { id } = await createLineItemRow(tx, siteId, {
                            ...line,
                            activeQuarters: activities?.map((a) => a.quarter) ?? line.activeQuarters,
                        });
                        lineItemIds.add(id);
                        created.push(id);
                        break;
                    }
                    case "modifyLineItem": {
                        if (!lineItemIds.has(change.lineItemId)) throw notInScenario(index, "lineItemId");
                        const { activities, ...fields } = change.changes;
                        await updateLineItemRow(tx, change.lineItemId, {
                            ...fields,
                            activeQuarters: activities?.map((a) => a.quarter) ?? fields.activeQuarters,
                        });
                        break;
                    }
                    case "removeLineItem": {
                        if (!lineItemIds.has(change.lineItemId)) throw notInScenario(index, "lineItemId");
                        await tx.lineItem.delete({ where: { id: change.lineItemId } });
                        lineItemIds.delete(change.lineItemId);
                        break;
                    }
                    case "modifyAssumption":
                        await applyAssumptions(tx, scenarioId, { [change.key]: change.value });
                        break;
                    case "modifySite":
                        if (!siteIds.has(change.siteId)) throw notInScenario(index, "siteId");
                        await applySiteUpdate(tx, change.siteId, change.changes);
                        break;
                }
            }
            return created;
        });
    } catch (e) {
        return failure("applyWhatIf", e);
    }
    revalidateScenario(scenarioId);
    return { success: true, data: { applied: parsed.data.length, createdLineItemIds } };
}
