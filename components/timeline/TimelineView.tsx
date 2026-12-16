"use client";

import { useState } from "react";
import type { CatalogItem, LineItem } from "@prisma/client";
import { activityMask, linePowerMw } from "@/lib/engine/projector";
import { TimeUtils } from "@/lib/engine/time";

interface TimelineViewProps {
  lineItems: (LineItem & { catalogItem: CatalogItem; activities?: { quarter: string }[] })[];
  horizonStart: string;
  horizonEnd: string;
  siteName?: string;
}

export function TimelineView({ lineItems, horizonStart, horizonEnd, siteName }: TimelineViewProps) {
  const [compact, setCompact] = useState(false);
  const quarters = TimeUtils.generateRange(horizonStart, horizonEnd);
  const rows = lineItems.map(line => ({ line, active: activityMask(line, quarters) }));
  const count = rows.filter(row => row.active.includes(true)).length;
  return <section className="min-w-0 space-y-3">
    <h2 className="text-lg font-semibold [overflow-wrap:anywhere]">Deployment timeline{siteName && ` · ${siteName}`}</h2>
    {!rows.length ? <p>Add deployments to see their active quarters.</p> : <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p>{count} of {rows.length} deployments active during {horizonStart} – {horizonEnd}. Filled cells show active quarters.</p>
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" className="size-5 accent-primary" checked={compact} onChange={e => setCompact(e.target.checked)} />
          Compact quarters
        </label>
      </div>
      <div tabIndex={0} role="region" aria-label="Deployment schedule" className="panel max-h-[65dvh] overflow-auto">
        <table className="w-full border-separate border-spacing-0 text-xs">
          <thead className="sticky top-0 z-10 bg-muted"><tr>
            <th className="sticky left-0 bg-muted p-3 text-left">Hardware / project</th>
            {quarters.map(q => <th key={q} className={compact ? "h-20 min-w-8" : "min-w-20 py-3"}>
              <span className={compact ? "[writing-mode:vertical-rl]" : ""}>{q}</span>
            </th>)}
          </tr></thead>
          <tbody>{rows.map(({ line, active }) => <tr key={line.id}>
            <th scope="row" className="sticky left-0 z-1 w-40 min-w-36 border-t bg-card p-2 text-left font-medium sm:min-w-56 [overflow-wrap:anywhere]">
              {line.catalogItem.name} × {line.quantity}
              <span className="block font-normal text-muted-foreground">{line.projectTag || "Unassigned"} · {active.includes(true) ? `${linePowerMw(line).toFixed(3)} MW` : "Inactive"}</span>
            </th>
            {active.map((on, i) => <td key={quarters[i]} className="border-t border-l px-px">
              <span className={`relative block h-5 ${on ? "bg-primary" : "bg-muted"}`}>
                <span className="sr-only">{on ? "Active" : "Inactive"}</span>
              </span>
            </td>)}
          </tr>)}</tbody>
        </table>
      </div>
    </>}
  </section>;
}
