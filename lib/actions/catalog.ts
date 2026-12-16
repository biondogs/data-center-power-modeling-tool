"use server";

import { prisma } from "@/lib/db";
import {
    CatalogCreateSchema,
    CatalogUpdateSchema,
    IdListSchema,
    type CatalogCreateInput,
    type CatalogUpdateInput,
} from "@/lib/schemas";
import type { ActionResult } from "@/lib/useServerAction";
import { failure, invalid, revalidateCatalog } from "./shared";

export type CatalogDeleteResult = {
    deletedIds: string[];
    failed: { id: string; name?: string; error: string }[];
};

export async function createCatalogItem(input: CatalogCreateInput): Promise<ActionResult<{ id: string }>> {
    const parsed = CatalogCreateSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    let id: string;
    try {
        ({ id } = await prisma.catalogItem.create({ data: parsed.data, select: { id: true } }));
    } catch (e) {
        return failure("createCatalogItem", e);
    }
    revalidateCatalog();
    return { success: true, data: { id } };
}

export async function updateCatalogItem(id: string, input: CatalogUpdateInput): Promise<ActionResult> {
    const parsed = CatalogUpdateSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    try {
        await prisma.catalogItem.update({ where: { id }, data: parsed.data });
    } catch (e) {
        return failure("updateCatalogItem", e);
    }
    revalidateCatalog();
    return { success: true };
}

/**
 * Deletes every unused item in one transaction. Missing and in-use items are refused and
 * reported per item in `data.failed`; the call itself still succeeds.
 */
export async function deleteCatalogItems(ids: string[]): Promise<ActionResult<CatalogDeleteResult>> {
    const parsed = IdListSchema.safeParse(ids);
    if (!parsed.success) return invalid(parsed.error);
    const requested = [...new Set(parsed.data)];
    let result: CatalogDeleteResult;
    try {
        result = await prisma.$transaction(async (tx) => {
            const items = await tx.catalogItem.findMany({
                where: { id: { in: requested } },
                select: { id: true, name: true, _count: { select: { lineItems: true } } },
            });
            const byId = new Map(items.map((item) => [item.id, item]));
            const outcome: CatalogDeleteResult = { deletedIds: [], failed: [] };
            for (const id of requested) {
                const item = byId.get(id);
                if (!item) {
                    outcome.failed.push({ id, error: `Item not found: ${id}` });
                } else if (item._count.lineItems > 0) {
                    outcome.failed.push({
                        id,
                        name: item.name,
                        error: `Cannot delete "${item.name}" - it's in use by ${item._count.lineItems} line item(s)`,
                    });
                } else {
                    outcome.deletedIds.push(id);
                }
            }
            if (outcome.deletedIds.length) {
                await tx.catalogItem.deleteMany({ where: { id: { in: outcome.deletedIds } } });
            }
            return outcome;
        });
    } catch (e) {
        return failure("deleteCatalogItems", e);
    }
    if (result.deletedIds.length) revalidateCatalog();
    return { success: true, data: result };
}
