import "server-only";
import { cache } from "react";
import type { PageAccess } from "@/features/sharing/access";
import { createClient } from "@/lib/supabase/server";

/** The current user's access to a page (null: none). The database enforces it anyway. */
export const getMyPageAccess = cache(async (pageId: string): Promise<PageAccess | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_page_access", { p_page_id: pageId });
  if (error) throw new Error(`getMyPageAccess: ${error.code}`);
  return data ?? null;
});

export type SharedPage = {
  id: string;
  title: string;
  icon: string | null;
  kind: "page" | "database";
  access: PageAccess;
  workspaceName: string;
};

/** Pages shared with the user outside their own workspaces, newest first. */
export const getSharedWithMe = cache(async (): Promise<SharedPage[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_shared_with_me");
  if (error) throw new Error(`getSharedWithMe: ${error.code}`);
  return data.map((row) => ({
    id: row.id,
    title: row.title,
    icon: row.icon,
    kind: row.kind,
    access: row.access,
    workspaceName: row.workspace_name,
  }));
});
