"use client";
import { CartesianGrid, LineChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { SiteProjection } from "@/lib/engine/aggregator";
import { powerSummary } from "./model";
import { formatK, formatMw, formatNumber } from "./format";

const power = [
  ["totalItPowerMw", "Raw IT"],
  ["adjustedPowerMw", "Adjusted"],
  ["totalItCapacityMw", "IT limit"],
];
const spend = [
  ["utility", "Utility"],
  ["capital", "Capex"],
];
const colors = [
  "var(--foreground)",
  "var(--chart-2)",
  "color-mix(in srgb, var(--chart-1) 75%, var(--foreground))",
];

export function PowerChart({ data, siteName }: { data: SiteProjection[]; siteName: string }) {
  const { peak, totalUtility, totalCapex } = powerSummary(data);
  if (!peak) return <p>No quarters available for {siteName}.</p>;
  const points = data.map((p) => ({ ...p, utility: p.utilityCost / 1000, capital: p.capex / 1000 }));
  const width = Math.max(320, data.length * 44 + 110);
  return (
    <section className="min-w-0 space-y-5">
      <h2 className="text-lg font-semibold">{siteName} analysis</h2>
      {[power, spend].map((series) => {
        const unit = series === power ? "MW" : "$K";
        return (
          <figure key={unit} className="space-y-2">
            <figcaption className="flex flex-wrap justify-between gap-2">
              <strong>
                {series === power
                  ? `Peak IT: ${formatMw(peak.totalItPowerMw)} in ${peak.quarter}`
                  : `Total utility: ${formatK(totalUtility)} · Capex: ${formatK(totalCapex)}`}
              </strong>
              <span className="flex flex-wrap gap-3">
                {series.map(([key, label], i) => (
                  <span key={key} className="flex items-center gap-1">
                    <svg width="20" height="8" aria-hidden>
                      <path
                        d="M0 4h20"
                        stroke={colors[i]}
                        strokeWidth="3"
                        strokeDasharray={["", "6 3", "2 2"][i]}
                      />
                    </svg>
                    {label}
                  </span>
                ))}{" "}
                ({unit})
              </span>
            </figcaption>
            <div
              className="overflow-x-auto"
              tabIndex={0}
              role="region"
              aria-label={`Quarterly ${unit} chart`}
            >
              <div style={{ minWidth: width, height: 252 }}>
                <ResponsiveContainer width="100%" height={252} initialDimension={{ width, height: 252 }}>
                  <LineChart data={points} margin={{ top: 10, right: 32, left: 8, bottom: 6 }}>
                    <CartesianGrid vertical={false} stroke="var(--border)" />
                    <XAxis
                      dataKey="quarter"
                      interval={0}
                      angle={-45}
                      textAnchor="end"
                      height={66}
                      tick={{ fontSize: 12, fill: "var(--foreground)" }}
                      padding={{ left: 18, right: 6 }}
                    />
                    <YAxis width={72} tick={{ fontSize: 12, fill: "var(--foreground)" }} />
                    <Tooltip
                      itemStyle={{ color: "var(--foreground)" }}
                      contentStyle={{ background: "var(--background)" }}
                      formatter={(v) => `${formatNumber(Number(v), unit === "MW" ? 3 : 1)} ${unit}`}
                    />
                    {series.map(([key, label], i) => (
                      <Line
                        key={key}
                        dataKey={key}
                        name={label}
                        stroke={colors[i]}
                        strokeWidth={2.5}
                        strokeDasharray={["", "6 3", "2 2"][i]}
                        dot={data.length === 1}
                        isAnimationActive={false}
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </figure>
        );
      })}
    </section>
  );
}
