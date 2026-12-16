"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DashboardSummary } from "./DashboardSummary";
import { ScenarioAggregateChart } from "./ScenarioAggregateChart";
import { thousands } from "./metrics";
import type { Series } from "./series";

export function DashboardView({ scenarios, fiscalYear, initialId }: { scenarios: Series[]; fiscalYear: number; initialId?: string }) {
  const [id, setId] = useState(initialId ?? scenarios.find(s => s.isBase)?.id);
  const selected = scenarios.find(s => s.id === id) ?? scenarios[0];
  if (!selected) return <section className="space-y-4">
    <h1 className="text-2xl font-semibold">Dashboard</h1>
    <p>Create a scenario to start planning power and costs.</p>
    <Button asChild><Link href="/scenarios">Go to scenarios</Link></Button>
  </section>;
  return <div className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold">Dashboard</h1>
      <Button asChild><Link href={`/scenarios/${selected.id}`}>Open scenario <ArrowRight /></Link></Button>
    </div>
    <section className="space-y-3">
      <label className="flex flex-wrap items-center gap-3 font-medium">Scenario
        <select className="model-field sm:max-w-sm" value={selected.id} onChange={e => setId(e.target.value)}>
          {scenarios.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <span className="font-normal text-muted-foreground">{selected.horizon}</span>
      </label>
      <DashboardSummary points={selected.points} year={fiscalYear} />
    </section>
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_15rem]">
      <ScenarioAggregateChart scenarios={scenarios} />
      <section className="panel p-4">
        <h2 className="mb-3 text-lg font-semibold">Planning tools</h2>
        {[[`/?report=projects&scenario=${selected.id}`, "Projects"], [`/?report=timeline&scenario=${selected.id}`, "Timeline"],
          ["/scenarios", "Manage scenarios"], ["/scenarios/compare", "Compare scenarios"], ["/catalog", "Hardware catalog"]].map(([href, label]) =>
          <Link key={href} href={href} className="model-link flex min-h-11 items-center justify-between border-t">{label}<ArrowRight className="size-4" /></Link>)}
      </section>
    </div>
    {!!selected.points.length && <details className="panel">
      <summary className="cursor-pointer p-4 font-medium [overflow-wrap:anywhere]">Quarterly report · {selected.name}</summary>
      <div className="overflow-x-auto">
        <table className="model-table text-right">
          <thead><tr><th>Quarter</th><th>IT (MW)</th><th>Adjusted (MW)</th><th>Utility ($K)</th><th>Capex ($K)</th></tr></thead>
          <tbody>{selected.points.map(p => <tr key={p.quarter}><th>{p.quarter}</th><td>{p.totalItPowerMw.toFixed(3)}</td>
            <td>{p.adjustedPowerMw.toFixed(3)}</td><td>{thousands(p.utilityCost)}</td><td>{thousands(p.capex)}</td></tr>)}</tbody>
        </table>
      </div>
    </details>}
  </div>;
}
