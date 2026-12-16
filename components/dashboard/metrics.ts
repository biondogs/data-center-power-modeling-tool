import type { Series } from "./series";

type Points = Series["points"];

export function fiscalUtility(points: Points, year: number) {
  const period = points.filter(p => p.quarter >= `${year - 1}Q3` && p.quarter <= `${year}Q2`);
  return period.length === 4 ? period.reduce((sum, p) => sum + p.utilityCost, 0) : null;
}

export function alignSeries(scenarios: Series[]) {
  const quarters = new Set<string>();
  const series = scenarios.map(s => new Map(s.points.map(point => {
    quarters.add(point.quarter);
    return [point.quarter, point];
  })));
  return [...quarters].sort().map(quarter => ({
    quarter,
    points: series.map(values => values.get(quarter)),
  }));
}

export const thousands = (dollars: number) =>
  (dollars / 1000).toLocaleString("en-US", { maximumFractionDigits: 2 });
