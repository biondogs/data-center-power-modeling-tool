import { expect, it, vi } from "vitest";
import { projectScenario, type ScenarioWithDetails } from "@/lib/services/projection";
import { previewChanges } from "./WhatIfDialog";

vi.mock("@/lib/actions", () => ({}));

it("previews inflation only for automatic schedules and leaves the original rows unchanged", () => {
  const quarters = ["2028Q2", "2028Q3"];
  const scenario: ScenarioWithDetails = {
    id: "plan",
    name: "Test",
    isBase: false,
    description: null,
    sourceVersion: null,
    sourceSha256: null,
    createdAt: new Date(0),
    updatedAt: new Date(0),
    horizonStart: quarters[0],
    horizonEnd: quarters[1],
    assumptions: [{ id: "a", scenarioId: "plan", key: "inflation_rate", value: 0.1 }],
    sites: ["automatic", "custom"].map((id) => ({
      id,
      name: id,
      scenarioId: "plan",
      totalItCapacityMw: 5,
      electricalCapacityMw: 0,
      liquidCoolingCapacityKw: 0,
      airCoolingCapacityKw: 0,
      totalRackSpaceU: 0,
      usedRackSpaceU: 0,
      electricityRatePerKwh: 0.1,
      electricityRatePerKwy: null,
      inflationRate: 0.1,
      baselineItPowerMw: 0,
      baselineMechanicalMw: 0,
      baselineLiquidCoolingKw: 0,
      baselineAirCoolingKw: 0,
      baselineElectricalKw: 0,
      lineItems: [],
      profiles: quarters.map((quarter) => ({
        siteId: id,
        quarter,
        totalItCapacityMw: 5,
        legacyItLoadMw: 0,
        mechanicalLoadMw: 0,
        adjustedMwOverride: 1,
      })),
      rates: quarters.map((quarter, i) => ({
        siteId: id,
        quarter,
        ratePerKwh: i === 0 ? 0.1 : id === "custom" ? 0.2 : 0.11,
      })),
    })),
  };
  const before = projectScenario(scenario).totals;
  const impact = previewChanges(scenario, [{ type: "modifyAssumption", key: "inflation_rate", value: 0.2 }]);
  expect(impact.totalUtilityDelta).toBeCloseTo(0.01 * 1000 * 2190 * 1.2);
  expect(projectScenario(scenario).totals).toEqual(before);
});
