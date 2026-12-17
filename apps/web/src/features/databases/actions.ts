"use server";

import type { Json, TablesInsert } from "@repo/db";

/** A non-null JSON value (jsonb columns declared `not null`). */
type JsonObject = NonNullable<Json>;

/** Inserts without `workspace_id`: a trigger copies it from the database page. */
type ChildInsert<T extends "database_properties" | "database_views"> = Omit<
  TablesInsert<T>,
  "workspace_id"
>;
import {
  changePropertyTypeSchema,
  createDatabaseSchema,
  createPropertySchema,
  createRowSchema,
  createViewSchema,
  moveRowSchema,
  movePropertySchema,
  type PropertyType,
  propertyConfigSchema,
  propertyIdSchema,
  propertyValueSchema,
  setRowPropertySchema,
  setRowRelationsSchema,
  toBusinessErrorKey,
  updatePropertySchema,
  updateViewSchema,
  viewIdSchema,
} from "@repo/shared";
import { generateKeyBetween } from "fractional-indexing";
import { refresh } from "next/cache";
import { getTranslations } from "next-intl/server";
import type { z } from "zod";
import { routing } from "@/i18n/routing";
import type { ActionMessageKey, ActionResult } from "@/lib/action-state";
import { getSessionUser } from "@/lib/auth";
import { rateLimit } from "@/lib/ratelimit";
import { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;
type DbError = { code?: string | null; message?: string | null };

const dbError = (error: DbError | null): ActionMessageKey =>
  `errors.${toBusinessErrorKey(error ?? {})}`;
const fail = <T = undefined>(error: ActionMessageKey): ActionResult<T> => ({ ok: false, error });
const ok = { ok: true, data: undefined } as const;

async function authorize(): Promise<
  { ok: true; userId: string; supabase: Supabase } | { ok: false; error: ActionMessageKey }
> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "errors.not_authenticated" };
  if (!(await rateLimit("mutation", `user:${user.id}`)))
    return { ok: false, error: "errors.rate_limited" };
  return { ok: true, userId: user.id, supabase: await createClient() };
}

/** Key after the last one (or before the first) in an ordered list. */
function edgeKey(first: string | null, last: string | null, atStart: boolean) {
  return atStart ? generateKeyBetween(null, first) : generateKeyBetween(last, null);
}

/** Key between two neighbours; falls back to the end when the keys collide. */
function keyBetween(before: string | null, after: string | null, last: string | null) {
  try {
    return generateKeyBetween(before, after);
  } catch {
    return generateKeyBetween(last, null);
  }
}

/* ------------------------------- databases ------------------------------- */

export async function createDatabaseAction(
  input: z.input<typeof createDatabaseSchema>,
): Promise<ActionResult<{ id: string }>> {
  const parsed = createDatabaseSchema.safeParse(input);
  if (!parsed.success) return fail("errors.validation");
  const auth = await authorize();
  if (!auth.ok) return fail(auth.error);
  const { supabase, userId } = auth;
  const { workspaceId, location, title, inline } = parsed.data;

  let query = supabase.from("pages").select("position").eq("workspace_id", workspaceId);
  if (location.kind === "child") query = query.eq("parent_id", location.parentId);
  else {
    query = query.is("parent_id", null);
    query =
      location.section === "private"
        ? query.eq("private_owner_id", userId)
        : query.is("private_owner_id", null);
  }
  const { data: last } = await query.order("position", { ascending: false }).limit(1);

  const t = await getTranslations({ locale: routing.defaultLocale, namespace: "database" });
  const { data, error } = await supabase.rpc("create_database", {
    p_workspace_id: workspaceId,
    // A root database has no parent (the generated type does not mark the argument nullable).
    p_parent_id: (location.kind === "child" ? location.parentId : null) as string,
    p_private: location.kind === "root" && location.section === "private",
    p_position: generateKeyBetween(last?.[0]?.position ?? null, null),
    p_title: title ?? "",
    p_title_property: t("defaultTitleProperty"),
    p_view_name: t("viewTypes.table"),
    p_inline: inline,
  });
  if (error || !data) return fail(dbError(error));
  refresh();
  return { ok: true, data: { id: data } };
}

/* ------------------------------- properties ------------------------------ */

export async function createPropertyAction(
  input: z.input<typeof createPropertySchema>,
): Promise<ActionResult<{ id: string }>> {
  const parsed = createPropertySchema.safeParse(input);
  if (!parsed.success) return fail("errors.validation");
  const auth = await authorize();
  if (!auth.ok) return fail(auth.error);
  const { supabase } = auth;
  const { databaseId, name, type, config } = parsed.data;

  const { data: last } = await supabase
    .from("database_properties")
    .select("position")
    .eq("database_id", databaseId)
    .order("position", { ascending: false })
    .limit(1);
  const { data, error } = await supabase
    .from("database_properties")
    .insert({
      database_id: databaseId,
      name,
      type,
      config: config as JsonObject,
      position: generateKeyBetween(last?.[0]?.position ?? null, null),
    } satisfies ChildInsert<"database_properties"> as TablesInsert<"database_properties">)
    .select("id")
    .single();
  if (error || !data) return fail(dbError(error));
  return { ok: true, data: { id: data.id } };
}

export async function updatePropertyAction(
  input: z.input<typeof updatePropertySchema>,
): Promise<ActionResult> {
  const parsed = updatePropertySchema.safeParse(input);
  if (!parsed.success) return fail("errors.validation");
  const auth = await authorize();
  if (!auth.ok) return fail(auth.error);
  const { supabase } = auth;
  const { propertyId, name, config } = parsed.data;

  const patch: { name?: string; config?: JsonObject } = {};
  if (name !== undefined) patch.name = name;
  if (config !== undefined) {
    const { data: property } = await supabase
      .from("database_properties")
      .select("type")
      .eq("id", propertyId)
      .maybeSingle();
    if (!property) return fail("errors.property_not_found");
    if (!propertyConfigSchema(property.type as PropertyType).safeParse(config).success)
      return fail("errors.invalid_property_config");
    patch.config = config as JsonObject;
  }
  if (Object.keys(patch).length === 0) return ok;

  const { data, error } = await supabase
    .from("database_properties")
    .update(patch)
    .eq("id", propertyId)
    .select("id");
  if (error) return fail(dbError(error));
  if (data.length === 0) return fail("errors.property_not_found");
  return ok;
}

export async function changePropertyTypeAction(
  input: z.input<typeof changePropertyTypeSchema>,
): Promise<ActionResult> {
  const parsed = changePropertyTypeSchema.safeParse(input);
  if (!parsed.success) return fail("errors.validation");
  const auth = await authorize();
  if (!auth.ok) return fail(auth.error);
  const { error } = await auth.supabase.rpc("change_property_type", {
    p_property_id: parsed.data.propertyId,
    p_type: parsed.data.type,
  });
  return error ? fail(dbError(error)) : ok;
}

export async function deletePropertyAction(
  input: z.input<typeof propertyIdSchema>,
): Promise<ActionResult> {
  const parsed = propertyIdSchema.safeParse(input);
  if (!parsed.success) return fail("errors.validation");
  const auth = await authorize();
  if (!auth.ok) return fail(auth.error);
  const { data, error } = await auth.supabase
    .from("database_properties")
    .delete()
    .eq("id", parsed.data.propertyId)
    .select("id");
  if (error) return fail(dbError(error));
  // RLS hides the title property from DELETE: nothing deleted means not allowed.
  if (data.length === 0) return fail("errors.forbidden");
  return ok;
}

export async function movePropertyAction(
  input: z.input<typeof movePropertySchema>,
): Promise<ActionResult> {
  const parsed = movePropertySchema.safeParse(input);
  if (!parsed.success) return fail("errors.validation");
  const auth = await authorize();
  if (!auth.ok) return fail(auth.error);
  const { supabase } = auth;
  const { propertyId, beforeId, afterId } = parsed.data;

  const { data: property } = await supabase
    .from("database_properties")
    .select("database_id")
    .eq("id", propertyId)
    .maybeSingle();
  if (!property) return fail("errors.property_not_found");
  const { data: siblings } = await supabase
    .from("database_properties")
    .select("id, position")
    .eq("database_id", property.database_id)
    .order("position");
  const list = siblings ?? [];
  const before = beforeId ? list.find((p) => p.id === beforeId) : undefined;
  const after = afterId ? list.find((p) => p.id === afterId) : undefined;
  if ((beforeId && !before) || (afterId && !after)) return fail("errors.validation");
  const position = keyBetween(
    before?.position ?? null,
    after?.position ?? null,
    list.at(-1)?.position ?? null,
  );
  const { error } = await supabase
    .from("database_properties")
    .update({ position })
    .eq("id", propertyId);
  return error ? fail(dbError(error)) : ok;
}

/* ---------------------------------- views --------------------------------- */

export async function createViewAction(
  input: z.input<typeof createViewSchema>,
): Promise<ActionResult<{ id: string }>> {
  const parsed = createViewSchema.safeParse(input);
  if (!parsed.success) return fail("errors.validation");
  const auth = await authorize();
  if (!auth.ok) return fail(auth.error);
  const { supabase } = auth;
  const { databaseId, name, type, config } = parsed.data;

  const [{ data: last }, { data: properties }] = await Promise.all([
    supabase
      .from("database_views")
      .select("position")
      .eq("database_id", databaseId)
      .order("position", { ascending: false })
      .limit(1),
    supabase
      .from("database_properties")
      .select("id, type")
      .eq("database_id", databaseId)
      .order("position"),
  ]);
  const initial = { ...config };
  if (type === "board" && !initial.group_by)
    initial.group_by = properties?.find((p) => p.type === "select")?.id ?? null;
  if (type === "calendar" && !initial.date_property)
    initial.date_property = properties?.find((p) => p.type === "date")?.id ?? null;

  const { data, error } = await supabase
    .from("database_views")
    .insert({
      database_id: databaseId,
      name,
      type,
      config: initial as JsonObject,
      position: generateKeyBetween(last?.[0]?.position ?? null, null),
    } satisfies ChildInsert<"database_views"> as TablesInsert<"database_views">)
    .select("id")
    .single();
  if (error || !data) return fail(dbError(error));
  return { ok: true, data: { id: data.id } };
}

export async function updateViewAction(
  input: z.input<typeof updateViewSchema>,
): Promise<ActionResult> {
  const parsed = updateViewSchema.safeParse(input);
  if (!parsed.success) return fail("errors.validation");
  const auth = await authorize();
  if (!auth.ok) return fail(auth.error);
  const { viewId, ...patch } = parsed.data;
  if (Object.keys(patch).length === 0) return ok;
  const { data, error } = await auth.supabase
    .from("database_views")
    .update({ ...patch, config: patch.config as JsonObject | undefined })
    .eq("id", viewId)
    .select("id");
  if (error) return fail(dbError(error));
  if (data.length === 0) return fail("errors.forbidden");
  return ok;
}

export async function deleteViewAction(input: z.input<typeof viewIdSchema>): Promise<ActionResult> {
  const parsed = viewIdSchema.safeParse(input);
  if (!parsed.success) return fail("errors.validation");
  const auth = await authorize();
  if (!auth.ok) return fail(auth.error);
  const { data, error } = await auth.supabase
    .from("database_views")
    .delete()
    .eq("id", parsed.data.viewId)
    .select("id");
  if (error) return fail(dbError(error));
  if (data.length === 0) return fail("errors.forbidden");
  return ok;
}

/* ---------------------------------- rows ---------------------------------- */

type PropertyInfo = { id: string; type: PropertyType; config: { options?: { id: string }[] } };

async function loadProperties(supabase: Supabase, databaseId: string) {
  const { data } = await supabase
    .from("database_properties")
    .select("id, type, config")
    .eq("database_id", databaseId);
  return new Map(
    (data ?? []).map((p) => [
      p.id,
      { id: p.id, type: p.type as PropertyType, config: p.config as PropertyInfo["config"] },
    ]),
  );
}

/** Validates a stored value (null clears it). Title and relation values are not stored here. */
function validValue(property: PropertyInfo | undefined, value: unknown): boolean {
  if (!property || property.type === "title" || property.type === "relation") return false;
  return (
    value === null || propertyValueSchema(property.type, property.config).safeParse(value).success
  );
}

export async function createRowAction(
  input: z.input<typeof createRowSchema>,
): Promise<ActionResult<{ id: string }>> {
  const parsed = createRowSchema.safeParse(input);
  if (!parsed.success) return fail("errors.validation");
  const auth = await authorize();
  if (!auth.ok) return fail(auth.error);
  const { supabase } = auth;
  const { databaseId, title, properties, atStart } = parsed.data;

  const { data: database } = await supabase
    .from("pages")
    .select("workspace_id, kind")
    .eq("id", databaseId)
    .maybeSingle();
  if (!database || database.kind !== "database") return fail("errors.page_not_found");

  const props = await loadProperties(supabase, databaseId);
  const values: Record<string, Json> = {};
  for (const [propertyId, value] of Object.entries(properties)) {
    if (value === null) continue;
    if (!validValue(props.get(propertyId), value)) return fail("errors.invalid_property_value");
    values[propertyId] = value as Json;
  }

  const ordered = (ascending: boolean) =>
    supabase
      .from("pages")
      .select("position")
      .eq("parent_id", databaseId)
      .order("position", { ascending })
      .limit(1);
  const [{ data: first }, { data: last }] = await Promise.all([ordered(true), ordered(false)]);

  const { data, error } = await supabase
    .from("pages")
    .insert({
      workspace_id: database.workspace_id,
      parent_id: databaseId,
      title: title ?? "",
      properties: values,
      position: edgeKey(first?.[0]?.position ?? null, last?.[0]?.position ?? null, atStart),
    })
    .select("id")
    .single();
  if (error || !data) return fail(dbError(error));
  return { ok: true, data: { id: data.id } };
}

async function setValue(
  supabase: Supabase,
  rowId: string,
  propertyId: string,
  value: unknown,
): Promise<ActionResult> {
  const { data: row } = await supabase
    .from("pages")
    .select("database_id")
    .eq("id", rowId)
    .maybeSingle();
  if (!row?.database_id) return fail("errors.page_not_found");
  const props = await loadProperties(supabase, row.database_id);
  if (!validValue(props.get(propertyId), value)) return fail("errors.invalid_property_value");
  const { error } = await supabase.rpc("set_row_property", {
    p_row_id: rowId,
    p_property_id: propertyId,
    p_value: value as Json,
  });
  return error ? fail(dbError(error)) : ok;
}

export async function setRowPropertyAction(
  input: z.input<typeof setRowPropertySchema>,
): Promise<ActionResult> {
  const parsed = setRowPropertySchema.safeParse(input);
  if (!parsed.success) return fail("errors.validation");
  const auth = await authorize();
  if (!auth.ok) return fail(auth.error);
  const { rowId, propertyId, value } = parsed.data;
  return setValue(auth.supabase, rowId, propertyId, value ?? null);
}

export async function setRowRelationsAction(
  input: z.input<typeof setRowRelationsSchema>,
): Promise<ActionResult> {
  const parsed = setRowRelationsSchema.safeParse(input);
  if (!parsed.success) return fail("errors.validation");
  const auth = await authorize();
  if (!auth.ok) return fail(auth.error);
  const { error } = await auth.supabase.rpc("set_row_relations", {
    p_row_id: parsed.data.rowId,
    p_property_id: parsed.data.propertyId,
    p_target_ids: parsed.data.targetIds,
  });
  return error ? fail(dbError(error)) : ok;
}

/** Reorders a row (board card, table row) and optionally changes one value in the same move. */
export async function moveRowAction(input: z.input<typeof moveRowSchema>): Promise<ActionResult> {
  const parsed = moveRowSchema.safeParse(input);
  if (!parsed.success) return fail("errors.validation");
  const auth = await authorize();
  if (!auth.ok) return fail(auth.error);
  const { supabase } = auth;
  const { rowId, beforeId, afterId, change } = parsed.data;

  if (change) {
    const result = await setValue(supabase, rowId, change.propertyId, change.value ?? null);
    if (!result.ok) return result;
  }
  if (beforeId === null && afterId === null) return ok;

  const { data: row } = await supabase
    .from("pages")
    .select("database_id")
    .eq("id", rowId)
    .maybeSingle();
  if (!row?.database_id) return fail("errors.page_not_found");
  const ids = [beforeId, afterId].filter((id): id is string => id !== null);
  const [{ data: neighbours }, { data: last }] = await Promise.all([
    supabase.from("pages").select("id, position, database_id").in("id", ids),
    supabase
      .from("pages")
      .select("position")
      .eq("parent_id", row.database_id)
      .order("position", { ascending: false })
      .limit(1),
  ]);
  const byId = new Map((neighbours ?? []).map((n) => [n.id, n]));
  const before = beforeId ? byId.get(beforeId) : undefined;
  const after = afterId ? byId.get(afterId) : undefined;
  if (
    (beforeId && before?.database_id !== row.database_id) ||
    (afterId && after?.database_id !== row.database_id)
  )
    return fail("errors.validation");
  const position = keyBetween(
    before?.position ?? null,
    after?.position ?? null,
    last?.[0]?.position ?? null,
  );
  const { error } = await supabase.from("pages").update({ position }).eq("id", rowId);
  return error ? fail(dbError(error)) : ok;
}
