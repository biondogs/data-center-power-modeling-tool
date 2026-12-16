"use client";
import { useState } from "react";
import type { CatalogItem } from "@prisma/client";
import type { ScenarioWithDetails, ScenarioProjection } from "@/lib/services/projection";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { createSite, deleteSite, updateSite } from "@/lib/actions";
import { WhatIfDialog } from "@/components/whatif/WhatIfDialog";
import { ActivityTimeline, ProjectReport } from "./ScheduleReports";
import { ScenarioHeader } from "./ScenarioHeader";
import { Editor, Field, number, text } from "./Editor";
import { assumptionValue, sortSites, capacityAlerts, capacityStatus } from "./model";
import { formatPercent } from "./format";
import { SiteSettingsEditor } from "./SiteSettingsEditor";
import { SitePlanEditor } from "./SitePlanEditor";
import { PowerChart } from "./PowerChart";
import { ReportTable } from "./ReportTable";

export function ScenarioView({
  scenario,
  projection,
  catalogItems,
}: {
  scenario: ScenarioWithDetails;
  projection: ScenarioProjection;
  catalogItems: CatalogItem[];
}) {
  const sites = sortSites(scenario.sites);
  const [selected, select] = useState<string | undefined>(sites[0]?.id);
  const [panel, setPanel] = useState("Deployments");
  const site = selected === "total" ? undefined : (sites.find((s) => s.id === selected) ?? sites[0]);
  const id = site?.id ?? "total";
  const inflation = assumptionValue(scenario.assumptions, "inflation_rate");
  const data = site ? projection.sites[id] : projection.totals;
  const name = site?.name ?? "Scenario total";
  const quarters = data.map((p) => p.quarter);
  const alerts = site
    ? capacityAlerts(capacityStatus(data, site))
    : sites.flatMap((s) =>
        capacityAlerts(capacityStatus(projection.sites[s.id], s))
          .filter((a) => a.level !== "ok")
          .map((a) => ({ ...a, key: s.id + a.key, title: `${s.name}: ${a.title}` })),
      );
  const panels = site
    ? ["Deployments", "Analysis", "Report", "Timeline", "Settings"]
    : ["Analysis", "Report", "Projects"];
  return (
    <div className="space-y-5 text-sm tabular-nums [overflow-wrap:anywhere] max-md:[&_button]:min-h-11 [&_button:focus-visible]:outline-2 [&_button:focus-visible]:outline-foreground">
      <ScenarioHeader scenario={scenario} projection={projection}>
        {!!sites.length && (
          <WhatIfDialog scenario={scenario} catalog={catalogItems} site={site ?? sites[0]} />
        )}
      </ScenarioHeader>
      <Tabs value={id} onValueChange={select} className="gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-y py-3">
          {!!sites.length && (
            <TabsList aria-label="Sites" className="h-auto max-w-full flex-wrap justify-start">
              {[...sites, { id: "total", name: "Scenario total" }].map((s) => (
                <TabsTrigger
                  className="h-auto flex-none max-w-full whitespace-normal px-3 py-2"
                  key={s.id}
                  value={s.id}
                >
                  {s.name}
                </TabsTrigger>
              ))}
            </TabsList>
          )}
          <div className="flex flex-wrap gap-2">
            <Editor
              title="Add site"
              description="These values initialize the quarterly profile and electricity schedule."
              submit="Create site"
              trigger={<Button variant={sites.length ? "outline" : "default"}>Add site</Button>}
              save={(f) =>
                createSite(scenario.id, {
                  name: text(f, "name"),
                  totalItCapacityMw: number(f, "totalItCapacityMw"),
                  electricityRatePerKwh: number(f, "electricityRatePerKwh"),
                  rateEvents: text(f, "mode") === "flat" ? [] : undefined,
                })
              }
              done={(result) => {
                if (result) {
                  select(result.id);
                  setPanel("Deployments");
                }
              }}
            >
              <Field name="name" label="Site name" required />
              <Field name="totalItCapacityMw" label="IT capacity (MW)" type="number" min={0} required />
              <Field
                name="electricityRatePerKwh"
                label="Initial rate ($/kWh)"
                type="number"
                min={0}
                defaultValue={0.1}
                required
              />
              <Field
                name="mode"
                label="Rate behavior"
                options={[
                  ["auto", `Increase ${formatPercent(inflation)} each Q3`],
                  ["flat", "Flat rate"],
                ]}
              />
            </Editor>
            {site && (
              <Editor
                title="Rename site"
                description={site.name}
                trigger={<Button variant="ghost">Rename</Button>}
                submit="Save name"
                save={(f) => updateSite(site.id, { name: text(f, "name") })}
              >
                <Field label="Site name" name="name" defaultValue={site.name} required />
              </Editor>
            )}
            {site && (
              <Editor
                title={`Delete ${site.name}?`}
                description="This permanently removes the site, its deployments, actuals and schedules."
                trigger={<Button variant="ghost">Delete site</Button>}
                submit="Confirm deletion"
                destructive
                save={() => deleteSite(site.id)}
                done={() => select(sites.find((s) => s.id !== id)?.id)}
              >
                {null}
              </Editor>
            )}
          </div>
        </div>
        {!sites.length ? (
          <p>Add a site to start planning deployments.</p>
        ) : (
          <TabsContent key={id} value={id} className="min-w-0">
            <Tabs
              value={panels.includes(panel) ? panel : panels[0]}
              onValueChange={setPanel}
              className="gap-4"
            >
              <TabsList aria-label="Workspace" className="h-auto max-w-full flex-wrap bg-background p-0">
                {panels.map((p) => (
                  <TabsTrigger
                    key={p}
                    value={p}
                    className="h-auto px-3 py-2 data-[state=active]:bg-muted data-[state=active]:shadow-none"
                  >
                    {p}
                  </TabsTrigger>
                ))}
              </TabsList>
              {site && (
                <>
                  <TabsContent value="Deployments">
                    <SitePlanEditor site={site} catalog={catalogItems} quarters={quarters} />
                  </TabsContent>
                  <TabsContent value="Timeline" className="min-w-0 overflow-auto">
                    <ActivityTimeline site={site} quarters={quarters} />
                  </TabsContent>
                  <TabsContent value="Settings">
                    <SiteSettingsEditor
                      site={site}
                      projection={data}
                      inflation={assumptionValue(scenario.assumptions, "inflation_rate", site.inflationRate)}
                    />
                  </TabsContent>
                </>
              )}
              <TabsContent value="Analysis" className="min-w-0 space-y-4">
                <PowerChart data={data} siteName={name} />
                <h2 className="text-lg font-semibold">Capacity alerts</h2>
                {!alerts.length && <p>All sites are within their limits.</p>}
                {alerts.map((a) => (
                  <div key={a.key}>
                    <strong className={a.level === "critical" ? "text-destructive" : ""}>{a.title}</strong>
                    <p>{a.detail}</p>
                  </div>
                ))}
              </TabsContent>
              <TabsContent value="Report" className="min-w-0">
                <ReportTable projections={data} siteName={name} />
              </TabsContent>
              {!site && (
                <TabsContent value="Projects" className="min-w-0 overflow-auto">
                  <ProjectReport scenario={scenario} names={projection.siteNames} quarters={quarters} />
                </TabsContent>
              )}
            </Tabs>
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}
