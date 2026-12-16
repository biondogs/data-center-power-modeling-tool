import type { Site } from "@prisma/client";
import type { SiteProjection } from "./aggregator";

export type CapacityConstraint = {
    type: 'power' | 'cooling' | 'rack' | 'electrical';
    name: string;
    limit: number;
    used: number;
    remaining: number;
    utilization: number; // 0-1 percentage
    status: 'ok' | 'warning' | 'critical';
    quartersOverLimit: string[]; // Quarters where constraint is violated
};

export type SiteCapacityStatus = {
    siteId: string;
    siteName: string;
    constraints: CapacityConstraint[];
    overallStatus: 'ok' | 'warning' | 'critical';
    peakQuarter: string;
    peakUtilization: number;
};

type Demand = Pick<CapacityConstraint, 'type' | 'name' | 'used' | 'limit'>;

/** All power/cooling comparisons use MW. A zero IT profile is a real shutdown. */
function demand(site: Site, point?: SiteProjection): Demand[] {
    const mechanical = point?.mechanicalLoadMw ?? site.baselineMechanicalMw;
    const rows: Demand[] = [{
        type: 'power', name: 'IT Power Capacity', limit: point?.totalItCapacityMw ?? site.totalItCapacityMw,
        used: point?.totalItPowerMw ?? 0,
    }];
    if (site.electricalCapacityMw > 0) rows.push({
        type: 'electrical', name: 'Electrical Infrastructure', limit: site.electricalCapacityMw,
        used: (point?.electricalMw ?? 0) + mechanical + site.baselineElectricalKw / 1000,
    });
    if (site.totalRackSpaceU > 0) rows.push({
        type: 'rack', name: 'Rack Space', limit: site.totalRackSpaceU,
        used: site.usedRackSpaceU + (point?.rackSpaceU ?? 0),
    });
    const liquid = site.baselineLiquidCoolingKw + (point?.liquidCoolingKw ?? 0);
    const air = site.baselineAirCoolingKw + (point?.airCoolingKw ?? 0);
    if (site.liquidCoolingCapacityKw + site.airCoolingCapacityKw > 0) {
        rows.push({ type: 'cooling', name: 'Liquid Cooling',
            limit: site.liquidCoolingCapacityKw / 1000, used: liquid / 1000 });
        rows.push({ type: 'cooling', name: 'Air Cooling',
            limit: site.airCoolingCapacityKw / 1000, used: air / 1000 });
    }
    return rows;
}

export class CapacityAnalyzer {
    static analyzeSiteCapacity(site: Site, projections: SiteProjection[], warningThreshold = 0.8,
        criticalThreshold = 1): SiteCapacityStatus {
        const byName = new Map<string, CapacityConstraint>();
        let peakUtilization = 0;
        let peakQuarter = projections[0]?.quarter ?? '';
        for (const point of projections) {
            for (const row of demand(site, point)) {
                const utilization = row.limit ? row.used / row.limit : row.used > 0 ? Infinity : 0;
                const previous = byName.get(row.name);
                const quartersOverLimit = previous?.quartersOverLimit ?? [];
                if (utilization >= criticalThreshold) quartersOverLimit.push(point.quarter);
                if (previous && previous.utilization >= utilization) continue;
                byName.set(row.name, {
                    ...row, utilization, quartersOverLimit, remaining: row.limit - row.used,
                    status: utilization >= criticalThreshold ? 'critical' : utilization >= warningThreshold ? 'warning' : 'ok',
                });
                if (utilization > peakUtilization) {
                    peakUtilization = utilization;
                    peakQuarter = point.quarter;
                }
            }
        }
        const constraints = Array.from(byName.values());
        const overallStatus = constraints.some(c => c.status === 'critical') ? 'critical' :
            constraints.some(c => c.status === 'warning') ? 'warning' : 'ok';
        return { siteId: site.id, siteName: site.name, constraints, overallStatus, peakQuarter, peakUtilization };
    }

    /** The legacy numeric cooling argument is unallocated kW. Pass a split to check each circuit. */
    static checkDeploymentCapacity(site: Site, current: SiteProjection[], newPowerMw: number,
        newCoolingKw: number | { liquid: number; air: number }, newRackSpaceU: number,
        newElectricalMw = newPowerMw): { allowed: boolean; violations: string[] } {
        const violations = new Set<string>();
        for (const point of current.length ? current : [undefined]) {
            const rows = demand(site, point);
            let spareCooling = 0;
            for (const row of rows) {
                let added: number;
                switch (row.type) {
                    case 'power': added = newPowerMw; break;
                    case 'rack': added = newRackSpaceU; break;
                    case 'electrical': added = newElectricalMw; break;
                    case 'cooling':
                        spareCooling += (row.limit - row.used) * 1000;
                        added = typeof newCoolingKw === 'number' ? 0 :
                            (row.name === 'Liquid Cooling' ? newCoolingKw.liquid : newCoolingKw.air) / 1000;
                        break;
                }
                if (row.used + added > row.limit) violations.add(row.name + ' exceeded');
            }
            if (typeof newCoolingKw === 'number' && rows.some(r => r.type === 'cooling') && newCoolingKw > spareCooling) {
                violations.add('Cooling capacity exceeded');
            }
        }
        return { allowed: violations.size === 0, violations: [...violations] };
    }
}
