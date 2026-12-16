import { prisma } from "@/lib/db";
import { projectScenario, scenarioDetailsInclude } from "./projection";

export async function getCatalogItems() {
    return prisma.catalogItem.findMany({ orderBy: { name: "asc" } });
}

export async function getScenarios() {
    return prisma.scenario.findMany({
        orderBy: { createdAt: "desc" },
        include: { ...scenarioDetailsInclude, _count: { select: { sites: true } } },
    });
}

export async function getScenarioById(id: string) {
    return prisma.scenario.findUnique({ where: { id }, include: scenarioDetailsInclude });
}

export async function getScenarioWithProjection(id: string) {
    const scenario = await getScenarioById(id);
    return scenario && { scenario, projection: projectScenario(scenario) };
}

export async function getScenariosWithProjections() {
    const scenarios = await getScenarios();
    return scenarios.map((scenario) => ({ scenario, projection: projectScenario(scenario) }));
}
