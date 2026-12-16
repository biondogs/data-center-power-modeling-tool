// Display formatting for the scenario workspace. The engine reports power in MW and money in
// dollars; the workbook reports money in thousands ($K), so every money helper takes dollars.

const fixed = (digits: number) =>
    new Intl.NumberFormat("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const upTo = (digits: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: digits });

const FIXED = [fixed(0), fixed(1), fixed(2), fixed(3), fixed(4)];
const QUANTITY = upTo(10);

/** Rounding noise such as -1e-17 must not print as "-0.00". */
const clean = (value: number) => (Math.abs(value) < 5e-10 ? 0 : value);

export const formatNumber = (value: number, digits = 0) => FIXED[digits].format(clean(value));

export const formatMw = (value: number, digits: 2 | 3 = 2) => `${formatNumber(value, digits)} MW`;

/** Thousands of dollars, the workbook's reporting unit. */
export const formatK = (dollars: number) => `$${formatNumber(dollars / 1000, 1)}K`;

/** $K below one million dollars, $M from there up. */
export const formatMoney = (dollars: number) =>
    Math.abs(dollars) >= 1e6 ? `$${formatNumber(dollars / 1e6, 2)}M` : formatK(dollars);

export const formatRate = (perKwh: number) => `$${formatNumber(perKwh, 4)}/kWh`;

export const formatPercent = (fraction: number) =>
    Number.isFinite(fraction) ? `${formatNumber(fraction * 100)}%` : "no limit set";

/** Server counts allow fractions (4.5 servers is half a block more than 4). */
export const formatQuantity = (value: number) => QUANTITY.format(clean(value));

export const formatQuarterRange = (start: string, end: string) => (start === end ? start : `${start} to ${end}`);

export const plural = (count: number, one: string, many = `${one}s`) =>
    `${QUANTITY.format(count)} ${count === 1 ? one : many}`;

/** A change with its direction spelled out, so sign is never carried by colour alone. */
export function formatDelta(value: number, format: (magnitude: number) => string): string {
    const rounded = clean(value);
    if (rounded === 0) return "no change";
    return `${rounded > 0 ? "+" : "-"}${format(Math.abs(rounded))}`;
}

const CAPACITY_UNITS: Record<string, { label: string; digits: number }> = {
    GPU: { label: "GPUs", digits: 0 },
    core: { label: "CPU cores", digits: 0 },
    PB: { label: "Storage (PB)", digits: 2 },
};

export const capacityLabel = (unit: string) => CAPACITY_UNITS[unit]?.label ?? unit;
export const formatCapacity = (unit: string, value: number) => formatNumber(value, CAPACITY_UNITS[unit]?.digits ?? 1);
