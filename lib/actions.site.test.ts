import { describe, it, expect, vi, beforeEach } from 'vitest';
import { revalidatePath } from 'next/cache';
import { buildRateSchedule, TimeUtils } from './engine';
import {
    addLineItem,
    createSite,
    deleteSite,
    updateActuals,
    updateLineItem,
    updateSite,
    updateSiteProfile,
    updateSiteRates,
} from './actions';

const { prisma } = vi.hoisted(() => {
    const model = () => ({
        findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn(), createMany: vi.fn(), update: vi.fn(),
        updateMany: vi.fn(), upsert: vi.fn(), delete: vi.fn(), deleteMany: vi.fn(),
    });
    return {
        prisma: {
            scenario: model(), site: model(), lineItem: model(), lineItemActivity: model(), catalogItem: model(),
            siteQuarterProfile: model(), siteQuarterRate: model(), $transaction: vi.fn(),
        },
    };
});

vi.mock('@/lib/db', () => ({ prisma }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({ redirect: vi.fn() }));

const horizon = { horizonStart: '2024Q1', horizonEnd: '2025Q4' };
const quarters = TimeUtils.generateRange(horizon.horizonStart, horizon.horizonEnd);

function scenarioWithInflation(value: number) {
    return { id: 'sc1', ...horizon, assumptions: [{ key: 'inflation_rate', value }] };
}

function storedSite(rates: { quarter: string; ratePerKwh: number }[], inflation = 0.1) {
    return {
        id: 's1', scenarioId: 'sc1', name: 'BayView', totalItCapacityMw: 10, baselineItPowerMw: 1,
        baselineMechanicalMw: 0.5, electricityRatePerKwh: 0.1, inflationRate: 0.1,
        rates: rates.map((r) => ({ siteId: 's1', ...r })),
        scenario: scenarioWithInflation(inflation),
    };
}

const createdRates = () => prisma.siteQuarterRate.createMany.mock.calls.map((call) => call[0].data).flat();

describe('site actions', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        prisma.$transaction.mockImplementation(async (fn: (tx: typeof prisma) => unknown) => fn(prisma));
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    describe('createSite', () => {
        it('materializes a profile and rate row per horizon quarter; 0% inflation stays flat', async () => {
            prisma.scenario.findUnique.mockResolvedValue(scenarioWithInflation(0));
            prisma.site.create.mockResolvedValue({ id: 's-new' });

            const result = await createSite('sc1', {
                name: 'Homewood', totalItCapacityMw: 5, baselineItPowerMw: 1.2, electricityRatePerKwh: 0.12,
            });

            expect(result).toEqual({ success: true, data: { id: 's-new' } });
            const { data } = prisma.site.create.mock.calls[0][0];
            expect(data.profiles.create).toEqual(quarters.map((quarter) => ({
                quarter, totalItCapacityMw: 5, legacyItLoadMw: 1.2, mechanicalLoadMw: 0, adjustedMwOverride: null,
            })));
            expect(data.rates.create).toEqual(quarters.map((quarter) => ({ quarter, ratePerKwh: 0.12 })));
            expect(revalidatePath).toHaveBeenCalledWith('/scenarios/sc1');
        });

        it('applies explicit rate events instead of automatic escalation', async () => {
            prisma.scenario.findUnique.mockResolvedValue(scenarioWithInflation(0.1));
            prisma.site.create.mockResolvedValue({ id: 's-new' });

            await createSite('sc1', {
                name: 'Mt.Wash', electricityRatePerKwh: 0.0755,
                rateEvents: [{ quarter: '2024Q3', kind: 'set', value: 0.091 }, { quarter: '2025Q3', kind: 'multiply', value: 1.1 }],
            });

            const rates = prisma.site.create.mock.calls[0][0].data.rates.create.map((r: { ratePerKwh: number }) => r.ratePerKwh);
            expect(rates).toEqual([0.0755, 0.0755, 0.091, 0.091, 0.091, 0.091, 0.091 * 1.1, 0.091 * 1.1]);
        });

        it('rejects invalid input with field errors', async () => {
            const result = await createSite('sc1', { name: '', totalItCapacityMw: -1, rateEvents: [{ quarter: '2024-Q3', kind: 'set', value: 1 }] });

            expect(result).toMatchObject({
                success: false,
                fieldErrors: { name: expect.any(Array), totalItCapacityMw: expect.any(Array), 'rateEvents.0.quarter': expect.any(Array) },
            });
            expect(prisma.site.create).not.toHaveBeenCalled();
        });
    });

    describe('updateSite', () => {
        it('propagates capacity edits to profile quarters still at the old value', async () => {
            prisma.site.findUnique.mockResolvedValue(storedSite(buildRateSchedule({ initialRate: 0.1, quarters, inflationRate: 0.1 })));

            const result = await updateSite('s1', { totalItCapacityMw: 15, name: 'BayView+' });

            expect(result).toEqual({ success: true, data: { ratesRegenerated: false } });
            expect(prisma.site.update).toHaveBeenCalledWith({ where: { id: 's1' }, data: { totalItCapacityMw: 15, name: 'BayView+' } });
            expect(prisma.siteQuarterProfile.updateMany).toHaveBeenCalledWith({
                where: { siteId: 's1', totalItCapacityMw: 10 }, data: { totalItCapacityMw: 15 },
            });
            expect(prisma.siteQuarterRate.deleteMany).not.toHaveBeenCalled();
        });

        it('regenerates an automatic schedule when the rate changes', async () => {
            prisma.site.findUnique.mockResolvedValue(storedSite(buildRateSchedule({ initialRate: 0.1, quarters, inflationRate: 0.1 })));

            const result = await updateSite('s1', { electricityRatePerKwh: 0.2 });

            expect(result).toEqual({ success: true, data: { ratesRegenerated: true } });
            expect(createdRates()).toEqual(buildRateSchedule({ initialRate: 0.2, quarters, inflationRate: 0.1 })
                .map((r) => ({ siteId: 's1', ...r })));
        });

        it('leaves a custom schedule untouched and says so', async () => {
            prisma.site.findUnique.mockResolvedValue(storedSite(quarters.map((quarter) => ({ quarter, ratePerKwh: 0.091 }))));

            const result = await updateSite('s1', { electricityRatePerKwh: 0.2 });

            expect(result).toEqual({ success: true, data: { ratesRegenerated: false } });
            expect(prisma.siteQuarterRate.createMany).not.toHaveBeenCalled();
        });

        it('reports a missing site', async () => {
            prisma.site.findUnique.mockResolvedValue(null);

            expect(await updateSite('gone', { name: 'x' })).toEqual({ success: false, error: 'Site not found' });
        });
    });

    describe('deleteSite', () => {
        it('deletes the site row once; line items, profiles and rates cascade in the database', async () => {
            prisma.site.delete.mockResolvedValue({ scenarioId: 'sc1' });

            expect(await deleteSite('s1')).toEqual({ success: true });
            expect(prisma.site.delete).toHaveBeenCalledWith({ where: { id: 's1' }, select: { scenarioId: true } });
            expect(prisma.lineItem.deleteMany).not.toHaveBeenCalled();
            expect(prisma.siteQuarterProfile.deleteMany).not.toHaveBeenCalled();
            expect(prisma.siteQuarterRate.deleteMany).not.toHaveBeenCalled();
            expect(revalidatePath).toHaveBeenCalledWith('/scenarios/sc1');
        });
    });

    describe('updateSiteProfile', () => {
        it('upserts each quarter, defaulting new rows from the site', async () => {
            prisma.site.findUnique.mockResolvedValue(storedSite([]));

            const result = await updateSiteProfile('s1', [
                { quarter: '2024Q1', totalItCapacityMw: 11 },
                { quarter: '2030Q1', adjustedMwOverride: 0 },
            ]);

            expect(result).toEqual({ success: true });
            expect(prisma.siteQuarterProfile.upsert).toHaveBeenNthCalledWith(1, {
                where: { siteId_quarter: { siteId: 's1', quarter: '2024Q1' } },
                create: { siteId: 's1', quarter: '2024Q1', totalItCapacityMw: 11, legacyItLoadMw: 1, mechanicalLoadMw: 0.5, adjustedMwOverride: null },
                update: { totalItCapacityMw: 11 },
            });
            expect(prisma.siteQuarterProfile.upsert.mock.calls[1][0].update).toEqual({ adjustedMwOverride: 0 });
        });

        it('rejects duplicate quarters', async () => {
            const result = await updateSiteProfile('s1', [{ quarter: '2024Q1' }, { quarter: '2024Q1' }]);

            expect(result).toMatchObject({ success: false, fieldErrors: { '1.quarter': ['Duplicate quarter'] } });
        });
    });

    describe('updateSiteRates', () => {
        it('re-materializes the horizon from the initial rate and events', async () => {
            prisma.site.findUnique.mockResolvedValue(storedSite([]));
            const events = [{ quarter: '2025Q1', kind: 'set' as const, value: 0.3 }];

            const result = await updateSiteRates('s1', { initialRate: 0.2, events });

            const expected = buildRateSchedule({ initialRate: 0.2, quarters, events });
            expect(result).toEqual({ success: true, data: expected });
            expect(prisma.site.update).toHaveBeenCalledWith({ where: { id: 's1' }, data: { electricityRatePerKwh: 0.2 } });
            expect(prisma.siteQuarterRate.deleteMany).toHaveBeenCalledWith({ where: { siteId: 's1' } });
            expect(createdRates()).toEqual(expected.map((r) => ({ siteId: 's1', ...r })));
        });
    });

    describe('line items', () => {
        it('adds a fractional quantity with an activity mask', async () => {
            prisma.site.findUnique.mockResolvedValue({ scenarioId: 'sc1' });
            prisma.catalogItem.findUnique.mockResolvedValue({ id: 'c1' });
            prisma.lineItem.create.mockResolvedValue({ id: 'li1' });

            const result = await addLineItem('s1', {
                catalogItemId: 'c1', quantity: 2.5, utilityExempt: true, activeQuarters: ['2024Q3', '2024Q2', '2024Q3'],
            });

            expect(result).toEqual({ success: true, data: { id: 'li1' } });
            expect(prisma.lineItem.create).toHaveBeenCalledWith({
                data: {
                    catalogItemId: 'c1', quantity: 2.5, utilityExempt: true, siteId: 's1',
                    activities: { create: [{ quarter: '2024Q2' }, { quarter: '2024Q3' }] },
                },
            });
        });

        it('rejects zero quantity and reversed quarters', async () => {
            const result = await addLineItem('s1', { catalogItemId: 'c1', quantity: 0, startQuarter: '2025Q1', endQuarter: '2024Q4' });

            expect(result).toMatchObject({ success: false, fieldErrors: { quantity: expect.any(Array), endQuarter: expect.any(Array) } });
            expect(prisma.$transaction).not.toHaveBeenCalled();
        });

        it('reports an unknown catalog item as a field error', async () => {
            prisma.site.findUnique.mockResolvedValue({ scenarioId: 'sc1' });
            prisma.catalogItem.findUnique.mockResolvedValue(null);

            const result = await addLineItem('s1', { catalogItemId: 'nope', quantity: 1 });

            expect(result).toMatchObject({ success: false, fieldErrors: { catalogItemId: expect.any(Array) } });
            expect(prisma.lineItem.create).not.toHaveBeenCalled();
        });

        it('checks the merged schedule when updating one bound', async () => {
            prisma.lineItem.findUnique.mockResolvedValue({ startQuarter: '2025Q1', endQuarter: null, site: { scenarioId: 'sc1' } });

            const result = await updateLineItem('li1', { endQuarter: '2024Q4' });

            expect(result).toMatchObject({ success: false, fieldErrors: { endQuarter: expect.any(Array) } });
            expect(prisma.lineItem.update).not.toHaveBeenCalled();
        });

        it('clears the activity mask with an empty list', async () => {
            prisma.lineItem.findUnique.mockResolvedValue({ startQuarter: '2024Q1', endQuarter: null, site: { scenarioId: 'sc1' } });

            expect(await updateLineItem('li1', { activeQuarters: [] })).toEqual({ success: true });
            expect(prisma.lineItemActivity.deleteMany).toHaveBeenCalledWith({ where: { lineItemId: 'li1' } });
            expect(prisma.lineItemActivity.createMany).not.toHaveBeenCalled();
        });
    });

    describe('updateActuals', () => {
        it('persists actual fields and clears blank quarters', async () => {
            prisma.lineItem.findUnique.mockResolvedValue({ actualStartQuarter: null, actualEndQuarter: '2025Q1', site: { scenarioId: 'sc1' } });

            const result = await updateActuals('li1', {
                actualStartQuarter: '2024Q2', actualEndQuarter: '', actualQuantity: 3, varianceNotes: 'Shipped late',
            });

            expect(result).toEqual({ success: true });
            expect(prisma.lineItem.update).toHaveBeenCalledWith({
                where: { id: 'li1' },
                data: { actualStartQuarter: '2024Q2', actualEndQuarter: null, actualQuantity: 3, varianceNotes: 'Shipped late' },
            });
            expect(revalidatePath).toHaveBeenCalledWith('/scenarios/sc1');
        });

        it('rejects fractional actual quantities and bad quarters', async () => {
            const result = await updateActuals('li1', { actualQuantity: 1.5, actualStartQuarter: '2024-Q2' });

            expect(result).toMatchObject({
                success: false,
                fieldErrors: { actualQuantity: expect.any(Array), actualStartQuarter: expect.any(Array) },
            });
            expect(prisma.$transaction).not.toHaveBeenCalled();
        });
    });
});
