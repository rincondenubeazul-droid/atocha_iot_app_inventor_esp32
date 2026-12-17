import "server-only";
import { parseStoredBlocks, type StoredBlock } from "@repo/editor-schema";
import { uuidSchema } from "@repo/shared";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export type PageContent = {
  /** Null when the stored document does not match the schema (opened without editing). */
  blocks: StoredBlock[] | null;
  version: number;
};

export const getPageContent = cache(async (pageId: string): Promise<PageContent | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("page_contents")
    .select("blocks, version")
    .eq("page_id", pageId)
    .maybeSingle();
  if (error) throw new Error(`getPageContent: ${error.code}`);
  if (!data) return null;
  return { blocks: parseStoredBlocks(data.blocks), version: data.version };
});

export type SubpageInfo = {
  id: string;
  title: string;
  icon: string | null;
  kind: "page" | "database";
  archived: boolean;
};

/** Ids referenced by "subpage" blocks anywhere in a document. */
function referencedPageIds(blocks: StoredBlock[]): string[] {
  const ids = new Set<string>();
  const visit = (list: StoredBlock[]) => {
    for (const block of list) {
      const pageId = block.props.pageId;
      if (block.type === "subpage" && typeof pageId === "string" && pageId) ids.add(pageId);
      visit(block.children);
    }
  };
  visit(blocks);
  return [...ids].filter((id) => uuidSchema.safeParse(id).success);
}

/**
 * Pages the "subpage" blocks of a page can link to: its children and any other
 * page a block references. Pages the user cannot see are simply missing.
 */
export async function getSubpages(pageId: string, blocks: StoredBlock[]): Promise<SubpageInfo[]> {
  const supabase = await createClient();
  const referenced = referencedPageIds(blocks).slice(0, 500);
  let query = supabase.from("pages").select("id, title, icon, kind, archived_at");
  query =
    referenced.length > 0
      ? query.or(`parent_id.eq.${pageId},id.in.(${referenced.join(",")})`)
      : query.eq("parent_id", pageId);
  const { data, error } = await query.limit(1000);
  if (error) throw new Error(`getSubpages: ${error.code}`);
  return data.map((p) => ({
    id: p.id,
    title: p.title,
    icon: p.icon,
    kind: p.kind,
    archived: p.archived_at !== null,
  }));
}
