import { describe, expect, it } from 'vitest';
import fixture from './__fixtures__/workbook-v15.json';
import { Aggregator, aggregateByQuarter, type AggregatedQuarterData, type SiteInput } from './index';

const { quarters, catalog, sites, assumptions } = fixture;
const settings = { horizonStart: quarters[0], horizonEnd: quarters[quarters.length - 1] };

function inputs(site: typeof sites[number]): SiteInput {
    const exempt = new Set(Object.values(site.profile).flatMap(row => row.exemptLineRows));
    return {
        totalItCapacityMw: 0, baselineItPowerMw: 0, baselineMechanicalMw: 0, electricityRatePerKwh: 0,
        profiles: Object.entries(site.profile).map(([quarter, row]) => ({
            quarter, totalItCapacityMw: row.totalItCapacityMw, legacyItLoadMw: row.legacyItLoadMw,
            mechanicalLoadMw: row.mechanicalLoadMw, adjustedMwOverride: row.adjustedMwOverride,
        })),
        rates: Object.entries(site.rateSchedule).map(([quarter, ratePerKwh]) => ({ quarter, ratePerKwh })),
        lineItems: site.lineItems.map(line => {
            const item = catalog.find(c => c.name === line.catalogName);
            if (!item) throw new RangeError(line.catalogName);
            return {
                ...line, quantity: line.quantityServers, utilityExempt: exempt.has(line.sourceRow),
                activities: line.activeQuarters.map(quarter => ({ quarter })),
                catalogItem: {
                    category: item.type, cost: item.pricePerServer, powerKw: item.powerKwPerServer,
                    capacityType: item.capacityUnit, capacityVal: item.capacityPerServer,
                    serversPerBlock: item.serversPerBlock,
                },
            };
        }),
    };
}

const projections = sites.map(site => Aggregator.aggregateSite(inputs(site), [
    { key: 'cooling_overhead', value: assumptions.coolingOverhead },
    { key: 'inflation_rate', value: assumptions.inflationRate },
], settings));
const actual = new Map<string, AggregatedQuarterData[]>(sites.map((site, i) => [site.name, projections[i]]));
actual.set('total', aggregateByQuarter(projections.flat()));

describe('V15 cached Model Summary', () => {
    it('covers every site and the complete model horizon, excluding profile-only dates', () => {
        expect([...actual.keys()]).toEqual(Object.keys(fixture.expected));
        for (const series of actual.values()) expect(series.map(p => p.quarter)).toEqual(quarters);
    });
    for (const [name, series] of Object.entries(fixture.expected)) {
        for (const [quarter, target] of Object.entries(series)) {
            it(name + ' ' + quarter, () => {
                const point = actual.get(name)?.find(p => p.quarter === quarter);
                if (!point) throw new RangeError(name + ' ' + quarter);
                function check(metric: string, value: number, expected: number) {
                    expect(Math.abs(value - expected), metric).toBeLessThanOrEqual(
                        Math.max(1e-9, 1e-6 * Math.abs(expected)));
                }
                check('powerMw', point.totalItPowerMw, target.powerMw);
                check('adjustedMw', point.adjustedPowerMw, target.adjustedMw);
                check('utilityK', point.utilityCost / 1000, target.utilityK);
                // Cached capexM is in thousands despite the workbook label.
                check('capexM', point.capex / 1000, target.capexM);
                for (const [unit, count] of Object.entries(target.capacity)) {
                    check(unit, point.capacity[unit], count);
                }
            });
        }
    }
});
