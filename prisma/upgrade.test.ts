import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';
import { Projector } from '../lib/engine/projector';

const folder = join(process.cwd(), 'prisma', 'migrations');
const migrations = readdirSync(folder, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name).sort()
    .map(name => readFileSync(join(folder, name, 'migration.sql'), 'utf8'));

it.each([
    ['2026-Q2', '2026-Q4', [0, 0.1, 0.1, 0]],
    ['2026q2', '2026q4', [0, 0.1, 0.1, 0]],
    ['2026Q2', '2026Q4', [0, 0.1, 0.1, 0]],
    ['2026-q2', '2026Q4', [0, 0.1, 0.1, 0]],
    ['2026Q4', '2027-q1', [0, 0, 0, 0.1], '2026Q4'],
    ['2026-Q3', null, [0, 0, 0.1, 0.1]],
] as const)('preserves demand from %s to exclusive %s across the V15 upgrade', (start, end, demand, storedEnd?: string) => {
    const db = new DatabaseSync(':memory:');
    try {
        db.exec(migrations[0]);
        db.exec(`
            INSERT INTO Scenario (id,name,horizonStart,horizonEnd,updatedAt)
                VALUES ('plan','Plan','2026-q1','2026q4',CURRENT_TIMESTAMP);
            INSERT INTO Site (id,scenarioId,name) VALUES ('site','plan','Site');
            INSERT INTO CatalogItem (id,name,category,powerKw,cost,updatedAt)
                VALUES ('hw','Compute','CPU',10,100,CURRENT_TIMESTAMP);
        `);
        db.prepare(`INSERT INTO LineItem
            (id,siteId,catalogItemId,quantity,startQuarter,endQuarter,actualStartQuarter,actualEndQuarter,actualQuantity,updatedAt)
            VALUES ('line','site','hw',10,?,?,'2026-Q2','2026q4',7,CURRENT_TIMESTAMP)`).run(start, end);
        for (const sql of migrations.slice(1)) db.exec(sql);

        const [row] = db.prepare(`SELECT startQuarter,endQuarter,quantity,powerKw,actualStartQuarter,
            actualEndQuarter,actualQuantity,horizonStart,horizonEnd FROM LineItem
            JOIN CatalogItem ON catalogItemId=CatalogItem.id JOIN Site ON siteId=Site.id
            JOIN Scenario ON scenarioId=Scenario.id`).all();
        const points = Projector.projectLineItem({
            startQuarter: String(row.startQuarter),
            endQuarter: row.endQuarter === null ? null : String(row.endQuarter),
            quantity: Number(row.quantity), projectTag: null,
            catalogItem: { category: 'CPU', powerKw: Number(row.powerKw), cost: 100, capacityType: null, capacityVal: null },
        }, { horizonStart: '2026Q1', horizonEnd: '2026Q4' });
        expect(points.map(point => point.powerMw)).toEqual(demand);
        expect(row).toMatchObject({
            horizonStart: '2026Q1', horizonEnd: '2026Q4',
            actualStartQuarter: '2026Q2', actualEndQuarter: '2026Q4', actualQuantity: 7,
        });
        if (end === null) expect(row.endQuarter).toBeNull();
        if (storedEnd) expect(row.endQuarter).toBe(storedEnd);
        expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    } finally {
        db.close();
    }
});
