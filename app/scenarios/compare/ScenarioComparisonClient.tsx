"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ComparisonTable } from "@/components/comparison/ComparisonTable";
import { ScenarioAggregateChart } from "@/components/dashboard/ScenarioAggregateChart";
import type { Series } from "@/components/dashboard/series";

export function ScenarioComparisonClient({ scenarios }: { scenarios: Series[] }) {
  const [baseId, setBase] = useState(scenarios.find(s => s.isBase)?.id);
  const [otherId, setOther] = useState<string>();
  const base = scenarios.find(s => s.id === baseId) ?? scenarios[0];
  const other = scenarios.find(s => s.id === otherId && s !== base) ?? scenarios.find(s => s !== base);
  return <section className="space-y-6">
    <h1 className="text-2xl font-semibold">Compare scenarios</h1>
    {!other ? <>
      <p>Comparison needs two scenarios. Create a new plan or clone an existing one.</p>
      <Button asChild><Link href="/scenarios">Manage scenarios</Link></Button>
    </> : <>
      <div className="grid gap-4 sm:grid-cols-2">
        {[base, other].map((s, i) => <label key={i} className="grid min-w-0 gap-2 font-medium">
          {i ? "B · Alternative" : "A · Reference"}
          <select className="model-field" value={s.id} onChange={e => {
            const id = e.target.value;
            if (i === 0) {
              setBase(id);
              setOther(id === other.id ? base.id : other.id);
            } else {
              setOther(id);
              if (id === base.id) setBase(other.id);
            }
          }}>
            {scenarios.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
          </select>
          <span className="text-xs font-normal text-muted-foreground">{s.horizon}</span>
        </label>)}
      </div>
      <ScenarioAggregateChart scenarios={[base, other]} />
      <ComparisonTable base={base} other={other} />
    </>}
  </section>;
}
