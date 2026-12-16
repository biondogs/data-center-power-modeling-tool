import { describe, expect, it } from 'vitest';
import { Aggregator, buildProfile, buildRateSchedule, CapacityAnalyzer, Projector,
    ScenarioComparison, TimelineEngine, aggregateByQuarter } from './index';

const settings = { horizonStart: '2024Q2', horizonEnd: '2025Q1' };
const quarters = ['2024Q2', '2024Q3', '2024Q4', '2025Q1'];
const line = {
    id: 'line', projectTag: null, startQuarter: '2024Q2', endQuarter: null, quantity: 2,
    catalogItem: { name: 'node', category: 'GPU', powerKw: 100, cost: 500, capacityType: 'GPU',
        capacityVal: 4, rackSpaceU: 4, liquidCoolingCapacityKw: 40, airCoolingCapacityKw: 20 },
};
const site = {
    id: 'site', scenarioId: 'plan', name: 'test', totalItCapacityMw: 1, electricalCapacityMw: 1,
    electricityRatePerKwh: 0.1, electricityRatePerKwy: null, inflationRate: 0,
    baselineItPowerMw: 0.3, baselineMechanicalMw: 0.1, baselineElectricalKw: 0,
    baselineAirCoolingKw: 0, baselineLiquidCoolingKw: 0, liquidCoolingCapacityKw: 100,
    airCoolingCapacityKw: 50, totalRackSpaceU: 10, usedRackSpaceU: 1, lineItems: [line],
};

describe('editable quarterly plans', () => {
    it('keeps zero inflation through July and zero cooling out of the bill', () => {
        const points = Aggregator.aggregateSite(site, [{ key: 'cooling_overhead', value: 0 }], settings);
        expect(points.map(p => p.utilityCost)).toEqual([43800, 43800, 43800, 43800]);
    });

    it('uses explicit price events instead of automatic steps and carries each level', () => {
        const rates = buildRateSchedule({ quarters, initialRate: 0.1, events: [
            { quarter: '2024Q3', kind: 'set', value: 0.125 },
            { quarter: '2025Q1', kind: 'multiply', value: 2 },
        ] });
        expect(rates.map(r => r.ratePerKwh)).toEqual([0.1, 0.125, 0.125, 0.25]);
    });

    it('retains modeled demand when the quarterly IT limit drops to zero', () => {
        const profiles = buildProfile({ quarters, totalItCapacityMw: 1, legacyItLoadMw: 0.4 });
        profiles[2].totalItCapacityMw = 0;
        const points = Aggregator.aggregateSite({ ...site, profiles }, [], settings);
        expect(points[0].availablePowerMw).toBe(0.6);
        expect(points[2].remainingPowerMw).toBe(-0.2);
        expect(CapacityAnalyzer.analyzeSiteCapacity(site, points).constraints[0].quartersOverLimit).toEqual(['2024Q4']);
        expect(CapacityAnalyzer.checkDeploymentCapacity(site, points, 0.1, 0, 0).allowed).toBe(false);
    });

    it('checks actual rack and cooling demand without multiplying new electrical load', () => {
        const points = Aggregator.aggregateSite(site, [], settings);
        expect(CapacityAnalyzer.checkDeploymentCapacity(site, points, 0.7, 30, 1).allowed).toBe(true);
        expect(CapacityAnalyzer.checkDeploymentCapacity(site, points, 0, { liquid: 21, air: 0 }, 2)
            .violations).toEqual(['Rack Space exceeded', 'Liquid Cooling exceeded']);
    });

    it('charges each restart and leaves inactive gaps in the timeline', () => {
        const masked = { ...line, activities: [{ quarter: '2024Q3' }, { quarter: '2025Q1' }] };
        const points = Projector.projectLineItem(masked, settings);
        expect(points.map(p => p.capex)).toEqual([1000, 0, 1000, 0]);
        expect(points.map(p => p.powerMw)).toEqual([0, 0.2, 0, 0.2]);
        const timeline = TimelineEngine.generateTimeline([masked, { ...line, startQuarter: null }], '2024Q2', '2025Q1');
        expect(timeline.items.map(p => [p.startQuarter, p.duration])).toEqual([['2024Q3', 1], ['2025Q1', 1]]);
    });

    it('orders totals and differences by YYYYQN across the year boundary', () => {
        const points = Aggregator.aggregateSite(site, [], settings).reverse();
        const totals = aggregateByQuarter(points);
        expect(totals.map(p => p.quarter)).toEqual(quarters);
        const changed = totals.map(p => ({ ...p, totalItPowerMw: 1 }));
        expect(ScenarioComparison.findDifferences(totals.reverse(), changed).map(p => p.quarter)).toEqual(quarters);
    });
});
