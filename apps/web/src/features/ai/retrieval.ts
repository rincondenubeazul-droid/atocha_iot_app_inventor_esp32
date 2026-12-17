import "server-only";
import { embed, embeddingModel, toPgVector } from "@/features/ai/embeddings";
import { groupSources, MAX_SOURCES } from "@/features/ai/sources";
import { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

const MAX_CHUNKS = 10;
const TEXT_EXCERPT_CHARS = 1500;

/** Below this cosine similarity a chunk is not related to the question. */
function minSimilarity(model: string): number {
  return model === "fake-embedding" ? 0.05 : 0.25;
}

/**
 * Finds the passages of the workspace's pages that answer the question. Runs
 * with the user's session: the search functions only return pages the user can
 * read (and none from the trash). Without embeddings, it searches by words.
 */
export async function retrieve(
  supabase: Supabase,
  workspaceId: string,
  question: string,
): Promise<ReturnType<typeof groupSources>> {
  const model = embeddingModel();
  if (model) {
    try {
      const { vectors } = await embed([question], "query");
      const { data, error } = await supabase.rpc("match_page_chunks", {
        p_workspace_id: workspaceId,
        p_query_embedding: toPgVector(vectors[0]!),
        p_match_count: MAX_CHUNKS,
      });
      if (error) throw new Error(error.code ?? "match failed");
      return groupSources(
        (data ?? [])
          .filter((row) => row.similarity >= minSimilarity(model))
          .map((row) => ({
            pageId: row.page_id,
            title: row.title,
            icon: row.icon,
            content: row.content,
          })),
      );
    } catch (cause) {
      // The word search still gives an answer if the embeddings service fails.
      console.error("[ai] semantic search failed", cause instanceof Error ? cause.message : "");
    }
  }
  const { data } = await supabase.rpc("match_pages_by_text", {
    p_workspace_id: workspaceId,
    p_query: question,
    p_match_count: MAX_SOURCES,
  });
  return groupSources(
    (data ?? []).map((row) => ({
      pageId: row.page_id,
      title: row.title,
      icon: row.icon,
      content: row.content.slice(0, TEXT_EXCERPT_CHARS),
    })),
  );
}
