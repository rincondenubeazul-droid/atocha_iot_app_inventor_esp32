import "server-only";
import type { Json } from "@repo/db";
import { chunkPage } from "@/features/ai/chunking";
import { embed, embeddingModel } from "@/features/ai/embeddings";
import { createAdminClient } from "@/lib/supabase/admin";

export type IndexReport = { indexed: number; failed: number; skipped: boolean };

/**
 * Indexes queued pages (all workspaces, or one) until the queue is empty, `limit`
 * pages are done or `deadlineMs` passes. A page whose text changed meanwhile
 * stays queued; a failure releases it for a later retry (up to 5 attempts).
 */
export async function indexPendingPages({
  limit = 50,
  workspaceId,
  deadlineMs = 20_000,
}: {
  limit?: number;
  workspaceId?: string;
  deadlineMs?: number;
} = {}): Promise<IndexReport> {
  if (!embeddingModel()) return { indexed: 0, failed: 0, skipped: true };
  const admin = createAdminClient();
  const deadline = Date.now() + deadlineMs;
  let indexed = 0;
  let failed = 0;

  while (indexed + failed < limit && Date.now() < deadline) {
    const { data: batch, error } = await admin.rpc("ai_claim_index_batch", {
      p_limit: Math.min(10, limit - indexed - failed),
      p_workspace_id: workspaceId,
    });
    if (error) {
      console.error("[ai] claim index batch failed", error.code);
      break;
    }
    if (!batch || batch.length === 0) break;

    for (const page of batch) {
      try {
        const chunks = chunkPage(page.title, page.plain_text);
        const embeddings = chunks.length
          ? await embed(
              chunks.map((c) => c.content),
              "document",
            )
          : { vectors: [], tokens: 0, model: embeddingModel()! };
        const { error: storeError } = await admin.rpc("ai_store_page_chunks", {
          p_page_id: page.page_id,
          p_content_hash: page.content_hash,
          p_model: embeddings.model,
          p_chunks: chunks.map((chunk, i) => ({
            ...chunk,
            embedding: embeddings.vectors[i]!,
          })) as unknown as Json,
          p_tokens: embeddings.tokens,
        });
        if (storeError) throw new Error(storeError.code ?? "store failed");
        indexed += 1;
      } catch (cause) {
        failed += 1;
        console.error("[ai] indexing a page failed", cause instanceof Error ? cause.message : "");
        await admin.rpc("ai_release_index", { p_page_id: page.page_id });
      }
    }
  }
  return { indexed, failed, skipped: false };
}
