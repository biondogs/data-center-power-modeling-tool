import assert from 'node:assert/strict'
import { prisma } from '../lib/db'
import fixture from '../lib/engine/__fixtures__/workbook-v15.json'
import { projectScenario, scenarioDetailsInclude } from '../lib/services/projection'
import { BASELINE_NAME } from '../prisma/seed'

async function verify() {
    const scenarios = await prisma.scenario.findMany({
        where: { name: BASELINE_NAME },
        include: scenarioDetailsInclude,
    })
    assert.equal(scenarios.length, 1, `Expected exactly one seeded ${BASELINE_NAME}`)
    const projection = projectScenario(scenarios[0])
    const actual = new Map(Object.entries(projection.sites).map(([id, series]) =>
        [projection.siteNames[id], series] as const
    ))
    actual.set('total', projection.totals)
    assert.equal(actual.size, scenarios[0].sites.length + 1, 'Duplicate site name')
    assert.deepEqual([...actual.keys()].sort(), Object.keys(fixture.expected).sort())

    for (const [name, expected] of Object.entries(fixture.expected)) {
        const series = actual.get(name)
        assert(series, `Missing ${name}`)
        assert.deepEqual(series.map(point => point.quarter), fixture.quarters, `${name} horizon`)
        for (const [quarter, target] of Object.entries(expected)) {
            const point = series.find(row => row.quarter === quarter)
            assert(point, `Missing ${name} ${quarter}`)
            // Match lib/engine/golden.test.ts, including capexM in thousands.
            function check(metric: string, value: number, goal: number) {
                assert(Math.abs(value - goal) <= Math.max(1e-9, 1e-6 * Math.abs(goal)),
                    `${name} ${quarter} ${metric}: expected ${goal}, got ${value}`)
            }
            check('powerMw', point.totalItPowerMw, target.powerMw)
            check('adjustedMw', point.adjustedPowerMw, target.adjustedMw)
            check('utilityK', point.utilityCost / 1000, target.utilityK)
            check('capexM', point.capex / 1000, target.capexM)
            for (const [unit, count] of Object.entries(target.capacity)) {
                check(unit, point.capacity[unit], count)
            }
        }
    }
    console.log(`${BASELINE_NAME} matches workbook: ${scenarios[0].sites.length} sites plus total, ${fixture.quarters.length} quarters`)
}

verify().finally(() => prisma.$disconnect()).catch(error => {
    console.error(error)
    process.exitCode = 1
})
