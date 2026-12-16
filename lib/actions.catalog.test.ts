import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Prisma } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import { createCatalogItem, deleteCatalogItems, updateCatalogItem } from './actions';

const { prisma } = vi.hoisted(() => {
    const model = () => ({
        findMany: vi.fn(), create: vi.fn(), update: vi.fn(), deleteMany: vi.fn(),
    });
    return { prisma: { catalogItem: model(), $transaction: vi.fn() } };
});

vi.mock('@/lib/db', () => ({ prisma }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

const row = (id: string, name: string, lineItems = 0) => ({ id, name, _count: { lineItems } });

describe('catalog actions', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        prisma.$transaction.mockImplementation(async (fn: (tx: typeof prisma) => unknown) => fn(prisma));
    });

    describe('deleteCatalogItems', () => {
        it('deletes every unused item with one deleteMany inside a transaction', async () => {
            prisma.catalogItem.findMany.mockResolvedValue([row('1', 'H100-8'), row('2', 'H200-8')]);

            const result = await deleteCatalogItems(['1', '2']);

            expect(result).toEqual({ success: true, data: { deletedIds: ['1', '2'], failed: [] } });
            expect(prisma.$transaction).toHaveBeenCalledTimes(1);
            expect(prisma.catalogItem.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ['1', '2'] } } });
            expect(revalidatePath).toHaveBeenCalledWith('/catalog');
        });

        it('refuses in-use and missing items with per-item errors', async () => {
            prisma.catalogItem.findMany.mockResolvedValue([row('2', 'GPU-A100', 2), row('3', 'CPU-Xeon')]);

            const result = await deleteCatalogItems(['1', '2', '3']);

            if (!result.success) throw new Error(result.error);
            expect(result.data?.deletedIds).toEqual(['3']);
            expect(result.data?.failed).toEqual([
                { id: '1', error: 'Item not found: 1' },
                { id: '2', name: 'GPU-A100', error: 'Cannot delete "GPU-A100" - it\'s in use by 2 line item(s)' },
            ]);
            expect(prisma.catalogItem.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ['3'] } } });
        });

        it('writes nothing and skips revalidation when no item can be deleted', async () => {
            prisma.catalogItem.findMany.mockResolvedValue([row('1', 'H100-8', 1)]);

            const result = await deleteCatalogItems(['1']);

            expect(result.success).toBe(true);
            expect(prisma.catalogItem.deleteMany).not.toHaveBeenCalled();
            expect(revalidatePath).not.toHaveBeenCalled();
        });

        it('deduplicates requested ids', async () => {
            prisma.catalogItem.findMany.mockResolvedValue([row('1', 'H100-8')]);

            await deleteCatalogItems(['1', '1']);

            expect(prisma.catalogItem.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: { in: ['1'] } } }));
            expect(prisma.catalogItem.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ['1'] } } });
        });

        it('reports database errors as a failed result', async () => {
            prisma.catalogItem.findMany.mockResolvedValue([row('1', 'Test GPU')]);
            prisma.catalogItem.deleteMany.mockRejectedValue(new Error('Database error'));
            vi.spyOn(console, 'error').mockImplementation(() => undefined);

            expect(await deleteCatalogItems(['1'])).toEqual({ success: false, error: 'Database error' });
        });

        it('rejects blank ids before touching the database', async () => {
            const result = await deleteCatalogItems(['']);

            expect(result.success).toBe(false);
            if (!result.success) expect(result.fieldErrors?.['0']).toBeDefined();
            expect(prisma.$transaction).not.toHaveBeenCalled();
        });
    });

    describe('createCatalogItem', () => {
        const valid = { name: 'H100-8', category: 'GPU', powerKw: 10.2, cost: 250000 };

        it('stores blank optional text as null', async () => {
            prisma.catalogItem.create.mockResolvedValue({ id: 'c1' });

            const result = await createCatalogItem({ ...valid, vendor: '  ', model: 'H100', capacityVal: 8 });

            expect(result).toEqual({ success: true, data: { id: 'c1' } });
            expect(prisma.catalogItem.create).toHaveBeenCalledWith({
                data: { ...valid, vendor: null, model: 'H100', capacityVal: 8 },
                select: { id: true },
            });
        });

        it('rejects invalid numbers with field errors', async () => {
            const result = await createCatalogItem({ ...valid, powerKw: -1, serversPerBlock: 1.5 });

            expect(result.success).toBe(false);
            if (!result.success) {
                expect(Object.keys(result.fieldErrors ?? {}).sort()).toEqual(['powerKw', 'serversPerBlock']);
            }
            expect(prisma.catalogItem.create).not.toHaveBeenCalled();
        });

        it('maps a duplicate name to a field error', async () => {
            prisma.catalogItem.create.mockRejectedValue(new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
                code: 'P2002', clientVersion: 'test', meta: { target: ['name'] },
            }));

            const result = await createCatalogItem(valid);

            expect(result).toEqual({
                success: false,
                error: 'A record with this name already exists',
                fieldErrors: { name: ['Already exists'] },
            });
        });
    });

    describe('updateCatalogItem', () => {
        it('updates only the provided fields', async () => {
            const result = await updateCatalogItem('c1', { cost: 1000, rackSpaceU: 4 });

            expect(result).toEqual({ success: true });
            expect(prisma.catalogItem.update).toHaveBeenCalledWith({ where: { id: 'c1' }, data: { cost: 1000, rackSpaceU: 4 } });
        });

        it('rejects an empty name', async () => {
            const result = await updateCatalogItem('c1', { name: ' ' });

            expect(result.success).toBe(false);
            expect(prisma.catalogItem.update).not.toHaveBeenCalled();
        });
    });
});
