"use client";
import { useState } from "react";
import type { CatalogItem } from "@prisma/client";
import { Dialog, DialogTrigger, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { EditorForm, Field, text, number } from "@/components/scenario/Editor";
import {
  assumptionValue,
  isAutoEscalated,
  sortLines,
  lineSchedule,
  type WorkspaceSite,
} from "@/components/scenario/model";
import { formatDelta, formatK, formatMw } from "@/components/scenario/format";
import { applyWhatIf } from "@/lib/actions";
import type { ScenarioWithDetails } from "@/lib/services/projection";
import { WhatIfEngine, type WhatIfChange } from "@/lib/engine/whatif";
import { TimeUtils } from "@/lib/engine/time";
import { WhatIfChangesSchema } from "@/lib/schemas";

type Props = { scenario: ScenarioWithDetails; catalog: CatalogItem[]; site: WorkspaceSite };

// The engine uses materialized rows. Mirror the two server-side propagation
// rules for preview only; never submit these derived rows as site scalars.
export function previewChanges(s: ScenarioWithDetails, changes: WhatIfChange[]) {
  const preview = [...changes];
  for (const change of changes) {
    if (change.type === "modifySite" && change.changes.totalItCapacityMw !== undefined) {
      const site = s.sites.find((x) => x.id === change.siteId);
      const limit = change.changes.totalItCapacityMw;
      if (site)
        preview.push({
          type: "modifySite",
          siteId: site.id,
          changes: {
            profiles: site.profiles.map((p) =>
              p.totalItCapacityMw === site.totalItCapacityMw ? { ...p, totalItCapacityMw: limit } : p,
            ),
          },
        });
    }
    if (change.type === "modifyAssumption" && change.key === "inflation_rate") {
      for (const site of s.sites) {
        const old = s.assumptions.find((a) => a.key === "inflation_rate")?.value ?? site.inflationRate;
        if (old !== change.value && isAutoEscalated(site.rates, site.electricityRatePerKwh, old))
          preview.push({ type: "modifySite", siteId: site.id, changes: { rates: [] } });
      }
    }
  }
  return WhatIfEngine.applyChanges(
    s.sites,
    s.assumptions,
    { horizonStart: s.horizonStart, horizonEnd: s.horizonEnd },
    preview,
  ).impact;
}

export function WhatIfDialog(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">What-if</Button>
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        className="max-h-[94dvh] grid-cols-1 overflow-auto [overflow-wrap:anywhere] max-sm:gap-2 max-sm:p-4 max-sm:[&_form]:space-y-2 max-sm:[&_fieldset]:space-y-2"
        onEscapeKeyDown={(e) => {
          if (document.querySelector("[role=dialog] form[aria-busy=true]")) e.preventDefault();
        }}
        onInteractOutside={(e) => e.preventDefault()}
      >
        <DialogTitle>What-if · {props.site.name}</DialogTitle>
        <DialogDescription>Preview the change across all sites before saving.</DialogDescription>
        <Simulation {...props} close={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function Simulation({ scenario: s, catalog, site, close }: Props & { close: () => void }) {
  const [mode, setMode] = useState(catalog.length ? "Add deployment" : "Assumptions");
  const [changes, setChanges] = useState<WhatIfChange[]>([]);
  const [selected, select] = useState("");
  const lines = sortLines(site.lineItems);
  const line = lines.find((l) => l.id === selected) ?? lines[0];
  const quarters = TimeUtils.generateRange(s.horizonStart, s.horizonEnd);
  const schedule = line && lineSchedule(line, quarters);
  const impact = changes.length ? previewChanges(s, changes) : null;
  const add = mode === "Add deployment";
  const edit = mode === "Change deployment";
  function draft(f: FormData): WhatIfChange[] {
    if (mode === "Assumptions")
      return [
        { type: "modifyAssumption", key: "cooling_overhead", value: number(f, "cooling") / 100 },
        { type: "modifyAssumption", key: "inflation_rate", value: number(f, "inflation") / 100 },
      ];
    if (mode === "Site capacity")
      return [
        {
          type: "modifySite",
          siteId: site.id,
          changes: { totalItCapacityMw: number(f, "limit"), electricalCapacityMw: number(f, "electrical") },
        },
      ];
    if (mode === "Remove deployment") return [{ type: "removeLineItem", lineItemId: line.id }];
    const fields = {
      quantity: number(f, "quantity"),
      startQuarter: text(f, "start") || null,
      endQuarter: text(f, "end") || null,
    };
    if (edit)
      return [
        {
          type: "modifyLineItem",
          lineItemId: line.id,
          changes: {
            ...(fields.startQuarter !== schedule.first || fields.endQuarter !== schedule.last
              ? { ...fields, activities: [] }
              : { quantity: fields.quantity }),
          },
        },
      ];
    const item = catalog.find((c) => c.id === text(f, "item")) ?? catalog[0];
    return [
      {
        type: "addLineItem",
        catalogItem: item,
        lineItem: { ...fields, siteId: site.id, catalogItemId: item.id, projectTag: text(f, "tag") || null },
      },
    ];
  }
  return (
    <>
      <EditorForm<unknown>
        submit={impact ? "Apply" : "Preview impact"}
        cancel={close}
        save={async (f) => {
          if (impact) return applyWhatIf(s.id, changes);
          const batch = draft(f);
          const parsed = WhatIfChangesSchema.safeParse(batch);
          if (!parsed.success) {
            const aliases: Record<string, string> = {
              startQuarter: "start",
              endQuarter: "end",
              projectTag: "tag",
            };
            const fieldErrors: Record<string, string[]> = {};
            for (const issue of parsed.error.issues) {
              const field = String(issue.path.at(-1));
              (fieldErrors[aliases[field] ?? field] ??= []).push(issue.message);
            }
            return {
              success: false,
              fieldErrors,
              error: parsed.error.issues.map((i) => i.message).join(". "),
            };
          }
          setChanges(batch);
          return { success: true };
        }}
        done={() => {
          if (impact) close();
        }}
      >
        <fieldset className="min-w-0 space-y-3" disabled={!!impact}>
          <label className="block text-sm font-medium">
            Change
            <select
              className="mt-1 block h-10 w-full rounded-md border border-foreground/60 bg-background px-2"
              value={mode}
              onChange={(e) => setMode(e.target.value)}
            >
              {catalog.length > 0 && <option>Add deployment</option>}
              {line && (
                <>
                  <option>Change deployment</option>
                  <option>Remove deployment</option>
                </>
              )}
              <option>Assumptions</option>
              <option>Site capacity</option>
            </select>
          </label>
          <div className="space-y-3" key={mode}>
            {add && <Field label="Hardware" name="item" options={catalog.map((c) => [c.id, c.name])} />}
            {(edit || mode === "Remove deployment") && (
              <label className="block text-sm">
                Deployment
                <select
                  value={line.id}
                  className="block h-10 w-full rounded border border-foreground/60 bg-background"
                  onChange={(e) => select(e.target.value)}
                >
                  {lines.map((l, i) => (
                    <option value={l.id} key={l.id}>
                      {i + 1}. {l.catalogItem.name} · {l.quantity} · {l.projectTag}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {(add || edit) && (
              <div key={line?.id} className="space-y-3">
                <Field
                  label="Servers"
                  type="number"
                  name="quantity"
                  required
                  defaultValue={add ? 1 : line.quantity}
                />
                {edit && !!line.activities.length && (
                  <p>Changing dates replaces the individual active quarters with a range.</p>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <Field
                    name="start"
                    label="Start quarter"
                    defaultValue={add ? quarters[0] : (schedule.first ?? "")}
                    required={add}
                  />
                  <Field name="end" label="End quarter" defaultValue={add ? "" : (schedule.last ?? "")} />
                </div>
                {add && <Field label="Project tag" name="tag" />}
              </div>
            )}
            {mode === "Assumptions" && (
              <>
                <Field
                  type="number"
                  name="cooling"
                  label="Cooling overhead (%)"
                  min={0}
                  max={100}
                  required
                  defaultValue={assumptionValue(s.assumptions, "cooling_overhead") * 100}
                />
                <Field
                  type="number"
                  name="inflation"
                  label="Annual inflation (%)"
                  min={0}
                  max={100}
                  required
                  defaultValue={assumptionValue(s.assumptions, "inflation_rate") * 100}
                />
              </>
            )}
            {mode === "Site capacity" && (
              <>
                <p>Only quarters matching the previous IT default change.</p>
                <Field
                  type="number"
                  name="limit"
                  label="Default IT limit (MW)"
                  min={0}
                  required
                  defaultValue={site.totalItCapacityMw}
                />
                <Field
                  type="number"
                  name="electrical"
                  label="Electrical capacity (MW)"
                  min={0}
                  required
                  defaultValue={site.electricalCapacityMw}
                />
              </>
            )}
          </div>
        </fieldset>
        {impact && (
          <div role="status" className="space-y-1 rounded-md bg-muted p-3 text-sm">
            <strong>Scenario impact</strong>
            <p>Peak IT: {formatDelta(impact.peakPowerDelta, (n) => formatMw(n, 3))}</p>
            <p>Utility: {formatDelta(impact.totalUtilityDelta, formatK)}</p>
            <p>Capex: {formatDelta(impact.totalCapexDelta, formatK)}</p>
            <p>At or over limit: {impact.capacityViolations.join(", ") || "None"}</p>
            <Button type="button" variant="outline" onClick={() => setChanges([])}>
              Revise
            </Button>
          </div>
        )}
      </EditorForm>
    </>
  );
}
