import { z } from "zod";

// Input schemas for every server action. Actions parse with these before
// touching Prisma; failures become `fieldErrors` keyed by dotted input path.

export const QUARTER_PATTERN = /^\d{4}Q[1-4]$/;

export const QuarterSchema = z
  .string()
  .trim()
  .regex(QUARTER_PATTERN, "Quarter must be in YYYYQN format (e.g. 2025Q3)");

/** Nullable quarter where an empty form value means "cleared". */
const NullableQuarter = z.preprocess(
  (value) => (value === "" ? null : value),
  QuarterSchema.nullable(),
);

export const IdSchema = z.string().trim().min(1, "Id is required");
const Id = IdSchema;
const Name = z.string().trim().min(1, "Name is required").max(255, "Name must be 255 characters or less");
const NonNegative = z.number().nonnegative("Must be 0 or greater");
const Count = z.number().int("Must be a whole number").nonnegative("Must be 0 or greater");
const Fraction = z.number().min(0, "Must be between 0 and 1").max(1, "Must be between 0 and 1");

/** Optional free text: blank strings are stored as null, undefined leaves the field alone. */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Must be ${max} characters or less`)
    .nullish()
    .transform((value) => (value === undefined ? undefined : value || null));

function orderedQuarters<T extends Record<string, unknown>>(startKey: keyof T & string, endKey: keyof T & string) {
  return (value: T, ctx: z.RefinementCtx) => {
    const start = value[startKey];
    const end = value[endKey];
    if (typeof start === "string" && typeof end === "string" && start > end) {
      ctx.addIssue({ code: "custom", path: [endKey], message: `${endKey} must not be before ${startKey}` });
    }
  };
}

export const ScenarioCreateSchema = z
  .object({
    name: Name,
    description: optionalText(2000),
    horizonStart: QuarterSchema.optional(),
    horizonEnd: QuarterSchema.optional(),
    cloneFromId: Id.optional(),
  })
  .superRefine(orderedQuarters("horizonStart", "horizonEnd"));

export const ScenarioUpdateSchema = z
  .object({
    name: Name.optional(),
    description: optionalText(2000),
    horizonStart: QuarterSchema.optional(),
    horizonEnd: QuarterSchema.optional(),
  })
  .superRefine(orderedQuarters("horizonStart", "horizonEnd"));

export const IdListSchema = z.array(Id);

export const AssumptionsSchema = z
  .object({
    /** Additional utility cost increment (0.20 = +20%), not a PUE multiplier. */
    coolingOverhead: Fraction,
    inflationRate: Fraction,
    purchaseLeadQuarters: Count.max(8, "Must be 8 quarters or fewer"),
  })
  .partial()
  .refine((value) => Object.values(value).some((v) => v !== undefined), "At least one assumption is required");

export const ASSUMPTION_KEYS = {
  coolingOverhead: "cooling_overhead",
  inflationRate: "inflation_rate",
  purchaseLeadQuarters: "purchase_lead_quarters",
} as const;

export const RateEventSchema = z.object({
  quarter: QuarterSchema,
  kind: z.enum(["set", "multiply"]),
  value: NonNegative,
});

const SiteFields = z.object({
  name: Name,
  totalItCapacityMw: NonNegative,
  electricalCapacityMw: NonNegative,
  liquidCoolingCapacityKw: NonNegative,
  airCoolingCapacityKw: NonNegative,
  totalRackSpaceU: Count,
  usedRackSpaceU: Count,
  electricityRatePerKwh: NonNegative,
  inflationRate: Fraction,
  baselineItPowerMw: NonNegative,
  baselineMechanicalMw: NonNegative,
  baselineLiquidCoolingKw: NonNegative,
  baselineAirCoolingKw: NonNegative,
  baselineElectricalKw: NonNegative,
});

/**
 * Omitted numbers default to 0 (rate 0.10). The quarterly profile is seeded
 * from capacity/baseline values; rates from the initial rate plus optional events.
 */
export const SiteCreateSchema = SiteFields.partial().extend({
  name: Name,
  rateEvents: z.array(RateEventSchema).optional(),
});

export const SiteUpdateSchema = SiteFields.partial();

export const SiteProfileRowSchema = z.object({
  quarter: QuarterSchema,
  totalItCapacityMw: NonNegative.optional(),
  legacyItLoadMw: NonNegative.optional(),
  mechanicalLoadMw: NonNegative.nullable().optional(),
  adjustedMwOverride: z.number().nullable().optional(),
});

export const SiteProfileUpdateSchema = z
  .array(SiteProfileRowSchema)
  .min(1, "At least one quarter is required")
  .superRefine((rows, ctx) => {
    const seen = new Set<string>();
    rows.forEach((row, i) => {
      if (seen.has(row.quarter)) ctx.addIssue({ code: "custom", path: [i, "quarter"], message: "Duplicate quarter" });
      seen.add(row.quarter);
    });
  });

export const SiteRatesSchema = z.object({
  initialRate: NonNegative,
  /** Omit for automatic Q3 escalation at the scenario inflation rate. */
  events: z.array(RateEventSchema).optional(),
});

const LineItemFields = z.object({
  catalogItemId: Id,
  quantity: z.number().positive("Quantity must be greater than 0"),
  startQuarter: NullableQuarter,
  endQuarter: NullableQuarter,
  projectTag: optionalText(100),
  /** Explicit active quarters; a nonempty set supersedes start/end. */
  activeQuarters: z.array(QuarterSchema),
  powerMwOverride: NonNegative.nullable(),
  typeOverride: optionalText(50),
  capacityOverride: NonNegative.nullable(),
  capexWeight: Count,
  capacityWeight: Count,
  utilityExempt: z.boolean(),
  sourceRow: z.number().int().positive().nullable(),
});

const LineItemCreateFields = LineItemFields.partial().extend({
  catalogItemId: Id,
  quantity: LineItemFields.shape.quantity,
});

export const LineItemCreateSchema = LineItemCreateFields.superRefine(orderedQuarters("startQuarter", "endQuarter"));
export const LineItemUpdateSchema = LineItemFields.partial().superRefine(orderedQuarters("startQuarter", "endQuarter"));

export const ActualsSchema = z
  .object({
    actualStartQuarter: NullableQuarter.optional(),
    actualEndQuarter: NullableQuarter.optional(),
    actualQuantity: Count.nullable().optional(),
    varianceNotes: optionalText(2000),
  })
  .superRefine(orderedQuarters("actualStartQuarter", "actualEndQuarter"));

const CatalogFields = z.object({
  name: Name,
  category: z.string().trim().min(1, "Category is required").max(50, "Category must be 50 characters or less"),
  model: optionalText(100),
  vendor: optionalText(100),
  powerKw: NonNegative.max(1000, "Power must be 1000 kW or less"),
  cost: NonNegative,
  serversPerBlock: z.number().int("Must be a whole number").positive("Must be at least 1"),
  capacityType: optionalText(50),
  capacityVal: NonNegative.nullable(),
  liquidCoolingCapacityKw: NonNegative.nullable(),
  airCoolingCapacityKw: NonNegative.nullable(),
  rackSpaceU: Count.nullable(),
  electricalCapacityKw: NonNegative.nullable(),
});

export const CatalogCreateSchema = CatalogFields.partial().extend({
  name: CatalogFields.shape.name,
  category: CatalogFields.shape.category,
  powerKw: CatalogFields.shape.powerKw,
  cost: CatalogFields.shape.cost,
});

export const CatalogUpdateSchema = CatalogFields.partial();

const Activities = z.array(z.object({ quarter: QuarterSchema }));

/** Mirrors lib/engine/whatif.ts WhatIfChange; unknown keys (ids, timestamps, catalog rows) are dropped. */
export const WhatIfChangeSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("addLineItem"),
    lineItem: LineItemCreateFields.extend({ siteId: Id, activities: Activities.optional() })
      .superRefine(orderedQuarters("startQuarter", "endQuarter")),
  }),
  z.object({
    type: z.literal("modifyLineItem"),
    lineItemId: Id,
    changes: LineItemFields.partial().extend({ activities: Activities.optional() })
      .superRefine(orderedQuarters("startQuarter", "endQuarter")),
  }),
  z.object({ type: z.literal("removeLineItem"), lineItemId: Id }),
  z.object({
    type: z.literal("modifyAssumption"),
    key: z.enum([ASSUMPTION_KEYS.coolingOverhead, ASSUMPTION_KEYS.inflationRate, ASSUMPTION_KEYS.purchaseLeadQuarters]),
    value: z.number(),
  }).superRefine((change, ctx) => {
    const field = (Object.keys(ASSUMPTION_KEYS) as (keyof typeof ASSUMPTION_KEYS)[])
      .find((name) => ASSUMPTION_KEYS[name] === change.key);
    const checked = field && AssumptionsSchema.safeParse({ [field]: change.value });
    if (checked && !checked.success) {
      ctx.addIssue({ code: "custom", path: ["value"], message: checked.error.issues[0].message });
    }
  }),
  z.object({ type: z.literal("modifySite"), siteId: Id, changes: SiteUpdateSchema }),
]);

export const WhatIfChangesSchema = z.array(WhatIfChangeSchema).min(1, "At least one change is required");

export type ScenarioCreateInput = z.input<typeof ScenarioCreateSchema>;
export type ScenarioUpdateInput = z.input<typeof ScenarioUpdateSchema>;
export type AssumptionsInput = z.input<typeof AssumptionsSchema>;
export type SiteCreateInput = z.input<typeof SiteCreateSchema>;
export type SiteUpdateInput = z.input<typeof SiteUpdateSchema>;
export type SiteProfileRowInput = z.input<typeof SiteProfileRowSchema>;
export type SiteRatesInput = z.input<typeof SiteRatesSchema>;
export type LineItemCreateInput = z.input<typeof LineItemCreateSchema>;
export type LineItemUpdateInput = z.input<typeof LineItemUpdateSchema>;
export type ActualsInput = z.input<typeof ActualsSchema>;
export type CatalogCreateInput = z.input<typeof CatalogCreateSchema>;
export type CatalogUpdateInput = z.input<typeof CatalogUpdateSchema>;
export type WhatIfChangeInput = z.input<typeof WhatIfChangeSchema>;
