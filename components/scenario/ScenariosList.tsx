"use client";

import { useState } from "react";
import Link from "next/link";
import type { Scenario } from "@prisma/client";
import { DeleteSelection } from "@/components/layout/DeleteSelection";
import { CreateScenarioDialog } from "./CreateScenarioDialog";

type Row = Pick<Scenario, "id" | "name" | "description" | "horizonStart" | "horizonEnd" | "isBase"> & { sites: number };

export function ScenariosList({ initialScenarios: rows }: { initialScenarios: Row[] }) {
  const [ids, setIds] = useState<string[]>([]);
  const selected = rows.filter(row => ids.includes(row.id));
  return <section className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold">Scenarios</h1>
      <CreateScenarioDialog />
    </div>
    {!rows.length ? <p className="panel p-6">No scenarios yet. Create a scenario to plan your first site.</p> : <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex min-h-11 items-center gap-3">
          <input className="size-5 accent-primary" type="checkbox" checked={selected.length === rows.length}
            onChange={e => setIds(e.target.checked ? rows.map(row => row.id) : [])} />
          Select all ({rows.length})
        </label>
        {selected.length > 0 ? <DeleteSelection kind="scenarios" selected={selected} onResult={() => setIds([])} />
          : <Link className="model-link" href="/scenarios/compare">Compare scenarios</Link>}
      </div>
      <ul className="panel divide-y">
        {rows.map(row => <li key={row.id} className="flex items-start gap-2 p-3 sm:items-center sm:gap-4">
          <label className="grid size-11 shrink-0 place-items-center">
            <input type="checkbox" aria-label={`Select ${row.name}`} checked={ids.includes(row.id)} className="size-5 accent-primary"
              onChange={e => setIds(e.target.checked ? [...ids, row.id] : ids.filter(id => id !== row.id))} />
          </label>
          <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[1fr_auto] sm:items-center sm:gap-6">
            <div className="[overflow-wrap:anywhere]">
              <Link href={`/scenarios/${row.id}`} className="model-link inline-block py-1 text-base">{row.name}</Link>
              {row.isBase && <span className="ml-2 text-xs text-muted-foreground">Baseline</span>}
              {row.description && <p className="text-muted-foreground">{row.description}</p>}
            </div>
            <p className="text-muted-foreground">{row.horizonStart} – {row.horizonEnd} · {row.sites} {row.sites === 1 ? "site" : "sites"}</p>
          </div>
          <CreateScenarioDialog source={row} />
        </li>)}
      </ul>
    </>}
  </section>;
}
