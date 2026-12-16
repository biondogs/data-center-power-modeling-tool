"use client";
import type { SiteProjection } from "@/lib/engine/aggregator";
import { formatNumber, formatCapacity, capacityLabel } from "./format";

export function ReportTable({ projections, siteName }: { projections: SiteProjection[]; siteName: string }) {
  const units = Array.from(new Set(projections.flatMap((p) => Object.keys(p.capacity))));
  return (
    <section className="min-w-0 space-y-3">
      <h2 className="text-lg font-semibold">{siteName} quarterly report</h2>
      <p>Power in MW. Available = limit minus legacy. Headroom = limit minus raw IT.</p>
      <div className="max-h-[65dvh] overflow-auto" tabIndex={0} role="region" aria-label="Quarterly values">
        <table className="w-full whitespace-nowrap text-right tabular-nums [&_th]:p-2 [&_td]:p-2 [&_tr]:border-b">
          <thead className="sticky top-0 z-10 bg-muted">
            <tr>
              <th className="sticky left-0 bg-muted">Quarter</th>
              <th>Raw IT</th>
              <th>Adjusted</th>
              <th>IT limit</th>
              <th>Legacy</th>
              <th>Available</th>
              <th>Headroom</th>
              <th>Mechanical</th>
              <th>$/kWh</th>
              <th>Utility ($K)</th>
              <th>Capex ($K)</th>
              {units.map((unit) => (
                <th key={unit}>{capacityLabel(unit)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {projections.map((p) => (
              <tr key={p.quarter}>
                <th className="sticky left-0 bg-background">{p.quarter}</th>
                {[
                  p.totalItPowerMw,
                  p.adjustedPowerMw,
                  p.totalItCapacityMw,
                  p.baselineItPowerMw,
                  p.availablePowerMw,
                  p.remainingPowerMw,
                  p.mechanicalLoadMw,
                ].map((n, i) => (
                  <td key={i}>{formatNumber(n, 3)}</td>
                ))}
                <td>{formatNumber(p.electricityRatePerKwh, 4)}</td>
                <td>{formatNumber(p.utilityCost / 1000, 2)}</td>
                <td>{formatNumber(p.capex / 1000, 2)}</td>
                {units.map((unit) => (
                  <td key={unit}>{formatCapacity(unit, p.capacity[unit] ?? 0)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
