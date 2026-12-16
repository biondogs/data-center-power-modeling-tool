import { describe, it, expect, vi, beforeEach } from 'vitest';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { buildRateSchedule, TimeUtils, type WhatIfChange } from './engine';
import { applyWhatIf, createScenario, deleteScenarios, updateScenario, updateScenarioAssumptions } from './actions';

const { prisma } = vi.hoisted(() => {
    const model = () => ({
        findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn(), createMany: vi.fn(), update: vi.fn(),
        updateMany: vi.fn(), upsert: vi.fn(), delete: vi.fn(), deleteMany: vi.fn(),
    });
    return {
        prisma: {
            scenario: model(), site: model(), lineItem: model(), lineItemActivity: model(), catalogItem: model(),
            assumption: model(), siteQuarterProfile: model(), siteQuarterRate: model(), $transaction: vi.fn(),
        },
    };
});

vi.mock('@/lib/db', () => ({ prisma }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({ redirect: vi.fn() }));

function form(fields: Record<string, string>) {
    const data = new FormData();
    for (const [key, value] of Object.entries(fields)) data.set(key, value);
    return data;
}

const quarters2024 = TimeUtils.generateRange('2024Q1', '2024Q4');
const autoRates2024 = buildRateSchedule({ initialRate: 0.1, quarters: quarters2024, inflationRate: 0.1 });

function storedSite(rates: { quarter: string; ratePerKwh: number }[]) {
    return {
        id: 's1', name: 'BayView', totalItCapacityMw: 10, baselineItPowerMw: 1, baselineMechanicalMw: 0.5,
        electricityRatePerKwh: rates[0]?.ratePerKwh ?? 0.1, inflationRate: 0.1,
        profiles: quarters2024.map((quarter) => ({
            siteId: 's1', quarter, totalItCapacityMw: quarter === '2024Q4' ? 12 : 10,
            legacyItLoadMw: 1, mechanicalLoadMw: 0.5, adjustedMwOverride: null,
        })),
        rates: rates.map((r) => ({ siteId: 's1', ...r })),
    };
}

function storedScenario(rates = autoRates2024) {
    return {
        id: 'sc1', horizonStart: '2024Q1', horizonEnd: '2024Q4',
        assumptions: [{ id: 'a1', scenarioId: 'sc1', key: 'inflation_rate', value: 0.1 }],
        sites: [storedSite(rates)],
    };
}

const createdRates = () => prisma.siteQuarterRate.createMany.mock.calls.map((call) => call[0].data).flat();

describe('scenario actions', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        prisma.$transaction.mockImplementation(async (fn: (tx: typeof prisma) => unknown) => fn(prisma));
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    describe('createScenario', () => {
        it('lets the redirect propagate untouched instead of turning it into an error result', async () => {
            const redirectSignal = Object.assign(new Error('NEXT_REDIRECT'), { digest: 'NEXT_REDIRECT;replace;/scenarios/new-id;307;' });
            vi.mocked(redirect).mockImplementation(() => { throw redirectSignal; });
            prisma.scenario.create.mockResolvedValue({ id: 'new-id' });

            await expect(createScenario(form({ name: 'Plan B' }))).rejects.toBe(redirectSignal);

            expect(redirect).toHaveBeenCalledWith('/scenarios/new-id');
            expect(revalidatePath).toHaveBeenCalledWith('/scenarios/new-id');
        });

        it('creates one editable default site with a profile and rate row for every horizon quarter', async () => {
            prisma.scenario.create.mockResolvedValue({ id: 'new-id' });

            expect(await createScenario(form({ name: 'Plan B', horizonStart: '2024Q1', horizonEnd: '2025Q4' }))).toBeUndefined();

            const { data } = prisma.scenario.create.mock.calls[0][0];
            expect(data.assumptions.create).toEqual([
                { key: 'cooling_overhead', value: 0.2 },
                { key: 'inflation_rate', value: 0.1 },
                { key: 'purchase_lead_quarters', value: 1 },
            ]);
            expect(data.sites.create).toHaveLength(1);
            const [site] = data.sites.create;
            const quarters = TimeUtils.generateRange('2024Q1', '2025Q4');
            expect(site.profiles.create.map((p: { quarter: string }) => p.quarter)).toEqual(quarters);
            expect(site.rates.create).toEqual(buildRateSchedule({ initialRate: 0.1, quarters, inflationRate: 0.1 }));
        });

        it('rejects the hyphenated quarter format with field errors', async () => {
            const result = await createScenario(form({ name: 'Plan B', horizonStart: '2024-Q1' }));

            expect(result).toMatchObject({ success: false, fieldErrors: { horizonStart: [expect.stringContaining('YYYYQN')] } });
            expect(prisma.scenario.create).not.toHaveBeenCalled();
            expect(redirect).not.toHaveBeenCalled();
        });

        it('rejects a horizon that ends before it starts', async () => {
            const result = await createScenario(form({ name: 'Plan B', horizonStart: '2026Q1', horizonEnd: '2025Q4' }));

            expect(result).toMatchObject({ success: false, fieldErrors: { horizonEnd: expect.any(Array) } });
        });

        it('requires a name', async () => {
            expect(await createScenario(form({}))).toMatchObject({ success: false, fieldErrors: { name: expect.any(Array) } });
        });

        it('deep-copies sites, profiles, rates, line items with masks, overrides, weights and actuals', async () => {
            const lineItem = {
                catalogItemId: 'c1', projectTag: 'P', sourceRow: 12, startQuarter: null, endQuarter: null, quantity: 2.5,
                powerMwOverride: 0.3, typeOverride: 'GPU', capacityOverride: 10, capexWeight: 0, capacityWeight: 2,
                utilityExempt: true, actualStartQuarter: '2024Q1', actualEndQuarter: null, actualQuantity: 2,
                varianceNotes: 'late', activities: [{ quarter: '2024Q1' }, { quarter: '2024Q2' }],
            };
            const profiles = [{ quarter: '2024Q1', totalItCapacityMw: 12, legacyItLoadMw: 1, mechanicalLoadMw: 0.5, adjustedMwOverride: 0 }];
            const rates = [{ quarter: '2024Q1', ratePerKwh: 0.0755 }];
            const siteFields = {
                name: 'Mt.Wash', totalItCapacityMw: 12, electricalCapacityMw: 14, liquidCoolingCapacityKw: 5,
                airCoolingCapacityKw: 6, totalRackSpaceU: 42, usedRackSpaceU: 7, electricityRatePerKwh: 0.0755,
                electricityRatePerKwy: null, inflationRate: 0, baselineItPowerMw: 1, baselineMechanicalMw: 0.5,
                baselineLiquidCoolingKw: 1, baselineAirCoolingKw: 2, baselineElectricalKw: 3,
            };
            prisma.scenario.findUnique.mockResolvedValue({
                id: 'src', name: 'Base', description: 'workbook', isBase: true, horizonStart: '2024Q1', horizonEnd: '2028Q4',
                sourceVersion: 15, sourceSha256: 'abc', assumptions: [{ key: 'inflation_rate', value: 0.1 }],
                sites: [{ ...siteFields, profiles, rates, lineItems: [lineItem] }],
            });
            prisma.scenario.create.mockResolvedValue({ id: 'copy' });

            await createScenario(form({ name: 'Copy', cloneFromId: 'src' }));

            const query = prisma.scenario.findUnique.mock.calls[0][0];
            expect(query.include.sites.omit).toEqual({ id: true, scenarioId: true });
            expect(query.include.sites.include.lineItems.omit).toEqual({ id: true, siteId: true, createdAt: true, updatedAt: true });
            const { activities, ...lineFields } = lineItem;
            expect(prisma.scenario.create.mock.calls[0][0].data).toEqual({
                name: 'Copy', description: 'workbook', isBase: false, horizonStart: '2024Q1', horizonEnd: '2028Q4',
                sourceVersion: 15, sourceSha256: 'abc',
                assumptions: { create: [{ key: 'inflation_rate', value: 0.1 }] },
                sites: {
                    create: [{
                        ...siteFields,
                        profiles: { create: profiles },
                        rates: { create: rates },
                        lineItems: { create: [{ ...lineFields, activities: { create: activities } }] },
                    }],
                },
            });
            expect(redirect).toHaveBeenCalledWith('/scenarios/copy');
        });

        it('reports a missing clone source', async () => {
            prisma.scenario.findUnique.mockResolvedValue(null);

            const result = await createScenario(form({ name: 'Copy', cloneFromId: 'gone' }));

            expect(result).toMatchObject({ success: false, fieldErrors: { cloneFromId: expect.any(Array) } });
            expect(redirect).not.toHaveBeenCalled();
        });
    });

    describe('updateScenario', () => {
        it('extending the horizon creates profile and rate rows for the new quarters', async () => {
            prisma.scenario.findUnique.mockResolvedValue(storedScenario());

            const result = await updateScenario('sc1', { horizonEnd: '2025Q4' });

            expect(result).toEqual({ success: true, data: { id: 'sc1' } });
            expect(prisma.scenario.update).toHaveBeenCalledWith({ where: { id: 'sc1' }, data: { horizonEnd: '2025Q4' } });
            const newProfiles = prisma.siteQuarterProfile.createMany.mock.calls[0][0].data;
            expect(newProfiles.map((p: { quarter: string }) => p.quarter)).toEqual(['2025Q1', '2025Q2', '2025Q3', '2025Q4']);
            expect(newProfiles.every((p: { totalItCapacityMw: number }) => p.totalItCapacityMw === 12)).toBe(true);
            const quarters = TimeUtils.generateRange('2024Q1', '2025Q4');
            expect(createdRates()).toEqual(buildRateSchedule({ initialRate: 0.1, quarters, inflationRate: 0.1 })
                .map((r) => ({ siteId: 's1', ...r })));
            expect(revalidatePath).toHaveBeenCalledWith('/scenarios/sc1');
        });

        it('carries the last rate forward for custom schedules', async () => {
            const custom = quarters2024.map((quarter, i) => ({ quarter, ratePerKwh: [0.0755, 0.091, 0.091, 0.1001][i] }));
            prisma.scenario.findUnique.mockResolvedValue(storedScenario(custom));

            await updateScenario('sc1', { horizonEnd: '2025Q2' });

            expect(createdRates().map((r) => r.ratePerKwh)).toEqual([0.0755, 0.091, 0.091, 0.1001, 0.1001, 0.1001]);
        });

        it('trimming the start keeps retained rates and profiles and moves the initial rate', async () => {
            prisma.scenario.findUnique.mockResolvedValue(storedScenario());

            await updateScenario('sc1', { horizonStart: '2024Q3' });

            expect(createdRates()).toEqual(autoRates2024.slice(2).map((r) => ({ siteId: 's1', ...r })));
            expect(prisma.siteQuarterProfile.deleteMany).not.toHaveBeenCalled();
            expect(prisma.site.update).toHaveBeenCalledWith({ where: { id: 's1' }, data: { electricityRatePerKwh: autoRates2024[2].ratePerKwh } });
        });

        it('leaves profiles and rates alone when only the name changes', async () => {
            prisma.scenario.findUnique.mockResolvedValue(storedScenario());

            await updateScenario('sc1', { name: 'Renamed' });

            expect(prisma.siteQuarterRate.deleteMany).not.toHaveBeenCalled();
            expect(prisma.siteQuarterProfile.createMany).not.toHaveBeenCalled();
        });

        it('rejects the hyphenated quarter format', async () => {
            const result = await updateScenario('sc1', { horizonEnd: '2024-Q1' });

            expect(result).toMatchObject({ success: false, fieldErrors: { horizonEnd: expect.any(Array) } });
            expect(prisma.$transaction).not.toHaveBeenCalled();
        });

        it('rejects a merged horizon that ends before it starts', async () => {
            prisma.scenario.findUnique.mockResolvedValue(storedScenario());

            const result = await updateScenario('sc1', { horizonEnd: '2023Q4' });

            expect(result).toMatchObject({ success: false, fieldErrors: { horizonEnd: expect.any(Array) } });
            expect(prisma.scenario.update).not.toHaveBeenCalled();
        });
    });

    describe('updateScenarioAssumptions', () => {
        it('stores 0% inflation as 0 and regenerates automatic schedules flat', async () => {
            prisma.scenario.findUnique.mockResolvedValue(storedScenario());
            prisma.site.findMany.mockResolvedValue([storedSite(autoRates2024)]);

            const result = await updateScenarioAssumptions('sc1', { inflationRate: 0 });

            expect(result).toEqual({ success: true, data: { regenerated: ['BayView'], preserved: [] } });
            expect(prisma.assumption.upsert).toHaveBeenCalledWith({
                where: { scenarioId_key: { scenarioId: 'sc1', key: 'inflation_rate' } },
                create: { scenarioId: 'sc1', key: 'inflation_rate', value: 0 },
                update: { value: 0 },
            });
            expect(createdRates().map((r) => r.ratePerKwh)).toEqual([0.1, 0.1, 0.1, 0.1]);
        });

        it('preserves custom schedules when inflation changes', async () => {
            const custom = quarters2024.map((quarter) => ({ quarter, ratePerKwh: 0.091 }));
            prisma.scenario.findUnique.mockResolvedValue(storedScenario(custom));
            prisma.site.findMany.mockResolvedValue([{ ...storedSite(custom), electricityRatePerKwh: 0.0755 }]);

            const result = await updateScenarioAssumptions('sc1', { inflationRate: 0.05 });

            expect(result).toEqual({ success: true, data: { regenerated: [], preserved: ['BayView'] } });
            expect(prisma.siteQuarterRate.createMany).not.toHaveBeenCalled();
        });

        it('does not touch rates when inflation is unchanged', async () => {
            prisma.scenario.findUnique.mockResolvedValue(storedScenario());

            await updateScenarioAssumptions('sc1', { coolingOverhead: 0.25, inflationRate: 0.1 });

            expect(prisma.assumption.upsert).toHaveBeenCalledTimes(2);
            expect(prisma.site.findMany).not.toHaveBeenCalled();
        });

        it('rejects out-of-range values', async () => {
            const result = await updateScenarioAssumptions('sc1', { coolingOverhead: 1.35 });

            expect(result).toMatchObject({ success: false, fieldErrors: { coolingOverhead: expect.any(Array) } });
        });
    });

    describe('deleteScenarios', () => {
        it('deletes in one statement and reports the count', async () => {
            prisma.scenario.deleteMany.mockResolvedValue({ count: 2 });

            expect(await deleteScenarios(['a', 'b'])).toEqual({ success: true, data: { deletedCount: 2 } });
            expect(prisma.scenario.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ['a', 'b'] } } });
        });
    });

    describe('applyWhatIf', () => {
        const scenarioRefs = { sites: [{ id: 's1', lineItems: [{ id: 'li1' }, { id: 'li2' }] }] };
        const changes = [
            {
                type: 'addLineItem',
                lineItem: { siteId: 's1', catalogItemId: 'c1', startQuarter: '2024Q2', quantity: 1.5, endQuarter: null },
                catalogItem: { id: 'c1', name: 'H100' },
            },
            { type: 'modifyLineItem', lineItemId: 'li1', changes: { quantity: 4, activities: [{ quarter: '2024Q3' }] } },
            { type: 'removeLineItem', lineItemId: 'li2' },
            { type: 'modifyAssumption', key: 'cooling_overhead', value: 0.25 },
            { type: 'modifySite', siteId: 's1', changes: { name: 'BayView 2' } },
        ] as unknown as WhatIfChange[];

        it('writes every change inside a single transaction', async () => {
            prisma.scenario.findUnique
                .mockResolvedValueOnce(scenarioRefs)
                .mockResolvedValueOnce({ ...storedScenario(), assumptions: [] });
            prisma.site.findUnique
                .mockResolvedValueOnce({ scenarioId: 'sc1' })
                .mockResolvedValueOnce({ ...storedSite(autoRates2024), scenarioId: 'sc1', scenario: storedScenario() });
            prisma.catalogItem.findUnique.mockResolvedValue({ id: 'c1' });
            prisma.lineItem.create.mockResolvedValue({ id: 'li-new' });
            prisma.lineItem.findUnique.mockResolvedValue({ startQuarter: '2024Q1', endQuarter: null, site: { scenarioId: 'sc1' } });

            const result = await applyWhatIf('sc1', changes);

            expect(result).toEqual({ success: true, data: { applied: 5, createdLineItemIds: ['li-new'] } });
            expect(prisma.$transaction).toHaveBeenCalledTimes(1);
            expect(prisma.lineItem.create).toHaveBeenCalledWith({
                data: { siteId: 's1', catalogItemId: 'c1', startQuarter: '2024Q2', quantity: 1.5, endQuarter: null, activities: undefined },
            });
            expect(prisma.lineItem.update).toHaveBeenCalledWith({ where: { id: 'li1' }, data: { quantity: 4 } });
            expect(prisma.lineItemActivity.createMany).toHaveBeenCalledWith({ data: [{ lineItemId: 'li1', quarter: '2024Q3' }] });
            expect(prisma.lineItem.delete).toHaveBeenCalledWith({ where: { id: 'li2' } });
            expect(prisma.assumption.upsert).toHaveBeenCalledWith(expect.objectContaining({ update: { value: 0.25 } }));
            expect(prisma.site.update).toHaveBeenCalledWith({ where: { id: 's1' }, data: { name: 'BayView 2' } });
            expect(revalidatePath).toHaveBeenCalledWith('/scenarios/sc1');
        });

        it('fails the whole batch when a change references another scenario', async () => {
            prisma.scenario.findUnique.mockResolvedValue(scenarioRefs);

            const result = await applyWhatIf('sc1', [{ type: 'removeLineItem', lineItemId: 'foreign' }]);

            expect(result).toMatchObject({ success: false, fieldErrors: { '0.lineItemId': expect.any(Array) } });
            expect(prisma.lineItem.delete).not.toHaveBeenCalled();
            expect(revalidatePath).not.toHaveBeenCalled();
        });

        it('validates every change before opening the transaction', async () => {
            const invalidChanges = [
                { type: 'modifyAssumption', key: 'inflation_rate', value: 5 },
                { type: 'modifyLineItem', lineItemId: 'li1', changes: { startQuarter: '2024-Q1' } },
            ] as unknown as WhatIfChange[];

            const result = await applyWhatIf('sc1', invalidChanges);

            expect(result).toMatchObject({
                success: false,
                fieldErrors: { '0.value': expect.any(Array), '1.changes.startQuarter': expect.any(Array) },
            });
            expect(prisma.$transaction).not.toHaveBeenCalled();
        });
    });
});
