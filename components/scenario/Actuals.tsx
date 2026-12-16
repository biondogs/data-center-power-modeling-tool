"use client";

import { Button } from "@/components/ui/button";
import { updateActuals } from "@/lib/actions";
import { Editor, Field, number, text } from "./Editor";
import {
  actualsVariance,
  describeSchedule,
  describeVariance,
  type WorkspaceLine,
  type LineSchedule,
} from "./model";

export function Actuals({ line, schedule }: { line: WorkspaceLine; schedule: LineSchedule }) {
  const variance = actualsVariance(line, schedule);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Editor
        title={`Actuals · ${line.catalogItem.name}`}
        description={`Plan: ${line.quantity} servers · ${describeSchedule(schedule)}. Clear fields to remove recorded values.`}
        trigger={<Button variant="outline">Actuals</Button>}
        submit="Save actuals"
        save={(f) =>
          updateActuals(line.id, {
            actualQuantity: text(f, "actualQuantity") ? number(f, "actualQuantity") : null,
            actualStartQuarter: text(f, "actualStartQuarter"),
            actualEndQuarter: text(f, "actualEndQuarter"),
            varianceNotes: text(f, "varianceNotes"),
          })
        }
      >
        <Field
          label="Actual servers"
          name="actualQuantity"
          type="number"
          step={1}
          min={0}
          defaultValue={line.actualQuantity ?? ""}
        />
        <Field
          label="Actual start (YYYYQN)"
          name="actualStartQuarter"
          defaultValue={line.actualStartQuarter ?? ""}
        />
        <Field
          label="Actual end (YYYYQN)"
          name="actualEndQuarter"
          defaultValue={line.actualEndQuarter ?? ""}
        />
        <Field label="Variance notes" name="varianceNotes" defaultValue={line.varianceNotes ?? ""} />
      </Editor>
      <span>{describeVariance(variance).join(" · ")}</span>
    </div>
  );
}
