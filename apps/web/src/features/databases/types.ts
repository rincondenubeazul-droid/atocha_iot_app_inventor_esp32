import type {
  DateValue,
  NumberFormat,
  PropertyType,
  SelectOption,
  ViewConfig,
  ViewType,
} from "@repo/shared";

export type DatabaseProperty = {
  id: string;
  name: string;
  type: PropertyType;
  config: {
    options?: SelectOption[];
    format?: NumberFormat;
    include_time?: boolean;
    target_database_id?: string;
  };
  position: string;
};

export type DatabaseView = {
  id: string;
  name: string;
  type: ViewType;
  config: ViewConfig;
  position: string;
};

export type DatabaseSchema = {
  id: string;
  title: string;
  icon: string | null;
  properties: DatabaseProperty[];
  views: DatabaseView[];
};

export type RelationTarget = { id: string; title: string; icon: string | null };

export type DatabaseRow = {
  id: string;
  title: string;
  icon: string | null;
  properties: Record<string, unknown>;
  position: string;
  createdAt: string;
  updatedAt: string;
  relations: Record<string, RelationTarget[]>;
};

export type RowsPage = { rows: DatabaseRow[]; total: number; nextOffset: number | null };

export type RowQuery = {
  databaseId: string;
  filter: ViewConfig["filter"];
  sorts: ViewConfig["sorts"];
  search: string;
  /** Calendar range (inclusive). */
  range?: { propertyId: string; from: string; to: string };
  limit: number;
};

export function asDateValue(value: unknown): DateValue | null {
  if (!value || typeof value !== "object") return null;
  const v = value as { start?: unknown; end?: unknown };
  return typeof v.start === "string"
    ? { start: v.start, end: typeof v.end === "string" ? v.end : null }
    : null;
}

export function titleProperty(schema: Pick<DatabaseSchema, "properties">) {
  return schema.properties.find((p) => p.type === "title");
}

export const databaseKeys = {
  schema: (databaseId: string) => ["database", databaseId, "schema"] as const,
  rows: (databaseId: string) => ["database", databaseId, "rows"] as const,
  rowQuery: (query: RowQuery) => ["database", query.databaseId, "rows", query] as const,
  /** Under `rows` so invalidations of the database also refresh an open row page. */
  row: (databaseId: string, rowId: string) =>
    ["database", databaseId, "rows", "row", rowId] as const,
};
