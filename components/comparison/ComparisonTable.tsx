import { alignSeries, thousands } from "@/components/dashboard/metrics";
import type { Series } from "@/components/dashboard/series";

export function ComparisonTable({ base, other }: { base: Series; other: Series }) {
  const rows = alignSeries([base, other]);
  const peak = (s: Series) => Math.max(...s.points.map(p => p.totalItPowerMw));
  const total = (s: Series, key: "capex" | "utilityCost") => s.points.reduce((sum, p) => sum + p[key], 0);
  return <section className="space-y-3">
    <h2 className="text-lg font-semibold">Changes (B − A)</h2>
    {base.points.length && other.points.length ? <p>
      Across respective horizons: peak IT {(peak(other) - peak(base)).toFixed(3)} MW ·
      {" "}capex {thousands(total(other, "capex") - total(base, "capex"))} $K ·
      {" "}utility {thousands(total(other, "utilityCost") - total(base, "utilityCost"))} $K
    </p> : <p>Both scenarios need sites for a full comparison.</p>}
    <p className="text-muted-foreground">A dash means a quarter is unavailable or the percentage has no nonzero reference.</p>
    <div className="panel overflow-x-auto" role="region" aria-label="Quarterly changes" tabIndex={0}>
      <table className="model-table text-right">
        <thead><tr><th className="sticky left-0 bg-muted">Quarter</th><th>A IT (MW)</th><th>B IT (MW)</th><th>Δ IT (MW)</th>
          <th>Δ IT (%)</th><th>Δ adjusted (MW)</th><th>Δ utility ($K)</th><th>Δ capex ($K)</th></tr></thead>
        <tbody>{rows.map(({ quarter, points: [a, b] }) => <tr key={quarter}>
          <th className="sticky left-0 bg-card">{quarter}</th>
          <td>{a?.totalItPowerMw.toFixed(3) ?? "—"}</td><td>{b?.totalItPowerMw.toFixed(3) ?? "—"}</td>
          <td>{a && b ? (b.totalItPowerMw - a.totalItPowerMw).toFixed(3) : "—"}</td>
          <td>{a?.totalItPowerMw && b ? ((b.totalItPowerMw / a.totalItPowerMw - 1) * 100).toFixed(2) : "—"}</td>
          <td>{a && b ? (b.adjustedPowerMw - a.adjustedPowerMw).toFixed(3) : "—"}</td>
          <td>{a && b ? thousands(b.utilityCost - a.utilityCost) : "—"}</td>
          <td>{a && b ? thousands(b.capex - a.capex) : "—"}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </section>;
}
