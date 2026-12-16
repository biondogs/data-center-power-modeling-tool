import type { Assumption, CatalogItem, LineItem, Site } from '@prisma/client';
import { Projector, type Deployment, type ProjectorSettings } from './projector';
import { buildProfile, buildRateSchedule, type ProfileRow, type RateRow } from './schedule';
import { TimeUtils } from './time';

export type SiteInput = Pick<Site, 'totalItCapacityMw' | 'baselineItPowerMw' |
    'baselineMechanicalMw' | 'electricityRatePerKwh'> & Partial<Pick<Site, 'inflationRate'>> & {
    readonly profiles?: readonly ProfileRow[];
    readonly rates?: readonly RateRow[];
    readonly lineItems: readonly Deployment[];
};

export type SiteWithLineItems = Site & {
    profiles?: ProfileRow[];
    rates?: RateRow[];
    lineItems: (LineItem & { catalogItem: CatalogItem; activities?: { quarter: string }[] })[];
};

export type SiteProjection = {
    // Time period
    quarter: string;
    year: number;
    quarterNum: number;

    // IT Power (raw from equipment)
    itPowerMw: number;
    baselineItPowerMw: number;
    totalItPowerMw: number;

    adjustedPowerMw: number; // Utility-bearing subset, not facility power
    mechanicalLoadMw: number;
    totalFacilityPowerMw: number; // Modeled IT + profile mechanical
    totalItCapacityMw: number;
    availablePowerMw: number; // Limit minus legacy
    usedPowerMw: number;
    remainingPowerMw: number; // Derived headroom: limit minus modeled IT
    rackSpaceU: number; // Active equipment only, before site baselines
    liquidCoolingKw: number;
    airCoolingKw: number;
    electricalMw: number;
    electricityRatePerKwh: number;
    utilityCost: number; // Dollars
    capex: number; // Dollars
    diskPB: { Hdisk: number; Sdisk: number };

    // Capacity tracking
    capacity: Record<string, number>; // "GPU": 100, "Cores": 5000

    // Per-project breakdown (for detailed reporting)
    projectBreakdown?: Record<string, {
        powerMw: number;
        capex: number;
        quantity: number;
    }>;
};

export class Aggregator {
    /** Nonempty resolved series are authoritative; never re-inflate imported prices. */
    static aggregateSite(
        site: SiteInput,
        assumptions: readonly Pick<Assumption, 'key' | 'value'>[],
        settings: ProjectorSettings
    ): SiteProjection[] {
        const quarters = TimeUtils.generateRange(settings.horizonStart, settings.horizonEnd);
        const assumption = (key: string) => assumptions.find(a => a.key === key)?.value;
        const cooling = assumption('cooling_overhead') ?? 0.20;
        const purchaseLeadQuarters = assumption('purchase_lead_quarters') ?? settings.purchaseLeadQuarters;
        const rates = site.rates?.length ? site.rates : buildRateSchedule({
            quarters, initialRate: site.electricityRatePerKwh,
            inflationRate: assumption('inflation_rate') ?? site.inflationRate,
        });
        const profiles = site.profiles?.length ? site.profiles : buildProfile({
            quarters, totalItCapacityMw: site.totalItCapacityMw,
            legacyItLoadMw: site.baselineItPowerMw, mechanicalLoadMw: site.baselineMechanicalMw,
        });
        const byQuarter = new Map(profiles.map(row => [row.quarter, row]));
        const prices = new Map(rates.map(row => [row.quarter, row.ratePerKwh]));
        const lines = site.lineItems.map(item => ({
            item, points: Projector.projectLineItem(item, { ...settings, purchaseLeadQuarters }),
        }));
        return quarters.map((quarter, i) => {
            const { year, q } = TimeUtils.parse(quarter);
            const profile = byQuarter.get(quarter);
            const rate = prices.get(quarter);
            if (!profile || rate === undefined) throw new RangeError('Missing profile or rate for ' + quarter);
            const { totalItCapacityMw, legacyItLoadMw, adjustedMwOverride } = profile;
            const mechanicalLoadMw = profile.mechanicalLoadMw ?? 0;
            const capacity: Record<string, number> = { GPU: 0, core: 0, PB: 0 };
            const diskPB = { Hdisk: 0, Sdisk: 0 };
            const projects = new Map<string, { powerMw: number; capex: number; quantity: number }>();
            let power = 0, exempt = 0, capex = 0;
            let rackSpaceU = 0, liquidCoolingKw = 0, airCoolingKw = 0, electricalMw = 0;
            for (const { item, points } of lines) {
                const point = points[i];
                const { activeUnits, powerMw, projectTag } = point;
                power += powerMw;
                if (item.utilityExempt) exempt += powerMw;
                capex += point.capex;
                const catalog = item.catalogItem;
                const kind = item.typeOverride ?? catalog.category;
                const { type, value } = point.capacity;
                if (type) capacity[type] = (capacity[type] ?? 0) + value;
                if (kind === 'Hdisk' || kind === 'Sdisk') diskPB[kind] += value;
                rackSpaceU += (catalog.rackSpaceU ?? 0) * activeUnits;
                liquidCoolingKw += (catalog.liquidCoolingCapacityKw ?? 0) * activeUnits;
                airCoolingKw += (catalog.airCoolingCapacityKw ?? 0) * activeUnits;
                electricalMw += catalog.electricalCapacityKw == null ? powerMw :
                    catalog.electricalCapacityKw * activeUnits / 1000;
                if (projectTag) {
                    const project = projects.get(projectTag) ?? { powerMw: 0, capex: 0, quantity: 0 };
                    project.powerMw += powerMw;
                    project.capex += point.capex;
                    project.quantity += activeUnits;
                    projects.set(projectTag, project);
                }
            }
            const adjustedPowerMw = adjustedMwOverride ?? (power - exempt);
            const utilityCost = adjustedPowerMw * 1000 * rate * (24 * 365 / 4) * (1 + cooling);
            return {
                quarter, year, quarterNum: q, itPowerMw: power, totalItPowerMw: power,
                baselineItPowerMw: legacyItLoadMw, adjustedPowerMw, mechanicalLoadMw,
                totalFacilityPowerMw: power + mechanicalLoadMw, totalItCapacityMw,
                availablePowerMw: totalItCapacityMw - legacyItLoadMw, usedPowerMw: power,
                remainingPowerMw: totalItCapacityMw - power, electricityRatePerKwh: rate,
                rackSpaceU, liquidCoolingKw, airCoolingKw, electricalMw,
                utilityCost, capex, capacity, diskPB,
                projectBreakdown: projects.size ? Object.fromEntries(projects) : undefined,
            };
        });
    }

    /**
     * Calculate summary statistics across all quarters
     */
    static calculateSummary(projections: SiteProjection[]) {
        if (projections.length === 0) {
            return {
                peakPowerMw: 0,
                peakAdjustedPowerMw: 0,
                totalCapex: 0,
                totalUtilityCost: 0,
                maxGpuCount: 0
            };
        }

        return {
            peakPowerMw: Math.max(...projections.map(p => p.totalItPowerMw)),
            peakAdjustedPowerMw: Math.max(...projections.map(p => p.adjustedPowerMw)),
            totalCapex: projections.reduce((sum, p) => sum + p.capex, 0),
            totalUtilityCost: projections.reduce((sum, p) => sum + p.utilityCost, 0),
            maxGpuCount: Math.max(...projections.map(p => p.capacity['GPU'] || 0))
        };
    }
}
