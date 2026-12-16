import { getScenariosWithProjections } from "@/lib/services/data";

// Keep deployment details and per-site series out of the dashboard payload.
export async function loadSeries() {
  const entries = await getScenariosWithProjections();
  return entries.map(({ scenario, projection }) => ({
    id: scenario.id,
    name: scenario.name,
    isBase: scenario.isBase,
    horizon: `${scenario.horizonStart} – ${scenario.horizonEnd}`,
    points: projection.totals.map(({ quarter, totalItPowerMw, adjustedPowerMw, utilityCost, capex }) =>
      ({ quarter, totalItPowerMw, adjustedPowerMw, utilityCost, capex })),
  }));
}

export type Series = Awaited<ReturnType<typeof loadSeries>>[number];
