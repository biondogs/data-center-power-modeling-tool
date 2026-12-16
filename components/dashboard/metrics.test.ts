import { expect, it } from "vitest";
import { alignSeries, fiscalUtility, thousands } from "./metrics";

const point = (quarter: string) => ({
  quarter, utilityCost: 2500, totalItPowerMw: 0, adjustedPowerMw: 0, capex: 0,
});

it("bills only a complete July through June fiscal year", () => {
  const points = ["2025Q2", "2025Q3", "2025Q4", "2026Q1", "2026Q2", "2026Q3"].map(point);
  expect(fiscalUtility(points, 2025)).toBeNull();
  expect(fiscalUtility(points, 2027)).toBeNull();
  expect(fiscalUtility(points, 2026)).toBe(10000);
  expect(thousands(10000)).toBe("10");
});

it("keeps equal and unmatched quarters distinct even for duplicate scenario names", () => {
  const series = { name: "Plan", isBase: false, horizon: "" };
  const rows = alignSeries([
    { ...series, id: "a", points: ["2026Q1", "2026Q2"].map(point) },
    { ...series, id: "b", points: ["2025Q4", "2026Q1"].map(point) },
  ]);
  expect(rows.map(row => row.quarter)).toEqual(["2025Q4", "2026Q1", "2026Q2"]);
  expect(rows.map(row => row.points.map(p => p?.totalItPowerMw))).toEqual([[undefined, 0], [0, 0], [0, undefined]]);
});
