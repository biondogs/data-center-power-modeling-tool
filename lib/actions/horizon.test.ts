import { expect, it } from "vitest";
import { extendRates } from "./shared";

it("applies every intervening Q3 price increase when moving to a disjoint horizon", () => {
    const site = {
        electricityRatePerKwh: 0.11,
        rates: [{ quarter: "2024Q4", ratePerKwh: 0.11 }],
    };

    const rates = extendRates(site, ["2027Q2", "2027Q3"], 0.1);

    expect(rates.map(row => row.quarter)).toEqual(["2027Q2", "2027Q3"]);
    expect(rates[0].ratePerKwh).toBeCloseTo(0.1331, 10);
    expect(rates[1].ratePerKwh).toBeCloseTo(0.14641, 10);
});
