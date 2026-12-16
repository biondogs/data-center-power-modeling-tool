import { getScenarios } from "@/lib/services/data";
import { ScenariosList } from "@/components/scenario/ScenariosList";

export const dynamic = "force-dynamic";

export default async function ScenariosPage() {
  const scenarios = await getScenarios();

  return <ScenariosList initialScenarios={scenarios.map(({ id, name, description, isBase, horizonStart, horizonEnd, _count }) =>
    ({ id, name, description, isBase, horizonStart, horizonEnd, sites: _count.sites }))} />;
}
