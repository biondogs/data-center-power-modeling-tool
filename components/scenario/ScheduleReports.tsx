"use client";

import { useState } from "react";
import { Projector } from "@/lib/engine/projector";
import { ProjectAggregator, calculateProjectMetrics } from "@/lib/engine/project";
import type { ScenarioWithDetails } from "@/lib/services/projection";
import { lineSchedule, projectorSettings, sortLines, type WorkspaceSite } from "./model";
import { formatK, formatMw, formatQuantity } from "./format";
import { Field } from "./Editor";

export function ActivityTimeline({ site, quarters }: { site: WorkspaceSite; quarters: string[] }) {
  const [compact, setCompact] = useState(true);
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">{site.name} timeline</h2>
      {!site.lineItems.length ? (
        <p>Add deployments to populate this timeline.</p>
      ) : (
        <>
          <label className="flex min-h-11 items-center gap-2">
            <input
              className="size-6"
              type="checkbox"
              checked={!compact}
              onChange={(e) => setCompact(!e.target.checked)}
            />
            Show server counts in active quarters
          </label>
          <div
            className="relative max-h-[60dvh] overflow-auto"
            role="region"
            tabIndex={0}
            aria-label="Active quarters by deployment"
          >
            <table className="w-full border-separate border-spacing-0 text-center [&_th]:p-2">
              <thead className="sticky top-0 z-10 bg-muted">
                <tr>
                  <th className="sticky left-0 bg-muted text-left">Deployment</th>
                  {quarters.map((q) => (
                    <th key={q} className={compact ? "[writing-mode:vertical-lr]" : "whitespace-nowrap"}>
                      {q}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sortLines(site.lineItems).map((line) => (
                  <tr key={line.id}>
                    <th className="sticky left-0 min-w-28 max-w-44 border-b bg-background text-left">
                      {line.catalogItem.name}
                      <span className="block font-normal">{line.projectTag}</span>
                    </th>
                    {lineSchedule(line, quarters).active.map((active, i) => (
                      <td
                        key={quarters[i]}
                        className={`border-b p-1 whitespace-nowrap ${active ? "bg-primary/15" : "text-muted-foreground"}`}
                      >
                        {active ? (
                          compact ? (
                            <>
                              <span aria-hidden>●</span>
                              <span className="sr-only">Active</span>
                            </>
                          ) : (
                            formatQuantity(line.quantity)
                          )
                        ) : (
                          "–"
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

export function ProjectReport({
  scenario,
  names,
  quarters,
}: {
  scenario: ScenarioWithDetails;
  names: Record<string, string>;
  quarters: string[];
}) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("Name");
  const [group, setGroup] = useState("None");
  const settings = projectorSettings(scenario);
  const lines = scenario.sites.flatMap((site) => site.lineItems);
  const projects = ProjectAggregator.aggregateByProject(
    lines.map((line) => {
      const { active } = lineSchedule(line, quarters);
      return {
        ...line,
        startQuarter: quarters[active.indexOf(true)] ?? null,
        endQuarter: quarters[active.lastIndexOf(true)] ?? null,
      };
    }),
    lines.map((line) => Projector.projectLineItem(line, settings)),
  );
  const rows = Object.values(projects)
    .filter((project) => project.name.toLowerCase().includes(query.toLowerCase()))
    .map((project) => ({
      ...project,
      risk: calculateProjectMetrics(project).riskLevel,
      locations: project.sites
        .map((id) => names[id])
        .sort()
        .join(", "),
      schedule: project.startQuarter ? "Scheduled" : "Not scheduled",
    }))
    .sort((a, b) => {
      const byGroup =
        group === "Sites"
          ? a.locations.localeCompare(b.locations)
          : group === "Status"
            ? a.schedule.localeCompare(b.schedule)
            : 0;
      if (byGroup) return byGroup;
      if (sort === "Capex") return b.totalCapex - a.totalCapex;
      if (sort === "Start") return (a.startQuarter ?? "Z").localeCompare(b.startQuarter ?? "Z");
      if (sort === "Risk") {
        const rank = { high: 0, medium: 1, low: 2 };
        return rank[a.risk] - rank[b.risk];
      }
      return a.name.localeCompare(b.name);
    });
  return (
    <section className="space-y-4">
      <h2 className="text-lg font-semibold">Projects across all sites</h2>
      <div className="flex flex-wrap items-end gap-3">
        <Field
          label="Search projects"
          name="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <label>
          Sort by
          <select
            className="mt-1 block h-10 rounded-md border border-foreground/60 bg-background px-2"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
          >
            {["Name", "Capex", "Start", "Risk"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label>
          Group by
          <select
            className="mt-1 block h-10 rounded-md border border-foreground/60 bg-background px-2"
            value={group}
            onChange={(e) => setGroup(e.target.value)}
          >
            {["None", "Sites", "Status"].map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
        </label>
      </div>
      {!rows.length ? (
        <p>No matching projects. Check the search or add a deployment.</p>
      ) : (
        <div className="overflow-auto" tabIndex={0} role="region" aria-label="Project totals">
          <table className="w-full whitespace-nowrap text-left [&_td]:p-2 [&_th]:p-2 [&_tr]:border-b">
            <thead className="bg-muted">
              <tr>
                <th>Project</th>
                <th>Sites</th>
                <th>Deployments</th>
                <th>First active</th>
                <th>Last active</th>
                <th>Peak IT</th>
                <th>Capex</th>
                <th>Risk</th>
              </tr>
            </thead>
            {rows.map((r, i) => {
              const key = group === "Sites" ? "locations" : "schedule";
              return (
                <tbody key={r.name}>
                  {group !== "None" && rows[i - 1]?.[key] !== r[key] && (
                    <tr>
                      <th colSpan={8} scope="rowgroup">
                        {r[key]}
                      </th>
                    </tr>
                  )}
                  <tr>
                    <th>{r.name}</th>
                    <td>{r.locations}</td>
                    <td>{r.lineItemCount}</td>
                    <td>{r.startQuarter ?? "—"}</td>
                    <td>{r.endQuarter ?? "—"}</td>
                    <td className="whitespace-nowrap">{formatMw(r.totalPowerMw, 3)}</td>
                    <td>{formatK(r.totalCapex)}</td>
                    <td>{r.risk}</td>
                  </tr>
                </tbody>
              );
            })}
          </table>
        </div>
      )}
    </section>
  );
}
