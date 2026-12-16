import { DashboardView } from "@/components/dashboard/DashboardView";
import { loadSeries } from "@/components/dashboard/series";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getScenarioWithProjection } from "@/lib/services/data";
import { TimelineView } from "@/components/timeline/TimelineView";
import { ProjectPortfolioView } from "@/components/project/ProjectPortfolioView";

export const dynamic = "force-dynamic";

export default async function DashboardPage({ searchParams }: {
  searchParams: Promise<{ report?: string; scenario?: string; site?: string }>;
}) {
  const { report, scenario: id, site } = await searchParams;
  if (id && (report === "projects" || report === "timeline")) {
    const entry = await getScenarioWithProjection(id);
    if (!entry) notFound();
    const { scenario, projection } = entry;
    const active = scenario.sites.find(s => s.id === site) ?? scenario.sites[0];
    return <div className="space-y-6">
      <Link className="model-link" href={`/?scenario=${id}`}>Back to dashboard</Link>
      <h1 className="text-2xl font-semibold [overflow-wrap:anywhere]">{scenario.name}</h1>
      {report === "projects" ? <ProjectPortfolioView scenario={scenario} projections={projection.sites} /> :
        active ? <>
          <nav aria-label="Timeline site" className="flex flex-wrap gap-3">
            {scenario.sites.map(s => <Link key={s.id} href={`/?report=timeline&scenario=${id}&site=${s.id}`}
              aria-current={active.id === s.id ? "page" : undefined}
              className="rounded-md px-3 py-3 font-medium hover:bg-muted aria-[current=page]:bg-selected aria-[current=page]:text-selected-foreground [overflow-wrap:anywhere]">
              {s.name}
            </Link>)}
          </nav>
          <TimelineView lineItems={active.lineItems} horizonStart={scenario.horizonStart} horizonEnd={scenario.horizonEnd} siteName={active.name} />
        </> : <p>Add a site to see the timeline.</p>}
    </div>;
  }
  const scenarios = await loadSeries();
  const now = new Date();
  const fiscalYear = now.getFullYear() + Number(now.getMonth() >= 6);
  return <DashboardView scenarios={scenarios} fiscalYear={fiscalYear} initialId={id} />;
}
