import type { Series } from "./series";
import { fiscalUtility, thousands } from "./metrics";

export function DashboardSummary({ points, year }: { points: Series["points"]; year: number }) {
  if (!points.length) return <p>Add a site to see projections.</p>;
  const utility = fiscalUtility(points, year);
  const peak = (key: "totalItPowerMw" | "adjustedPowerMw") =>
    points.reduce((a, b) => a[key] >= b[key] ? a : b);
  const it = peak("totalItPowerMw");
  const adjusted = peak("adjustedPowerMw");
  const metrics = [
    ["Peak IT power", `${it.totalItPowerMw.toFixed(3)} MW`, it.quarter],
    ["Peak adjusted", `${adjusted.adjustedPowerMw.toFixed(3)} MW`, `Utility-bearing · ${adjusted.quarter}`],
    [`FY${year} utility`, utility === null ? "—" : `$${thousands(utility)}K`,
      utility === null ? "Full year not modeled" : `${year - 1}Q3 – ${year}Q2`],
    ["Total capex", `$${thousands(points.reduce((sum, p) => sum + p.capex, 0))}K`, "Full horizon"],
  ];
  return <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
    {metrics.map(([label, value, detail]) => <div className="panel p-3 lg:p-4" key={label}>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="my-1 text-lg font-semibold tabular-nums xl:text-2xl [overflow-wrap:anywhere]">{value}</dd>
      <dd className="text-xs text-muted-foreground">{detail}</dd>
    </div>)}
  </dl>;
}
