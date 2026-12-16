"use client";

import { Button } from "@/components/ui/button";
import { updateSiteProfile, updateSiteRates } from "@/lib/actions";
import { Editor, Field, number, text } from "./Editor";
import { formatRate, formatPercent } from "./format";
import { rateEventsFrom, isAutoEscalated, type WorkspaceSite } from "./model";

const columns = ["totalItCapacityMw", "legacyItLoadMw", "mechanicalLoadMw"] as const;
const labels = ["IT limit", "Legacy load", "Mechanical"];

function fill(form: HTMLFormElement, index: number, keys: readonly string[], length: number) {
  for (const key of keys) {
    const source = form.elements.namedItem(`${index}.${key}`);
    if (!(source instanceof HTMLInputElement)) continue;
    for (let i = index + 1; i < length; i++) {
      const target = form.elements.namedItem(`${i}.${key}`);
      if (target instanceof HTMLInputElement) target.value = source.value;
    }
  }
}

export function SiteSettingsEditor({
  site,
  quarters,
  inflation,
}: {
  site: WorkspaceSite;
  quarters: string[];
  inflation: number;
}) {
  const rows = quarters.map((quarter) => ({
    quarter,
    profile: site.profiles.find((p) => p.quarter === quarter),
    rate: site.rates.find((r) => r.quarter === quarter)?.ratePerKwh ?? site.electricityRatePerKwh,
  }));
  const automatic = isAutoEscalated(site.rates, site.electricityRatePerKwh, inflation);
  return (
    <section className="space-y-4">
      <h2 className="text-lg font-semibold">{site.name} settings</h2>
      <div className="flex flex-wrap gap-2">
        <Editor
          wide
          title="Quarterly profile"
          description="All loads in MW. Fill forward copies the three values to every following quarter. Blank mechanical means no recorded load."
          trigger={<Button>Edit profile</Button>}
          submit="Save profile"
          save={(f) =>
            updateSiteProfile(
              site.id,
              quarters.map((quarter, i) => ({
                quarter,
                totalItCapacityMw: number(f, `${i}.totalItCapacityMw`),
                legacyItLoadMw: number(f, `${i}.legacyItLoadMw`),
                mechanicalLoadMw: text(f, `${i}.mechanicalLoadMw`)
                  ? number(f, `${i}.mechanicalLoadMw`)
                  : null,
              })),
            )
          }
        >
          <div className="max-h-[52dvh] overflow-auto">
            <table className="w-full text-left text-sm [&_td]:p-1 [&_th]:p-1 [&_label]:sr-only [&_th:first-child]:sticky [&_th:first-child]:left-0 [&_th:first-child]:bg-background [&_input]:scroll-mt-12">
              <thead className="sticky top-0 z-10 bg-background">
                <tr>
                  <th>Quarter</th>
                  {labels.map((l) => (
                    <th key={l}>{l}</th>
                  ))}
                  <th>Copy row</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ quarter, profile }, i) => (
                  <tr key={quarter}>
                    <th>{quarter}</th>
                    {columns.map((key, j) => (
                      <td key={key} className="min-w-28">
                        <Field
                          label={`${quarter} ${labels[j]} (MW)`}
                          type="number"
                          name={`${i}.${key}`}
                          defaultValue={profile?.[key] ?? ""}
                          min={0}
                          required={j !== 2}
                        />
                      </td>
                    ))}
                    <td>
                      {i < rows.length - 1 && (
                        <Button
                          type="button"
                          variant="outline"
                          aria-label={`Fill forward from ${quarter}`}
                          onClick={(e) => {
                            if (e.currentTarget.form) fill(e.currentTarget.form, i, columns, rows.length);
                          }}
                        >
                          Fill forward
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Editor>
        <Editor
          title="Rate schedule"
          description="Edit the resolved $/kWh for each quarter. Fill forward replaces all subsequent rates."
          trigger={<Button variant="outline">Edit rates</Button>}
          submit="Save rates"
          save={(f) =>
            updateSiteRates(site.id, {
              initialRate: number(f, "0.rate"),
              events: rateEventsFrom(
                quarters.map((quarter, i) => ({ quarter, ratePerKwh: number(f, `${i}.rate`) })),
              ),
            })
          }
        >
          <div className="max-h-[50dvh] space-y-2 overflow-y-auto">
            {rows.map(({ quarter, rate }, i) => (
              <div className="flex items-end gap-2" key={quarter}>
                <Field
                  name={`${i}.rate`}
                  label={`${quarter} ($/kWh)`}
                  type="number"
                  min={0}
                  required
                  defaultValue={rate}
                />
                {i < rows.length - 1 && (
                  <Button
                    variant="outline"
                    type="button"
                    aria-label={`Fill rates from ${quarter}`}
                    onClick={(e) => {
                      if (e.currentTarget.form) fill(e.currentTarget.form, i, ["rate"], rows.length);
                    }}
                  >
                    Fill forward
                  </Button>
                )}
              </div>
            ))}
          </div>
        </Editor>
        <Editor
          title="Rebuild rates"
          description={`Replace every rate with a flat rate or apply ${formatPercent(inflation)} annual inflation each Q3.`}
          trigger={<Button variant="outline">Rebuild rates</Button>}
          submit="Replace rates"
          save={(f) =>
            updateSiteRates(site.id, {
              initialRate: number(f, "initialRate"),
              events: text(f, "mode") === "flat" ? [] : undefined,
            })
          }
        >
          <Field
            name="initialRate"
            label="Initial rate ($/kWh)"
            type="number"
            min={0}
            required
            defaultValue={site.electricityRatePerKwh}
          />
          <Field
            name="mode"
            label="Behavior"
            options={[
              ["auto", "Scenario inflation"],
              ["flat", "Flat rate"],
            ]}
          />
        </Editor>
      </div>
      <p>
        {automatic ? `Automatic Q3 inflation: ${formatPercent(inflation)}` : "Custom or flat schedule"} ·
        Power in MW
      </p>
      <div className="overflow-auto">
        <table className="w-full whitespace-nowrap text-right [&_th]:p-2 [&_td]:p-2 [&_tr]:border-b">
          <thead>
            <tr>
              <th>Quarter</th>
              {labels.map((l) => (
                <th key={l}>{l}</th>
              ))}
              <th>Rate</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ quarter, profile, rate }) => (
              <tr key={quarter}>
                <th>{quarter}</th>
                {columns.map((key) => (
                  <td key={key}>{profile?.[key] ?? "—"}</td>
                ))}
                <td>{formatRate(rate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
