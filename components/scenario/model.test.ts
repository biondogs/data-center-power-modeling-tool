import { expect, it } from "vitest";
import { activityMask, type Deployment } from "@/lib/engine/projector";
import { buildRateSchedule } from "@/lib/engine/schedule";
import { formatK } from "./format";
import { actualsVariance, describeSchedule, describeVariance, lineSchedule, rateEventsFrom } from "./model";

const quarters = ["2028Q1", "2028Q2", "2028Q3", "2028Q4"];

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
  const rows = quarters.map((quarter, i) => ({ quarter, ratePerKwh: [0.1, 0, 0.12, 0.12][i] }));
  expect(buildRateSchedule({ quarters, initialRate: 0.1, events: rateEventsFrom(rows) })).toEqual(rows);
  expect(formatK(728000)).toBe("$728.0K");
});
