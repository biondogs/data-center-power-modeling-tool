import type { CatalogItem, LineItem } from '@prisma/client';
import { TimeUtils } from './time';

export type Deployment = Pick<LineItem, 'quantity' | 'startQuarter' | 'endQuarter' | 'projectTag'> &
    Partial<Pick<LineItem, 'typeOverride' | 'powerMwOverride' | 'capacityOverride' |
        'capacityWeight' | 'capexWeight' | 'utilityExempt'>> & {
    readonly activities?: readonly { readonly quarter: string }[];
    readonly catalogItem: Pick<CatalogItem, 'category' | 'cost' | 'powerKw' | 'capacityType' | 'capacityVal'> &
        Partial<Pick<CatalogItem, 'serversPerBlock' | 'rackSpaceU' | 'liquidCoolingCapacityKw' |
            'airCoolingCapacityKw' | 'electricalCapacityKw'>>;
};

export type ProjectorSettings = {
    horizonStart: string;
    horizonEnd: string;
    purchaseLeadQuarters?: number;
};

export type ProjectedPoint = {
    quarter: string;
    activeUnits: number; // Units online in this quarter
    powerMw: number;
    capex: number;
    opex: number;
    capacity: {
        type: string | null;
        value: number;
    };
    projectTag?: string; // Track which project this belongs to
};

export function activityMask(item: Deployment, quarters: readonly string[]): boolean[] {
    const mask = new Set(item.activities?.map(a => a.quarter));
    return quarters.map(q => mask.size ? mask.has(q) : item.startQuarter !== null &&
        q >= item.startQuarter && (item.endQuarter === null || q <= item.endQuarter));
}

export function linePowerMw(item: Deployment): number {
    // Fractional blocks cancel: (servers / blockSize) * (blockSize * kW/server).
    return item.powerMwOverride ?? item.quantity * item.catalogItem.powerKw / 1000;
}

function capacityUnit(item: Deployment): string | null {
    switch (item.typeOverride ?? item.catalogItem.category) {
        case 'GPU': return 'GPU';
        case 'CPU': return 'core';
        case 'Hdisk': case 'Sdisk': return 'PB';
        default: return item.typeOverride == null ? item.catalogItem.capacityType : null;
    }
}

export class Projector {
    static projectLineItem(item: Deployment, settings: ProjectorSettings): ProjectedPoint[] {
        const quarters = TimeUtils.generateRange(settings.horizonStart, settings.horizonEnd);
        const active = activityMask(item, quarters);
        const lead = settings.purchaseLeadQuarters ?? 1;
        if (!Number.isInteger(lead) || lead < 0) throw new RangeError('Invalid purchase lead');
        const units = item.capacityOverride ?? item.quantity * (item.catalogItem.capacityVal ?? 0);
        const power = linePowerMw(item);
        const type = capacityUnit(item);
        return quarters.map((quarter, i) => {
            const start = i + lead;
            const purchase = active[start] && !active[start - 1];
            return {
                quarter,
                activeUnits: active[i] ? item.quantity : 0,
                powerMw: active[i] ? power : 0,
                capex: purchase ? item.quantity * item.catalogItem.cost * (item.capexWeight ?? 1) : 0,
                opex: 0,
                capacity: { type, value: active[i] ? units * (item.capacityWeight ?? 1) : 0 },
                projectTag: item.projectTag ?? undefined,
            };
        });
    }
}
