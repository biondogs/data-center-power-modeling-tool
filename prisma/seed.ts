import fs from 'node:fs'
import path from 'node:path'
import { PrismaClient } from '@prisma/client'
import { TimeUtils } from '../lib/engine/time'

type Fixture = typeof import('../lib/engine/__fixtures__/workbook-v15.json')

export const BASELINE_NAME = 'V15 Baseline'
export const PLANNED_NAME = 'V15 + Planned (ARCH-2, Faculty)'
const PLANNED_START = '2027Q1'

// The desktop bundle (dist-electron/seed.cjs) ships the fixture next to itself.
function loadFixture(): Fixture {
    const candidates = [
        path.join(__dirname, 'workbook-v15.json'),
        path.join(__dirname, '../lib/engine/__fixtures__/workbook-v15.json'),
        path.join(process.cwd(), 'lib/engine/__fixtures__/workbook-v15.json'),
    ]
    const file = candidates.find(fs.existsSync)
    if (!file) throw new Error('workbook-v15.json not found in: ' + candidates.join(', '))
    return JSON.parse(fs.readFileSync(file, 'utf8'))
}

/** Pure mapping from the workbook fixture to database row shapes. */
export function buildV15(fixture: Fixture, planned: boolean) {
    const { quarters, assumptions, catalog, sites } = fixture
    const lastQuarter = quarters[quarters.length - 1]
    return {
        catalog: catalog.map(item => ({
            name: item.name,
            category: item.type,
            vendor: item.vendor,
            powerKw: item.powerKwPerServer,
            cost: item.pricePerServer,
            serversPerBlock: item.serversPerBlock,
            capacityType: item.capacityUnit,
            capacityVal: item.capacityPerServer,
        })),
        scenario: {
            name: planned ? PLANNED_NAME : BASELINE_NAME,
            description: planned
                ? `Workbook V15 plus its unscheduled planning rows (marked "(*)") active from ${PLANNED_START}.`
                : 'Reference workbook V15 (Modeling-infrastructure-costs-V15.xlsx) as imported.',
            isBase: !planned,
            sourceVersion: fixture.source.version,
            sourceSha256: fixture.source.sha256,
            horizonStart: quarters[0],
            horizonEnd: lastQuarter,
        },
        assumptions: [
            { key: 'cooling_overhead', value: assumptions.coolingOverhead },
            { key: 'inflation_rate', value: assumptions.inflationRate },
        ],
        sites: sites.map(site => {
            const profileRows = Object.entries(site.profile)
            const [, first] = profileRows[0]
            const exempt = new Set(profileRows.flatMap(([, row]) => row.exemptLineRows))
            return {
                site: {
                    name: site.name,
                    totalItCapacityMw: first.totalItCapacityMw,
                    baselineItPowerMw: first.legacyItLoadMw,
                    baselineMechanicalMw: first.mechanicalLoadMw ?? 0,
                    electricityRatePerKwh: Object.values(site.rateSchedule)[0],
                    inflationRate: assumptions.inflationRate,
                },
                profiles: profileRows.map(([quarter, row]) => ({
                    quarter,
                    totalItCapacityMw: row.totalItCapacityMw,
                    legacyItLoadMw: row.legacyItLoadMw,
                    mechanicalLoadMw: row.mechanicalLoadMw,
                    adjustedMwOverride: row.adjustedMwOverride,
                })),
                rates: Object.entries(site.rateSchedule).map(([quarter, ratePerKwh]) => ({ quarter, ratePerKwh })),
                lineItems: site.lineItems.map(line => {
                    const activates = planned && line.activeQuarters.length === 0
                    return {
                        catalogName: line.catalogName,
                        projectTag: line.projectTag,
                        sourceRow: line.sourceRow,
                        startQuarter: activates ? PLANNED_START : line.startQuarter,
                        endQuarter: activates ? lastQuarter : line.endQuarter,
                        quantity: line.quantityServers,
                        powerMwOverride: line.powerMwOverride,
                        typeOverride: line.typeOverride,
                        capacityOverride: line.capacityOverride,
                        capexWeight: line.capexWeight,
                        capacityWeight: line.capacityWeight,
                        utilityExempt: exempt.has(line.sourceRow),
                        activities: (activates
                            ? TimeUtils.generateRange(PLANNED_START, lastQuarter)
                            : line.activeQuarters
                        ).map(quarter => ({ quarter })),
                    }
                }),
            }
        }),
    }
}

async function main() {
    const prisma = new PrismaClient()
    try {
        const fixture = loadFixture()
        console.log('Seeding workbook V15...')
        const baseline = buildV15(fixture, false)
        const catalogIds = new Map<string, string>()
        for (const item of baseline.catalog) {
            const row = await prisma.catalogItem.upsert({ where: { name: item.name }, update: item, create: item })
            catalogIds.set(item.name, row.id)
        }

        for (const planned of [false, true]) {
            const data = buildV15(fixture, planned)
            await prisma.scenario.deleteMany({ where: { name: data.scenario.name } })
            await prisma.scenario.create({
                data: {
                    ...data.scenario,
                    assumptions: { create: data.assumptions },
                    sites: {
                        create: data.sites.map(({ site, profiles, rates, lineItems }) => ({
                            ...site,
                            profiles: { create: profiles },
                            rates: { create: rates },
                            lineItems: {
                                create: lineItems.map(({ catalogName, activities, ...line }) => ({
                                    ...line,
                                    catalogItem: { connect: { id: catalogIds.get(catalogName)! } },
                                    activities: { create: activities },
                                })),
                            },
                        })),
                    },
                },
            })
            console.log('  scenario: ' + data.scenario.name)
        }
        console.log('Seed complete.')
    } finally {
        await prisma.$disconnect()
    }
}

// Run only as the entry point (tsx prisma/seed.ts or the bundled seed.cjs), not when imported by tests.
if (/seed\.(ts|cjs)$/.test(process.argv[1] ?? '')) {
    main().catch(error => {
        console.error(error)
        process.exit(1)
    })
}
