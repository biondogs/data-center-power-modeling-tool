import { describe, it, expect, vi, beforeEach } from 'vitest';
import { exportAllScenarios, exportScenario } from './actions';

const { prisma } = vi.hoisted(() => ({
    prisma: {
        scenario: { findUnique: vi.fn(), findMany: vi.fn() },
        catalogItem: { findMany: vi.fn() },
    },
}));

vi.mock('@/lib/db', () => ({ prisma }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

const lineItem = (id: string, catalogItemId: string) => ({
    id, catalogItemId, projectTag: 'P1', sourceRow: 12, startQuarter: null, endQuarter: null,
    quantity: 2.5, powerMwOverride: null, typeOverride: null, capacityOverride: null,
    capexWeight: 1, capacityWeight: 1, utilityExempt: true,
    actualStartQuarter: null, actualEndQuarter: null, actualQuantity: null, varianceNotes: null,
    activities: [{ quarter: '2024Q2' }, { quarter: '2024Q3' }],
});

const scenario = {
    id: 'scenario-1', name: 'Test Scenario', description: null, isBase: false,
    horizonStart: '2024Q1', horizonEnd: '2024Q4', sourceVersion: 15, sourceSha256: 'abc',
    assumptions: [{ key: 'cooling_overhead', value: 0.2 }, { key: 'inflation_rate', value: 0 }],
    sites: [{
        id: 'site-1', name: 'BayView', totalItCapacityMw: 12,
        profiles: [{ quarter: '2024Q1', totalItCapacityMw: 12, legacyItLoadMw: 1, mechanicalLoadMw: 0.5, adjustedMwOverride: 0 }],
        rates: [{ quarter: '2024Q1', ratePerKwh: 0.1 }],
        lineItems: [lineItem('li-1', 'cat-1'), lineItem('li-2', 'cat-1'), lineItem('li-3', 'cat-2')],
    }],
};

const catalogItems = [
    { id: 'cat-1', name: 'H100', category: 'GPU', powerKw: 10.2, cost: 250000, serversPerBlock: 8 },
    { id: 'cat-2', name: 'Storage', category: 'Hdisk', powerKw: 1, cost: 1000, serversPerBlock: 1 },
];

describe('export actions', () => {
    beforeEach(() => {
        vi.resetAllMocks();
    });

    describe('exportScenario', () => {
        it('exports profiles, rates, activity masks and only the referenced catalog items', async () => {
            prisma.scenario.findUnique.mockResolvedValue(scenario);
            prisma.catalogItem.findMany.mockResolvedValue(catalogItems);

            const result = await exportScenario('scenario-1');

            if (!result.success) throw new Error(result.error);
            expect(result.data).toMatchObject({ version: '2.0', scenario, catalogItems });
            expect(new Date(result.data?.exportDate ?? '').toISOString()).toBe(result.data?.exportDate);
            expect(prisma.catalogItem.findMany).toHaveBeenCalledWith({
                where: { id: { in: ['cat-1', 'cat-2'] } }, orderBy: { name: 'asc' },
            });
            const include = prisma.scenario.findUnique.mock.calls[0][0].include;
            expect(Object.keys(include.sites.include).sort()).toEqual(['lineItems', 'profiles', 'rates']);
            expect(include.sites.include.lineItems.include.activities).toBeDefined();
        });

        it('skips the catalog query when the scenario has no line items', async () => {
            prisma.scenario.findUnique.mockResolvedValue({ ...scenario, sites: [{ ...scenario.sites[0], lineItems: [] }] });

            const result = await exportScenario('scenario-1');

            expect(result.success && result.data?.catalogItems).toEqual([]);
            expect(prisma.catalogItem.findMany).not.toHaveBeenCalled();
        });

        it('reports a missing scenario', async () => {
            prisma.scenario.findUnique.mockResolvedValue(null);

            expect(await exportScenario('missing')).toEqual({ success: false, error: 'Scenario not found' });
        });

        it('rejects a blank id without querying', async () => {
            const result = await exportScenario('');

            expect(result.success).toBe(false);
            expect(prisma.scenario.findUnique).not.toHaveBeenCalled();
        });

        it('reports database errors', async () => {
            prisma.scenario.findUnique.mockRejectedValue(new Error('Database connection failed'));
            vi.spyOn(console, 'error').mockImplementation(() => undefined);

            expect(await exportScenario('scenario-1')).toEqual({ success: false, error: 'Database connection failed' });
        });
    });

    describe('exportAllScenarios', () => {
        it('exports the full catalog and every scenario with the new tables', async () => {
            prisma.catalogItem.findMany.mockResolvedValue(catalogItems);
            prisma.scenario.findMany.mockResolvedValue([scenario]);

            const result = await exportAllScenarios();

            if (!result.success) throw new Error(result.error);
            expect(result.data).toMatchObject({ version: '2.0', catalogItems, scenarios: [scenario] });
            const query = prisma.scenario.findMany.mock.calls[0][0];
            expect(query.orderBy).toEqual({ createdAt: 'desc' });
            expect(Object.keys(query.include.sites.include).sort()).toEqual(['lineItems', 'profiles', 'rates']);
        });

        it('reports database errors', async () => {
            prisma.catalogItem.findMany.mockRejectedValue(new Error('Database error'));
            prisma.scenario.findMany.mockResolvedValue([]);
            vi.spyOn(console, 'error').mockImplementation(() => undefined);

            expect(await exportAllScenarios()).toEqual({ success: false, error: 'Database error' });
        });
    });
});
