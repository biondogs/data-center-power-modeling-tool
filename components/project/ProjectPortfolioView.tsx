"use client";

import type { Assumption, CatalogItem, LineItem, Scenario, Site } from "@prisma/client";
import { ProjectAggregator } from "@/lib/engine/project";
import { Projector } from "@/lib/engine/projector";
import type { SiteProjection } from "@/lib/engine/aggregator";
import { sumSiteProjections } from "@/lib/services/projection";
import { thousands } from "@/components/dashboard/metrics";

interface Props {
  scenario: Scenario & {
    sites: (Site & { lineItems: (LineItem & { catalogItem: CatalogItem })[] })[];
    assumptions: Assumption[];
  };
  projections: Record<string, SiteProjection[]>;
}

export function ProjectPortfolioView({ scenario, projections }: Props) {
  const settings = {
    horizonStart: scenario.horizonStart,
    horizonEnd: scenario.horizonEnd,
    purchaseLeadQuarters: scenario.assumptions.find(a => a.key === "purchase_lead_quarters")?.value,
  };
  const lines = scenario.sites.flatMap(site => site.lineItems);
  const points = lines.map(line => Projector.projectLineItem(line, settings));
  const projects = Object.values(ProjectAggregator.aggregateByProject(lines, points))
    .sort((a, b) => b.totalPowerMw - a.totalPowerMw);
  const names = new Map(scenario.sites.map(s => [s.id, s.name]));
  const totals = sumSiteProjections(Object.values(projections));
  const peak = totals.reduce<SiteProjection | undefined>((best, p) =>
    !best || best.totalItPowerMw < p.totalItPowerMw ? p : best, undefined);
  return <section className="min-w-0 space-y-4">
    <h2 className="text-lg font-semibold">Projects</h2>
    {!lines.length ? <p>Add deployments and assign project tags to group them here.</p> : <>
      {peak && <p>All sites peak at <strong>{peak.totalItPowerMw.toFixed(3)} MW</strong> in {peak.quarter}.
        {" "}Each project peak uses its own highest quarter.</p>}
      <div className="panel overflow-x-auto" tabIndex={0} role="region" aria-label="Project totals">
        <table className="model-table">
          <thead><tr><th className="sticky left-0 bg-muted">Project</th><th>Sites</th><th>Deployments</th><th>Peak IT (MW)</th><th>Capex ($K)</th></tr></thead>
          <tbody>{projects.map(p => <tr key={p.name}>
            <th scope="row" className="sticky left-0 min-w-32 max-w-48 bg-card [overflow-wrap:anywhere]">{p.name}</th>
            <td>{p.sites.map(id => names.get(id)).join(", ")}</td>
            <td>{p.lineItemCount}</td><td>{p.totalPowerMw.toFixed(3)}</td><td>{thousands(p.totalCapex)}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </>}
  </section>;
}
