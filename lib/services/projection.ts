import type { Assumption, Prisma, Site } from "@prisma/client";
import {
    Aggregator,
    type Deployment,
    type ProfileRow,
    type ProjectorSettings,
    type RateRow,
    type SiteInput,
    type SiteProjection,
} from "@/lib/engine";

// Pure (type-only Prisma imports): safe in server pages and client components alike.

export const scenarioDetailsInclude = {
    sites: {
        include: {
            lineItems: {
                include: {
                    catalogItem: true,
                    activities: { select: { quarter: true }, orderBy: { quarter: "asc" } },
                },
            },
            profiles: { orderBy: { quarter: "asc" } },
            rates: { orderBy: { quarter: "asc" } },
        },
    },
    assumptions: true,
} satisfies Prisma.ScenarioInclude;

export type ScenarioWithDetails = Prisma.ScenarioGetPayload<{ include: typeof scenarioDetailsInclude }>;

type ProjectableSite = Pick<Site, "id" | "name" | "totalItCapacityMw" | "baselineItPowerMw" |
    "baselineMechanicalMw" | "electricityRatePerKwh" | "inflationRate"> & {
    profiles: readonly ProfileRow[];
    rates: readonly RateRow[];
    lineItems: readonly (Deployment & Pick<Required<Deployment>, "activities">)[];
};

export type ProjectableScenario = {
    horizonStart: string;
    horizonEnd: string;
    assumptions: readonly Pick<Assumption, "key" | "value">[];
    sites: readonly ProjectableSite[];
};

export type ScenarioProjection = {
    settings: ProjectorSettings;
    sites: Record<string, SiteProjection[]>;
    siteNames: Record<string, string>;
    totals: SiteProjection[];
};

/** Stored rows -> engine input; field-for-field the mapping used by lib/engine/golden.test.ts. */
export function toSiteInput(site: ProjectableSite): SiteInput {
    return {
        totalItCapacityMw: site.totalItCapacityMw,
        baselineItPowerMw: site.baselineItPowerMw,
        baselineMechanicalMw: site.baselineMechanicalMw,
        electricityRatePerKwh: site.electricityRatePerKwh,
        inflationRate: site.inflationRate,
        profiles: site.profiles,
        rates: site.rates,
        lineItems: site.lineItems.map((line) => ({
            quantity: line.quantity,
            startQuarter: line.startQuarter,
            endQuarter: line.endQuarter,
            projectTag: line.projectTag,
            typeOverride: line.typeOverride,
            powerMwOverride: line.powerMwOverride,
            capacityOverride: line.capacityOverride,
            capexWeight: line.capexWeight,
            capacityWeight: line.capacityWeight,
            utilityExempt: line.utilityExempt,
            activities: line.activities,
            catalogItem: line.catalogItem,
        })),
    };
}

function addInto(target: Record<string, number>, source: Record<string, number>) {
    for (const [key, value] of Object.entries(source)) target[key] = (target[key] ?? 0) + value;
}

/** Sums aligned per-site series; the rate is the adjusted-power-weighted mean. */
export function sumSiteProjections(series: readonly SiteProjection[][]): SiteProjection[] {
    if (series.length === 0) return [];
    return series[0].map((first, i) => {
        const points = series.map((s) => s[i]);
        const sum = (pick: (p: SiteProjection) => number) => points.reduce((total, p) => total + pick(p), 0);
        const capacity: Record<string, number> = {};
        const diskPB = { Hdisk: 0, Sdisk: 0 };
        const projects: NonNullable<SiteProjection["projectBreakdown"]> = {};
        for (const p of points) {
            addInto(capacity, p.capacity);
            diskPB.Hdisk += p.diskPB.Hdisk;
            diskPB.Sdisk += p.diskPB.Sdisk;
            for (const [tag, project] of Object.entries(p.projectBreakdown ?? {})) {
                const total = projects[tag] ??= { powerMw: 0, capex: 0, quantity: 0 };
                total.powerMw += project.powerMw;
                total.capex += project.capex;
                total.quantity += project.quantity;
            }
        }
        const adjustedPowerMw = sum((p) => p.adjustedPowerMw);
        return {
            quarter: first.quarter,
            year: first.year,
            quarterNum: first.quarterNum,
            itPowerMw: sum((p) => p.itPowerMw),
            baselineItPowerMw: sum((p) => p.baselineItPowerMw),
            totalItPowerMw: sum((p) => p.totalItPowerMw),
            adjustedPowerMw,
            mechanicalLoadMw: sum((p) => p.mechanicalLoadMw),
            totalFacilityPowerMw: sum((p) => p.totalFacilityPowerMw),
            totalItCapacityMw: sum((p) => p.totalItCapacityMw),
            availablePowerMw: sum((p) => p.availablePowerMw),
            usedPowerMw: sum((p) => p.usedPowerMw),
            remainingPowerMw: sum((p) => p.remainingPowerMw),
            rackSpaceU: sum((p) => p.rackSpaceU),
            liquidCoolingKw: sum((p) => p.liquidCoolingKw),
            airCoolingKw: sum((p) => p.airCoolingKw),
            electricalMw: sum((p) => p.electricalMw),
            electricityRatePerKwh: adjustedPowerMw
                ? sum((p) => p.electricityRatePerKwh * p.adjustedPowerMw) / adjustedPowerMw
                : sum((p) => p.electricityRatePerKwh) / points.length,
            utilityCost: sum((p) => p.utilityCost),
            capex: sum((p) => p.capex),
            diskPB,
            capacity,
            projectBreakdown: Object.keys(projects).length ? projects : undefined,
        };
    });
}

export function projectScenario(scenario: ProjectableScenario): ScenarioProjection {
    const settings = { horizonStart: scenario.horizonStart, horizonEnd: scenario.horizonEnd };
    const sites: Record<string, SiteProjection[]> = {};
    const siteNames: Record<string, string> = {};
    for (const site of scenario.sites) {
        siteNames[site.id] = site.name;
        sites[site.id] = Aggregator.aggregateSite(toSiteInput(site), scenario.assumptions, settings);
    }
    return { settings, sites, siteNames, totals: sumSiteProjections(Object.values(sites)) };
}
