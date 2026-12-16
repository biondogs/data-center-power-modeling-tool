import { getScenariosWithProjections, getCatalogItems } from "@/lib/services/data";
import { DashboardView } from "@/components/dashboard/DashboardView";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const [entries, catalogItems] = await Promise.all([getScenariosWithProjections(), getCatalogItems()]);

  const scenarioProjections = Object.fromEntries(
    entries.map(({ scenario, projection }) => [scenario.id, { name: scenario.name, projections: projection.totals }])
  );

  return (
    <DashboardView
      scenarios={entries.map(({ scenario }) => scenario)}
      catalogItems={catalogItems}
      scenarioProjections={scenarioProjections}
    />
  );
}
