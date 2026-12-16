import { expect, it } from "vitest";
import { activityMask, type Deployment } from "@/lib/engine/projector";
import { buildRateSchedule } from "@/lib/engine/schedule";
import { Aggregator } from "@/lib/engine/aggregator";
import { formatK } from "./format";
import { actualsVariance, assumptionValue, describeSchedule, describeVariance, lineSchedule, rateEventsFrom, settingsRows } from "./model";

const quarters = ["2028Q1", "2028Q2", "2028Q3", "2028Q4"];

it("keeps projected legacy defaults and the site Q3 increase on an unchanged rate save", () => {
  const site = {
    totalItCapacityMw: 12, baselineItPowerMw: 2.5, baselineMechanicalMw: 0.75,
    electricityRatePerKwh: 0.08, inflationRate: 0.05, profiles: [], rates: [], lineItems: [],
  };
  const horizon = { horizonStart: quarters[0], horizonEnd: quarters[3] };
  const projection = Aggregator.aggregateSite(site, [], horizon);
  const rows = settingsRows(projection, site.profiles);
  expect(rows[2].profile).toEqual({ totalItCapacityMw: 12, legacyItLoadMw: 2.5, mechanicalLoadMw: 0.75 });
  expect(assumptionValue([], "inflation_rate", site.inflationRate)).toBe(0.05);
  const events = rateEventsFrom(rows.map(({ quarter, rate }) => ({ quarter, ratePerKwh: rate })));
  expect(buildRateSchedule({ quarters, initialRate: rows[0].rate, events }).map(r => r.ratePerKwh))
    .toEqual([0.08, 0.08, 0.084, 0.084]);
});

it("distinguishes a blank mechanical reading from recorded zero", () => {
  const profiles = quarters.map((quarter, i) => ({
    siteId: "site", quarter, totalItCapacityMw: 0, legacyItLoadMw: 0,
    mechanicalLoadMw: i === 0 ? null : 0, adjustedMwOverride: null,
  }));
  const projection = Aggregator.aggregateSite({
    totalItCapacityMw: 12, baselineItPowerMw: 2, baselineMechanicalMw: 1,
    electricityRatePerKwh: 0.1, profiles, lineItems: [], rates: quarters.map(quarter => ({ quarter, ratePerKwh: 0 })),
  }, [], { horizonStart: quarters[0], horizonEnd: quarters[3] });
  const rows = settingsRows(projection, profiles);
  expect(rows[0].profile.mechanicalLoadMw).toBeNull();
  expect(rows[1]).toMatchObject({ rate: 0, profile: { totalItCapacityMw: 0, legacyItLoadMw: 0, mechanicalLoadMw: 0 } });
});

it("shows explicit workbook gaps instead of an enclosing start/end interval", () => {
  const line = {
    quantity: 1.5,
    projectTag: null,
    startQuarter: quarters[0],
    endQuarter: quarters[3],
    activities: [{ quarter: quarters[0] }, { quarter: quarters[2] }, { quarter: quarters[3] }],
    catalogItem: { category: "GPU", powerKw: 10, cost: 100, capacityType: "GPU", capacityVal: 8 },
  } satisfies Deployment;
  const schedule = lineSchedule(line, quarters);
  expect(schedule.active).toEqual(activityMask(line, quarters));
  expect(describeSchedule(schedule)).toBe("2028Q1, 2028Q3 to 2028Q4");
});

it("does not label an unplanned actual start as on plan", () => {
  const variance = actualsVariance(
    {
      actualStartQuarter: "2028Q3",
      actualEndQuarter: null,
      actualQuantity: null,
      quantity: 1,
    },
    { first: null, last: null },
  );
  expect(describeVariance(variance)).toEqual(["No matching planned date"]);
});

it("round-trips a manually edited rate column without adding Q3 inflation", () => {
  for (const initialRate of [0.1, 1e-10]) {
    const rows = quarters.map((quarter, i) => ({ quarter, ratePerKwh: [initialRate, 0, 0.12, 0.12][i] }));
    expect(buildRateSchedule({ quarters, initialRate, events: rateEventsFrom(rows) })).toEqual(rows);
  }
  expect(formatK(728000)).toBe("$728.0K");
});
