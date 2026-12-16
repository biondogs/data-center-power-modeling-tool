import type { SiteQuarterProfile, SiteQuarterRate } from '@prisma/client';

export type ProfileRow = Omit<SiteQuarterProfile, 'siteId'>;
export type RateRow = Omit<SiteQuarterRate, 'siteId'>;
export type RateEvent = Readonly<{ quarter: string; kind: 'set' | 'multiply'; value: number }>;

/** Chronological quarters. Explicit events replace automatic July escalation entirely. */
export function buildRateSchedule(input: {
    readonly initialRate: number;
    readonly quarters: readonly string[];
    readonly events?: readonly RateEvent[];
    readonly inflationRate?: number;
}): RateRow[] {
    let rate = input.initialRate;
    return input.quarters.map((quarter, i) => {
        if (input.events) {
            for (const event of input.events) {
                if (event.quarter === quarter) {
                    rate = event.kind === 'set' ? event.value : rate * event.value;
                }
            }
        } else if (i > 0 && quarter.endsWith('Q3')) {
            rate *= 1 + (input.inflationRate ?? 0.10);
        }
        return { quarter, ratePerKwh: rate };
    });
}

/** Constant site defaults, ready for nested create. Profiles can outlast the model. */
export function buildProfile(input: {
    readonly quarters: readonly string[];
    readonly totalItCapacityMw: number;
    readonly legacyItLoadMw?: number;
    readonly mechanicalLoadMw?: number | null;
    readonly adjustedMwOverride?: number | null;
}): ProfileRow[] {
    return input.quarters.map(quarter => ({
        quarter, totalItCapacityMw: input.totalItCapacityMw,
        legacyItLoadMw: input.legacyItLoadMw ?? 0,
        mechanicalLoadMw: input.mechanicalLoadMw ?? null,
        adjustedMwOverride: input.adjustedMwOverride ?? null,
    }));
}
