"use client";
import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { updateScenario, updateScenarioAssumptions } from "@/lib/actions";
import type { ScenarioWithDetails, ScenarioProjection } from "@/lib/services/projection";
import { EditorForm, Editor, Field, text, number } from "./Editor";
import { assumptionValue } from "./model";
import { DeleteScenarioButton } from "./DeleteScenarioButton";
import { ExportScenarioButton } from "./ExportScenarioButton";

export function ScenarioHeader({
  scenario: s,
  projection,
  children,
}: {
  scenario: ScenarioWithDetails;
  projection: ScenarioProjection;
  children: ReactNode;
}) {
  const [edit, setEdit] = useState(false);
  const router = useRouter();
  const [kept, setKept] = useState<string[]>([]);
  if (edit)
    return (
      <EditorForm
        submit="Save scenario"
        cancel={() => setEdit(false)}
        done={() => setEdit(false)}
        save={(f) =>
          updateScenario(s.id, {
            name: text(f, "name"),
            description: text(f, "description"),
            horizonStart: text(f, "horizonStart"),
            horizonEnd: text(f, "horizonEnd"),
          })
        }
      >
        <h1 className="text-xl font-semibold">Edit scenario</h1>
        <Field label="Scenario name" name="name" defaultValue={s.name} required />
        <Field label="Description" name="description" defaultValue={s.description ?? ""} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Horizon start (YYYYQN)" name="horizonStart" defaultValue={s.horizonStart} required />
          <Field label="Horizon end (YYYYQN)" name="horizonEnd" defaultValue={s.horizonEnd} required />
        </div>
        <p className="text-sm">
          Shortening the horizon removes rates outside it. Profiles and deployments are kept.
        </p>
      </EditorForm>
    );
  return (
    <header className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="min-w-0 break-words text-2xl font-semibold">{s.name}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => setEdit(true)}>
            Edit scenario
          </Button>
          <Editor
            title="Scenario assumptions"
            description="Inflation changes automatic schedules each Q3. Custom rates stay as entered."
            trigger={<Button variant="outline">Assumptions</Button>}
            submit="Save assumptions"
            save={(f) =>
              updateScenarioAssumptions(s.id, {
                coolingOverhead: number(f, "coolingOverhead") / 100,
                inflationRate: number(f, "inflationRate") / 100,
                purchaseLeadQuarters: number(f, "purchaseLeadQuarters"),
              })
            }
            done={(data) => setKept(data?.preserved ?? [])}
          >
            <Field
              type="number"
              label="Cooling overhead (%)"
              name="coolingOverhead"
              defaultValue={assumptionValue(s.assumptions, "cooling_overhead") * 100}
              min={0}
              max={100}
              required
            />
            <Field
              type="number"
              label="Annual inflation (%)"
              name="inflationRate"
              defaultValue={assumptionValue(s.assumptions, "inflation_rate") * 100}
              min={0}
              max={100}
              required
            />
            <Field
              type="number"
              label="Purchase lead (quarters)"
              name="purchaseLeadQuarters"
              defaultValue={assumptionValue(s.assumptions, "purchase_lead_quarters")}
              min={0}
              max={8}
              step={1}
              required
            />
          </Editor>
          {children}
          <ExportScenarioButton
            scenarioId={s.id}
            scenarioName={s.name}
            projections={projection.sites}
            siteNames={projection.siteNames}
          />
          <DeleteScenarioButton
            scenarioId={s.id}
            scenarioName={s.name}
            isBase={s.isBase}
            onDelete={() => router.replace("/scenarios")}
          />
        </div>
      </div>
      <p className="break-words text-sm text-foreground/80">
        <strong>
          {s.horizonStart} – {s.horizonEnd}
        </strong>
        {s.description && ` · ${s.description}`}
      </p>
      {!!kept.length && (
        <p role="status">
          Custom rates preserved: {kept.join(", ")}{" "}
          <Button variant="ghost" onClick={() => setKept([])}>
            Dismiss
          </Button>
        </p>
      )}
    </header>
  );
}
