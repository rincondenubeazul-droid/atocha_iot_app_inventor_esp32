import "server-only";
import { parseStoredBlocks, type StoredBlock } from "@repo/editor-schema";
import { uuidSchema } from "@repo/shared";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export { shareTokenSchema } from "@/features/public-page/schemas";

const pageRefSchema = z.object({ id: uuidSchema, title: z.string(), icon: z.string().nullable() });

const publishedPageSchema = z.object({
  id: uuidSchema,
  title: z.string(),
  icon: z.string().nullable(),
  cover_url: z.string().nullable(),
  kind: z.enum(["page", "database"]),
  blocks: z.unknown(),
  updated_at: z.string(),
  root_id: uuidSchema,
  ancestors: z.array(pageRefSchema),
  children: z.array(pageRefSchema.extend({ kind: z.enum(["page", "database"]) })),
});

export type PublishedPage = {
  id: string;
  rootId: string;
  title: string;
  icon: string | null;
  cover: string | null;
  kind: "page" | "database";
  /** Null when the stored content cannot be read. */
  blocks: StoredBlock[] | null;
  updatedAt: string;
  ancestors: z.infer<typeof pageRefSchema>[];
  children: (z.infer<typeof pageRefSchema> & { kind: "page" | "database" })[];
};

/**
 * A page published on the web (or one of its subpages), for visitors without a
 * session. Null when the token is not a published link or the page is outside it.
 */
export async function getPublishedPage(
  token: string,
  pageId: string | null,
): Promise<PublishedPage | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_shared_page", {
    p_token: token,
    ...(pageId ? { p_page_id: pageId } : {}),
  });
  if (error) throw new Error(`getPublishedPage: ${error.code}`);
  const parsed = publishedPageSchema.safeParse(data);
  if (!parsed.success) return null;
  const page = parsed.data;
  return {
    id: page.id,
    rootId: page.root_id,
    title: page.title,
    icon: page.icon,
    cover: page.cover_url,
    kind: page.kind,
    blocks: page.blocks === null ? [] : parseStoredBlocks(page.blocks),
    updatedAt: page.updated_at,
    ancestors: page.ancestors,
    children: page.children,
  };
}
