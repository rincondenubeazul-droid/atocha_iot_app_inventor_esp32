import "server-only";
import { cache } from "react";
import type { TreePage } from "@/features/pages/tree";
import { createClient } from "@/lib/supabase/server";

/** Upper bound for the sidebar tree (the free plan allows 300 pages). */
const SIDEBAR_LIMIT = 2000;

/** Non-archived pages (not database rows) visible to the user in a workspace. */
export const getSidebarPages = cache(async (workspaceId: string): Promise<TreePage[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("pages")
    .select("id, parent_id, title, icon, position, private_owner_id, kind")
    .eq("workspace_id", workspaceId)
    .is("archived_at", null)
    .is("database_id", null)
    .order("position", { ascending: true })
    .limit(SIDEBAR_LIMIT);
  if (error) throw new Error(`getSidebarPages: ${error.code}`);
  return data.map((p) => ({
    id: p.id,
    parentId: p.parent_id,
    title: p.title,
    icon: p.icon,
    position: p.position,
    privateOwnerId: p.private_owner_id,
    kind: p.kind,
  }));
});

export type PageDetail = {
  id: string;
  workspaceId: string;
  parentId: string | null;
  title: string;
  icon: string | null;
  coverUrl: string | null;
  kind: "page" | "database";
  /** Set when the page is a row of a database. */
  databaseId: string | null;
  privateOwnerId: string | null;
  archivedAt: string | null;
  updatedAt: string;
  ancestors: { id: string; title: string; icon: string | null }[];
};

/** A page plus its breadcrumb trail; null when it does not exist or is not visible. */
export const getPage = cache(async (pageId: string): Promise<PageDetail | null> => {
  const supabase = await createClient();
  const { data: page, error } = await supabase
    .from("pages")
    .select(
      "id, workspace_id, parent_id, title, icon, cover_url, kind, database_id, private_owner_id, archived_at, updated_at, path",
    )
    .eq("id", pageId)
    .maybeSingle();
  if (error) throw new Error(`getPage: ${error.code}`);
  if (!page) return null;

  const ancestorIds = page.path.filter((id) => id !== page.id);
  let ancestors: PageDetail["ancestors"] = [];
  if (ancestorIds.length > 0) {
    const { data } = await supabase.from("pages").select("id, title, icon").in("id", ancestorIds);
    const byId = new Map((data ?? []).map((a) => [a.id, a]));
    // Ancestors the user cannot see are simply skipped.
    ancestors = ancestorIds.flatMap((id) => {
      const a = byId.get(id);
      return a ? [{ id: a.id, title: a.title, icon: a.icon }] : [];
    });
  }

  return {
    id: page.id,
    workspaceId: page.workspace_id,
    parentId: page.parent_id,
    title: page.title,
    icon: page.icon,
    coverUrl: page.cover_url,
    kind: page.kind,
    databaseId: page.database_id,
    privateOwnerId: page.private_owner_id,
    archivedAt: page.archived_at,
    updatedAt: page.updated_at,
    ancestors,
  };
});

export type RecentPage = { id: string; title: string; icon: string | null; updatedAt: string };

export async function getRecentPages(workspaceId: string, limit = 8): Promise<RecentPage[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("pages")
    .select("id, title, icon, updated_at")
    .eq("workspace_id", workspaceId)
    .is("archived_at", null)
    .is("database_id", null)
    .order("updated_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`getRecentPages: ${error.code}`);
  return data.map((p) => ({ id: p.id, title: p.title, icon: p.icon, updatedAt: p.updated_at }));
}

export type TrashEntry = {
  id: string;
  title: string;
  icon: string | null;
  archivedAt: string;
  isPrivate: boolean;
};

export async function getTrash(workspaceId: string): Promise<TrashEntry[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_trash", { p_workspace_id: workspaceId });
  if (error) throw new Error(`getTrash: ${error.code}`);
  return data.map((p) => ({
    id: p.id,
    title: p.title,
    icon: p.icon,
    archivedAt: p.archived_at,
    isPrivate: p.private_owner_id !== null,
  }));
}
