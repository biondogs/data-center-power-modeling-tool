import { describe, expect, it } from 'vitest';
import fixture from './__fixtures__/workbook-v15.json';
import { buildV15 } from '../../prisma/seed';
import { Aggregator, aggregateByQuarter, type AggregatedQuarterData, type SiteInput } from './index';

const { quarters, assumptions } = fixture;
const settings = { horizonStart: quarters[0], horizonEnd: quarters[quarters.length - 1] };
const seeded = buildV15(fixture, false);

// Site rows the way the app loads them: stored columns, profiles, rates, lines with catalog and activities.
const siteInputs: SiteInput[] = seeded.sites.map(({ site, profiles, rates, lineItems }) => ({
    ...site,
    profiles,
    rates,
    lineItems: lineItems.map(line => {
        const item = seeded.catalog.find(c => c.name === line.catalogName);
        if (!item) throw new RangeError(line.catalogName);
        return { ...line, catalogItem: item };
    }),
}));

const projections = siteInputs.map(site => Aggregator.aggregateSite(site, seeded.assumptions, settings));
const actual = new Map<string, AggregatedQuarterData[]>(seeded.sites.map((s, i) => [s.site.name, projections[i]]));
actual.set('total', aggregateByQuarter(projections.flat()));

describe('seeded V15 baseline reproduces the workbook', () => {
    it('seeds the workbook assumptions and every line', () => {
        expect(seeded.assumptions).toEqual([
            { key: 'cooling_overhead', value: assumptions.coolingOverhead },
            { key: 'inflation_rate', value: assumptions.inflationRate },
        ]);
        expect(seeded.sites.map(s => s.lineItems.length)).toEqual(fixture.sites.map(s => s.lineItems.length));
    });
    for (const [name, series] of Object.entries(fixture.expected)) {
        for (const quarter of ['2024Q1', '2028Q4']) {
            it(name + ' ' + quarter, () => {
                const target = series[quarter as keyof typeof series];
                const point = actual.get(name)?.find(p => p.quarter === quarter);
                if (!point) throw new RangeError(name + ' ' + quarter);
                const check = (metric: string, value: number, expected: number) =>
                    expect(Math.abs(value - expected), metric).toBeLessThanOrEqual(
                        Math.max(1e-9, 1e-6 * Math.abs(expected)));
                check('powerMw', point.totalItPowerMw, target.powerMw);
                check('adjustedMw', point.adjustedPowerMw, target.adjustedMw);
                check('utilityK', point.utilityCost / 1000, target.utilityK);
                check('capexM', point.capex / 1000, target.capexM);
                for (const [unit, count] of Object.entries(target.capacity)) {
                    check(unit, point.capacity[unit], count);
                }
            });
        }
    }
});
