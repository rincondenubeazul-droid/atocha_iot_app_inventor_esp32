import { z } from "zod";
import { pageTitleSchema, positionSchema } from "./page";
import { uuidSchema } from "./workspace";

/*
 * Databases (Phase 3). The database enforces the same rules (triggers and the
 * whitelist in query_database_rows); these schemas validate at the app boundary.
 */

export const PROPERTY_TYPES = [
  "title",
  "text",
  "number",
  "select",
  "date",
  "checkbox",
  "relation",
] as const;
export type PropertyType = (typeof PROPERTY_TYPES)[number];

/** Types a user can add (every database has exactly one title property). */
export const CREATABLE_PROPERTY_TYPES = [
  "text",
  "number",
  "select",
  "date",
  "checkbox",
  "relation",
] as const;
export type CreatablePropertyType = (typeof CREATABLE_PROPERTY_TYPES)[number];

/** Types a property can be converted to with change_property_type. */
export const CONVERTIBLE_PROPERTY_TYPES = ["text", "number", "select", "date", "checkbox"] as const;

export const VIEW_TYPES = ["table", "board", "calendar"] as const;
export type ViewType = (typeof VIEW_TYPES)[number];

export const SELECT_COLORS = [
  "default",
  "gray",
  "brown",
  "orange",
  "yellow",
  "green",
  "blue",
  "purple",
  "pink",
  "red",
] as const;
export type SelectColor = (typeof SELECT_COLORS)[number];

export const NUMBER_FORMATS = ["number", "percent", "eur", "usd"] as const;
export type NumberFormat = (typeof NUMBER_FORMATS)[number];

export const PROPERTY_NAME_MAX = 200;
export const VIEW_NAME_MAX = 200;
export const SELECT_OPTION_NAME_MAX = 100;
export const SELECT_OPTIONS_MAX = 100;
export const TEXT_VALUE_MAX = 20000;
export const FILTER_CONDITIONS_MAX = 20;
export const SORTS_MAX = 5;
export const RELATION_TARGETS_MAX = 100;
/** Rows per request (the RPC accepts up to 1000). */
export const ROWS_PAGE_SIZE = 100;
/** Rows loaded at once by the board and the calendar. */
export const ROWS_BOARD_LIMIT = 1000;

export const propertyNameSchema = z
  .string()
  .trim()
  .min(1, { error: "validation.required" })
  .max(PROPERTY_NAME_MAX, { error: "validation.tooLong" });

export const viewNameSchema = z
  .string()
  .trim()
  .min(1, { error: "validation.required" })
  .max(VIEW_NAME_MAX, { error: "validation.tooLong" });

export const selectOptionSchema = z.strictObject({
  id: z.string().min(1).max(64),
  name: z.string().trim().min(1).max(SELECT_OPTION_NAME_MAX),
  color: z.enum(SELECT_COLORS),
});
export type SelectOption = z.infer<typeof selectOptionSchema>;

export const selectConfigSchema = z.strictObject({
  options: z
    .array(selectOptionSchema)
    .max(SELECT_OPTIONS_MAX)
    .refine((options) => new Set(options.map((o) => o.id)).size === options.length, {
      error: "validation.duplicate",
    }),
});
export const numberConfigSchema = z.strictObject({ format: z.enum(NUMBER_FORMATS).optional() });
export const dateConfigSchema = z.strictObject({ include_time: z.boolean().optional() });
export const relationConfigSchema = z.strictObject({ target_database_id: uuidSchema });
const emptyConfigSchema = z.strictObject({});

/** Config schema for a property type. */
export function propertyConfigSchema(type: PropertyType) {
  switch (type) {
    case "select":
      return selectConfigSchema;
    case "number":
      return numberConfigSchema;
    case "date":
      return dateConfigSchema;
    case "relation":
      return relationConfigSchema;
    default:
      return emptyConfigSchema;
  }
}

const isoDate = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})?)?$/;

function isRealDate(value: string): boolean {
  if (!isoDate.test(value)) return false;
  const [y, m, d] = value.slice(0, 10).split("-").map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

export const isoDateSchema = z.string().refine(isRealDate, { error: "validation.date" });

export const dateValueSchema = z
  .strictObject({ start: isoDateSchema, end: isoDateSchema.nullable() })
  .refine((v) => v.end === null || v.end.slice(0, 10) >= v.start.slice(0, 10), {
    error: "validation.dateRange",
  });
export type DateValue = z.infer<typeof dateValueSchema>;

/** Value schema for a stored property (title and relation are not stored in `properties`). */
export function propertyValueSchema(
  type: PropertyType,
  config: { options?: { id: string }[] } = {},
) {
  switch (type) {
    case "text":
      return z.string().max(TEXT_VALUE_MAX);
    case "number":
      return z.number().finite();
    case "select": {
      const ids = new Set((config.options ?? []).map((o) => o.id));
      return z.string().refine((id) => ids.has(id), { error: "validation.option" });
    }
    case "date":
      return dateValueSchema;
    case "checkbox":
      return z.boolean();
    default:
      return z.never();
  }
}

/** Operators allowed per property type (same whitelist as the database). */
export const FILTER_OPERATORS = {
  title: [
    "contains",
    "not_contains",
    "eq",
    "neq",
    "starts_with",
    "ends_with",
    "is_empty",
    "is_not_empty",
  ],
  text: [
    "contains",
    "not_contains",
    "eq",
    "neq",
    "starts_with",
    "ends_with",
    "is_empty",
    "is_not_empty",
  ],
  number: ["eq", "neq", "lt", "lte", "gt", "gte", "is_empty", "is_not_empty"],
  select: ["eq", "neq", "is_empty", "is_not_empty"],
  date: ["eq", "before", "after", "on_or_before", "on_or_after", "is_empty", "is_not_empty"],
  checkbox: ["eq"],
  relation: ["contains", "is_empty", "is_not_empty"],
} as const satisfies Record<PropertyType, readonly string[]>;

export const ALL_FILTER_OPERATORS = [
  ...new Set(Object.values(FILTER_OPERATORS).flat()),
] as unknown as readonly [FilterOperator, ...FilterOperator[]];
export type FilterOperator = (typeof FILTER_OPERATORS)[PropertyType][number];

/** Operators that take no value. */
export const VALUELESS_OPERATORS: readonly FilterOperator[] = ["is_empty", "is_not_empty"];

export const filterConditionSchema = z.strictObject({
  property: uuidSchema,
  op: z.enum(ALL_FILTER_OPERATORS),
  value: z
    .union([z.string().max(TEXT_VALUE_MAX), z.number().finite(), z.boolean(), z.null()])
    .optional(),
});
export type FilterCondition = z.infer<typeof filterConditionSchema>;

export const viewFilterSchema = z.strictObject({
  op: z.enum(["and", "or"]),
  conditions: z.array(filterConditionSchema).max(FILTER_CONDITIONS_MAX),
});
export type ViewFilter = z.infer<typeof viewFilterSchema>;

export const viewSortSchema = z.strictObject({
  property: uuidSchema,
  direction: z.enum(["asc", "desc"]),
});
export type ViewSort = z.infer<typeof viewSortSchema>;

export const viewConfigSchema = z.strictObject({
  filter: viewFilterSchema.nullable().optional(),
  sorts: z.array(viewSortSchema).max(SORTS_MAX).optional(),
  group_by: uuidSchema.nullable().optional(),
  date_property: uuidSchema.nullable().optional(),
  hidden_properties: z.array(uuidSchema).max(200).optional(),
  widths: z.record(uuidSchema, z.number().int().min(60).max(800)).optional(),
});
export type ViewConfig = z.infer<typeof viewConfigSchema>;

/* ----------------------------- action inputs ----------------------------- */

export const createDatabaseSchema = z.object({
  workspaceId: uuidSchema,
  location: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("root"), section: z.enum(["workspace", "private"]) }),
    z.object({ kind: z.literal("child"), parentId: uuidSchema }),
  ]),
  title: pageTitleSchema.optional(),
  inline: z.boolean().default(false),
});

export const createPropertySchema = z
  .object({
    databaseId: uuidSchema,
    name: propertyNameSchema,
    type: z.enum(CREATABLE_PROPERTY_TYPES),
    config: z.record(z.string(), z.unknown()).default({}),
  })
  .superRefine((input, ctx) => {
    if (!propertyConfigSchema(input.type).safeParse(input.config).success)
      ctx.addIssue({ code: "custom", path: ["config"], message: "validation.config" });
  });

export const updatePropertySchema = z.object({
  propertyId: uuidSchema,
  name: propertyNameSchema.optional(),
  config: z.record(z.string(), z.unknown()).optional(),
});

export const changePropertyTypeSchema = z.object({
  propertyId: uuidSchema,
  type: z.enum(CONVERTIBLE_PROPERTY_TYPES),
});

export const movePropertySchema = z.object({
  propertyId: uuidSchema,
  beforeId: uuidSchema.nullable(),
  afterId: uuidSchema.nullable(),
});

export const propertyIdSchema = z.object({ propertyId: uuidSchema });

export const createViewSchema = z.object({
  databaseId: uuidSchema,
  name: viewNameSchema,
  type: z.enum(VIEW_TYPES),
  config: viewConfigSchema.default({}),
});

export const updateViewSchema = z.object({
  viewId: uuidSchema,
  name: viewNameSchema.optional(),
  type: z.enum(VIEW_TYPES).optional(),
  config: viewConfigSchema.optional(),
});

export const viewIdSchema = z.object({ viewId: uuidSchema });

export const createRowSchema = z.object({
  databaseId: uuidSchema,
  title: pageTitleSchema.optional(),
  /** Initial values, e.g. the board column or the calendar day the row was created in. */
  properties: z.record(uuidSchema, z.unknown()).default({}),
  /** Insert at the start instead of the end. */
  atStart: z.boolean().default(false),
});

export const setRowPropertySchema = z.object({
  rowId: uuidSchema,
  propertyId: uuidSchema,
  value: z.unknown(),
});

export const setRowRelationsSchema = z.object({
  rowId: uuidSchema,
  propertyId: uuidSchema,
  targetIds: z.array(uuidSchema).max(RELATION_TARGETS_MAX),
});

export const moveRowSchema = z.object({
  rowId: uuidSchema,
  beforeId: uuidSchema.nullable(),
  afterId: uuidSchema.nullable(),
  /** Optional value change in the same move (board column, calendar day). */
  change: z.object({ propertyId: uuidSchema, value: z.unknown() }).optional(),
});

export const rowPositionSchema = positionSchema;
