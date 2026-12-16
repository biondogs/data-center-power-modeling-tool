"use client";
import type { CatalogItem } from "@prisma/client";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { addLineItem, updateLineItem, deleteLineItem } from "@/lib/actions";
import { linePowerMw } from "@/lib/engine/projector";
import { Editor, Field, text, number } from "./Editor";
import { sortLines, describeSchedule, lineSchedule, type WorkspaceLine, type WorkspaceSite } from "./model";
import { formatMw, formatQuantity, formatNumber } from "./format";
import { Actuals } from "./Actuals";

type Plan = { site: WorkspaceSite; catalog: CatalogItem[]; quarters: string[] };

function Deployment({ site, catalog, quarters, line }: Plan & { line?: WorkspaceLine }) {
  const schedule = line && lineSchedule(line, quarters);
  const mask = schedule?.kind === "quarters";
  return (
    <Editor<unknown>
      title={line ? "Edit deployment" : "Add deployment"}
      description={`${site.name} · End quarter is inclusive. Leave it blank to keep running.`}
      trigger={line ? <Button variant="outline">Edit</Button> : <Button>Add deployment</Button>}
      submit={line ? "Save deployment" : "Create deployment"}
      save={(f) => {
        const startQuarter = text(f, "startQuarter"),
          endQuarter = text(f, "endQuarter");
        const catalogItemId = text(f, "catalogItemId");
        const replaceMask =
          mask && (startQuarter !== schedule.first || endQuarter !== schedule.last || f.has("replace"));
        const fields = {
          catalogItemId,
          quantity: number(f, "quantity"),
          projectTag: text(f, "projectTag"),
          ...(mask && !replaceMask ? {} : { startQuarter, endQuarter, activeQuarters: [] }),
          ...(line && catalogItemId !== line.catalogItemId
            ? { powerMwOverride: null, typeOverride: null, capacityOverride: null }
            : {}),
        };
        return line ? updateLineItem(line.id, fields) : addLineItem(site.id, fields);
      }}
    >
      <Field
        name="catalogItemId"
        label="Catalog item"
        defaultValue={line?.catalogItemId}
        required
        options={catalog.map((c) => [c.id, `${c.name} · ${formatNumber(c.powerKw, 3)} kW`])}
      />
      <Field
        name="quantity"
        type="number"
        label="Servers (fractions allowed)"
        defaultValue={line?.quantity ?? 1}
        required
      />
      <div className="grid grid-cols-2 gap-3">
        <Field
          name="startQuarter"
          label="Start quarter"
          defaultValue={line ? (schedule?.first ?? "") : quarters[0]}
          required={!line}
        />
        <Field
          name="endQuarter"
          label="End quarter"
          defaultValue={schedule?.last ?? line?.endQuarter ?? ""}
        />
      </div>
      {mask && (
        <div className="space-y-2 text-sm">
          <p>
            Active: {describeSchedule(schedule)}. Changing dates replaces individual quarters with one
            continuous range.
          </p>
          <label className="flex items-center gap-2">
            <input name="replace" type="checkbox" className="size-6 shrink-0" />
            Use a continuous range even if dates match
          </label>
        </div>
      )}
      {line &&
        (line.powerMwOverride !== null || line.typeOverride !== null || line.capacityOverride !== null) && (
          <p className="text-sm">
            This row has workbook overrides. Switching catalog items clears its power, type and capacity
            overrides.
          </p>
        )}
      <Field name="projectTag" label="Project tag" defaultValue={line?.projectTag ?? ""} />
    </Editor>
  );
}

export function SitePlanEditor(props: Plan) {
  const { site, catalog, quarters } = props;
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">
          {site.name} deployments ({site.lineItems.length})
        </h2>
        {catalog.length ? (
          <Deployment {...props} />
        ) : (
          <Link href="/catalog" className="underline">
            Add hardware to the catalog
          </Link>
        )}
      </div>
      {!site.lineItems.length ? (
        <p>No deployments planned for this site.</p>
      ) : (
        <table className="block w-full text-left md:table">
          <thead className="hidden bg-muted md:table-header-group [&_th]:p-2">
            <tr>
              <th>Hardware / project</th>
              <th>Servers</th>
              <th>Active quarters</th>
              <th>When active</th>
              <th>Actuals / variance</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody className="block md:table-row-group">
            {sortLines(site.lineItems).map((line) => {
              const schedule = lineSchedule(line, quarters);
              return (
                <tr
                  key={line.id}
                  className="grid grid-cols-2 items-center gap-2 border-b py-4 hover:bg-muted/40 md:table-row [&_td]:min-w-0 md:[&_td]:p-2"
                >
                  <td className="col-span-2">
                    <strong>{line.catalogItem.name}</strong>
                    {line.projectTag && <p>{line.projectTag}</p>}
                  </td>
                  <td>
                    {formatQuantity(line.quantity)}
                    <span className="md:hidden"> servers</span>
                  </td>
                  <td className="col-span-2">
                    {describeSchedule(schedule)}
                    {!schedule.activeCount && schedule.first && <p>Outside horizon</p>}
                  </td>
                  <td className="row-start-2 col-start-2 whitespace-nowrap">
                    {formatMw(linePowerMw(line), 3)}
                  </td>
                  <td className="col-span-2">
                    <Actuals line={line} schedule={schedule} />
                  </td>
                  <td className="col-span-2">
                    <div className="flex flex-wrap gap-1">
                      <Deployment {...props} line={line} />
                      <Editor
                        title={`Delete ${line.catalogItem.name}?`}
                        description={`${site.name} · ${line.quantity} servers. Actuals will also be removed.`}
                        submit="Delete deployment"
                        destructive
                        trigger={<Button variant="ghost">Delete</Button>}
                        save={() => deleteLineItem(line.id)}
                      >
                        {null}
                      </Editor>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}
