"use server";

import type { CatalogItem, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { IdSchema } from "@/lib/schemas";
import type { ActionResult } from "@/lib/useServerAction";
import { failure, invalid } from "./shared";

const EXPORT_VERSION = "2.0";

const exportInclude = {
    assumptions: { select: { key: true, value: true } },
    sites: {
        omit: { scenarioId: true },
        include: {
            profiles: { omit: { siteId: true }, orderBy: { quarter: "asc" } },
            rates: { omit: { siteId: true }, orderBy: { quarter: "asc" } },
            lineItems: {
                omit: { siteId: true },
                include: { activities: { select: { quarter: true }, orderBy: { quarter: "asc" } } },
            },
        },
    },
} satisfies Prisma.ScenarioInclude;

export type ExportedScenario = Prisma.ScenarioGetPayload<{ include: typeof exportInclude }>;

export type ScenarioExport = {
    version: string;
    exportDate: string;
    scenario: ExportedScenario;
    /** Only the catalog items referenced by the scenario's line items. */
    catalogItems: CatalogItem[];
};

export type FullExport = {
    version: string;
    exportDate: string;
    catalogItems: CatalogItem[];
    scenarios: ExportedScenario[];
};

export async function exportScenario(scenarioId: string): Promise<ActionResult<ScenarioExport>> {
    const parsed = IdSchema.safeParse(scenarioId);
    if (!parsed.success) return invalid(parsed.error);
    try {
        const scenario = await prisma.scenario.findUnique({ where: { id: parsed.data }, include: exportInclude });
        if (!scenario) return { success: false, error: "Scenario not found" };
        const catalogIds = [...new Set(scenario.sites.flatMap((s) => s.lineItems.map((l) => l.catalogItemId)))];
        const catalogItems = catalogIds.length
            ? await prisma.catalogItem.findMany({ where: { id: { in: catalogIds } }, orderBy: { name: "asc" } })
            : [];
        return {
            success: true,
            data: { version: EXPORT_VERSION, exportDate: new Date().toISOString(), scenario, catalogItems },
        };
    } catch (e) {
        return failure("exportScenario", e);
    }
}

export async function exportAllScenarios(): Promise<ActionResult<FullExport>> {
    try {
        const [catalogItems, scenarios] = await Promise.all([
            prisma.catalogItem.findMany({ orderBy: { name: "asc" } }),
            prisma.scenario.findMany({ include: exportInclude, orderBy: { createdAt: "desc" } }),
        ]);
        return {
            success: true,
            data: { version: EXPORT_VERSION, exportDate: new Date().toISOString(), catalogItems, scenarios },
        };
    } catch (e) {
        return failure("exportAllScenarios", e);
    }
}
