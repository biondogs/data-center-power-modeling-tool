"use client";

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { alignSeries } from "./metrics";
import type { Series } from "./series";

const color = (index: number) => `var(--chart-${index % 5 + 1})`;

export function ScenarioAggregateChart({ scenarios }: { scenarios: Series[] }) {
  const rows = alignSeries(scenarios);
  if (!rows.length) return <p>No site projections available.</p>;
  return <figure className="panel p-4">
    <h2 className="text-lg font-semibold">Quarterly IT power (MW)</h2>
    <div className="mt-4 h-72 min-w-0">
      <ResponsiveContainer width="100%" height="100%" minHeight={288} initialDimension={{ width: 600, height: 288 }}>
        <LineChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="quarter" tickLine={false} minTickGap={24} fontSize={12} stroke="var(--muted-foreground)" />
          <YAxis width={40} axisLine={false} tickLine={false} fontSize={12} stroke="var(--muted-foreground)" />
          <Tooltip formatter={value => `${Number(value).toFixed(3)} MW`}
            contentStyle={{ background: "var(--popover)", borderColor: "var(--border)", maxWidth: "70vw", overflowWrap: "anywhere" }} />
          {scenarios.map((s, index) => <Line key={s.id} name={s.name}
            dataKey={`points[${index}].totalItPowerMw`} stroke={color(index)} strokeWidth={2.5}
            strokeDasharray={index % 2 ? "6 4" : undefined} dot={{ r: 2.5 }} isAnimationActive={false} />)}
        </LineChart>
      </ResponsiveContainer>
    </div>
    <figcaption className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm">
      {scenarios.map((s, i) => <span key={s.id} className="min-w-0 [overflow-wrap:anywhere]">
        <span className="mr-2 inline-block size-2.5 rounded-full" style={{ background: color(i) }} />
        {s.name} · {s.points.length ? `peak ${Math.max(...s.points.map(p => p.totalItPowerMw)).toFixed(3)} MW` : "No sites"}
      </span>)}
    </figcaption>
  </figure>;
}
