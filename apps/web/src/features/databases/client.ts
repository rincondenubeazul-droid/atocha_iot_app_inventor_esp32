"use client";

import type { Json } from "@repo/db";
import type { PropertyType, ViewConfig, ViewType } from "@repo/shared";
import type {
  DatabaseProperty,
  DatabaseRow,
  DatabaseSchema,
  RelationTarget,
  RowQuery,
  RowsPage,
} from "@/features/databases/types";
import { getBrowserClient } from "@/lib/supabase/browser";

/*
 * Reads run in the browser with the user's session: RLS decides what is visible
 * (query_database_rows is security invoker). Writes go through Server Actions.
 */

type RawRow = {
  id: string;
  title: string;
  icon: string | null;
  properties: Record<string, unknown>;
  position: string;
  created_at: string;
  updated_at: string;
  relations: Record<string, RelationTarget[]>;
};

export class QueryError extends Error {
  constructor(public readonly code: string) {
    super(code);
  }
}

export async function fetchSchema(databaseId: string): Promise<DatabaseSchema> {
  const supabase = getBrowserClient();
  const [page, properties, views] = await Promise.all([
    supabase.from("pages").select("id, title, icon").eq("id", databaseId).maybeSingle(),
    supabase
      .from("database_properties")
      .select("id, name, type, config, position")
      .eq("database_id", databaseId)
      .order("position"),
    supabase
      .from("database_views")
      .select("id, name, type, config, position")
      .eq("database_id", databaseId)
      .order("position"),
  ]);
  if (page.error || properties.error || views.error) throw new QueryError("unexpected");
  if (!page.data) throw new QueryError("page_not_found");
  return {
    id: page.data.id,
    title: page.data.title,
    icon: page.data.icon,
    properties: properties.data.map((p) => ({
      id: p.id,
      name: p.name,
      type: p.type as PropertyType,
      config: p.config as DatabaseProperty["config"],
      position: p.position,
    })),
    views: views.data.map((v) => ({
      id: v.id,
      name: v.name,
      type: v.type as ViewType,
      config: v.config as ViewConfig,
      position: v.position,
    })),
  };
}

export function toRow(raw: RawRow): DatabaseRow {
  return {
    id: raw.id,
    title: raw.title,
    icon: raw.icon,
    properties: raw.properties ?? {},
    position: raw.position,
    createdAt: raw.created_at,
    updatedAt: raw.updated_at,
    relations: raw.relations ?? {},
  };
}

export async function fetchRows(query: RowQuery, offset: number): Promise<RowsPage> {
  const supabase = getBrowserClient();
  const { data, error } = await supabase.rpc("query_database_rows", {
    p_database_id: query.databaseId,
    p_filter: (query.filter ?? null) as Json,
    p_sorts: (query.sorts ?? null) as Json,
    p_search: query.search || undefined,
    p_date_property: query.range?.propertyId,
    p_date_from: query.range?.from,
    p_date_to: query.range?.to,
    p_offset: offset,
    p_limit: query.limit,
  });
  if (error) throw new QueryError(error.code === "P0001" ? error.message : "unexpected");
  const result = data as { rows: RawRow[]; total: number; next_offset: number | null };
  return { rows: result.rows.map(toRow), total: result.total, nextOffset: result.next_offset };
}

/** Rows of a target database whose title matches (for the relation picker). */
export async function searchRows(databaseId: string, search: string): Promise<RelationTarget[]> {
  const page = await fetchRows(
    { databaseId, filter: null, sorts: undefined, search, limit: 20 },
    0,
  );
  return page.rows.map((r) => ({ id: r.id, title: r.title, icon: r.icon }));
}

/** Databases of a workspace (for the relation target picker). */
export async function fetchDatabases(workspaceId: string): Promise<RelationTarget[]> {
  const supabase = getBrowserClient();
  const { data, error } = await supabase
    .from("pages")
    .select("id, title, icon")
    .eq("workspace_id", workspaceId)
    .eq("kind", "database")
    .is("archived_at", null)
    .order("title")
    .limit(200);
  if (error) throw new QueryError("unexpected");
  return data;
}

/** One row with its relations (the properties panel of a row page). */
export async function fetchRow(rowId: string): Promise<DatabaseRow> {
  const supabase = getBrowserClient();
  const [page, relations] = await Promise.all([
    supabase
      .from("pages")
      .select("id, title, icon, properties, position, created_at, updated_at")
      .eq("id", rowId)
      .maybeSingle(),
    supabase
      .from("page_relations")
      .select(
        "property_id, created_at, target:pages!page_relations_to_page_id_fkey(id, title, icon)",
      )
      .eq("from_page_id", rowId)
      .order("created_at"),
  ]);
  if (page.error || relations.error) throw new QueryError("unexpected");
  if (!page.data) throw new QueryError("page_not_found");
  const grouped: Record<string, RelationTarget[]> = {};
  for (const relation of relations.data) {
    // Targets the user cannot see come back as null and are skipped.
    if (!relation.target) continue;
    (grouped[relation.property_id] ??= []).push(relation.target);
  }
  return toRow({
    ...page.data,
    properties: (page.data.properties ?? {}) as Record<string, unknown>,
    relations: grouped,
  });
}
