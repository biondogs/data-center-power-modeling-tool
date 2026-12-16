import { notFound } from "next/navigation";
import { getScenarioWithProjection, getCatalogItems } from "@/lib/services/data";
import { ScenarioView } from "@/components/scenario/ScenarioView";

interface PageProps {
    params: Promise<{ id: string }>;
}

export default async function ScenarioPage({ params }: PageProps) {
    const { id } = await params;
    const [result, catalogItems] = await Promise.all([getScenarioWithProjection(id), getCatalogItems()]);

    if (!result) {
        notFound();
    }

    const { scenario, projection } = result;
    return (
        <ScenarioView
            scenario={scenario}
            catalogItems={catalogItems}
            projections={projection.sites}
            siteNames={projection.siteNames}
        />
    );
}
