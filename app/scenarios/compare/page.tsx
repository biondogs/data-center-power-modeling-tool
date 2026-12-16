import { loadSeries } from "@/components/dashboard/series";
import { ScenarioComparisonClient } from "./ScenarioComparisonClient";

export const dynamic = "force-dynamic";

export default async function ComparePage() {
    const scenarios = await loadSeries();

    return <ScenarioComparisonClient scenarios={scenarios} />;
}
