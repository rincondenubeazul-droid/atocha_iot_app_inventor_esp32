import "server-only";
import { z } from "zod";
import { EMBEDDING_DIMENSIONS, fakeEmbedding } from "@/features/ai/fake-embedding";
import { AiError } from "@/features/ai/provider";
import { serverEnv } from "@/lib/env.server";

export type Embeddings = { vectors: number[][]; tokens: number; model: string };

const voyageResponseSchema = z.object({
  data: z.array(z.object({ index: z.number().int(), embedding: z.array(z.number()) })),
  usage: z.object({ total_tokens: z.number().int() }),
});

/** Which embedding provider is configured, or null (the chat then searches by words). */
export function embeddingModel(): string | null {
  if (serverEnv.VOYAGE_API_KEY) return serverEnv.AI_EMBEDDING_MODEL;
  if (serverEnv.AI_FAKE) return "fake-embedding";
  return null;
}

const BATCH = 64;

async function voyage(texts: string[], inputType: "query" | "document"): Promise<Embeddings> {
  const vectors: number[][] = [];
  let tokens = 0;
  for (let start = 0; start < texts.length; start += BATCH) {
    const response = await fetch("https://api.voyageai.com/v1/embeddings", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${serverEnv.VOYAGE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        input: texts.slice(start, start + BATCH),
        model: serverEnv.AI_EMBEDDING_MODEL,
        input_type: inputType,
        output_dimension: EMBEDDING_DIMENSIONS,
        truncation: true,
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) {
      console.error("[ai] voyage responded", response.status);
      throw new AiError("ai_unavailable");
    }
    const parsed = voyageResponseSchema.parse(await response.json());
    const batch = [...parsed.data].sort((a, b) => a.index - b.index).map((d) => d.embedding);
    if (batch.some((vector) => vector.length !== EMBEDDING_DIMENSIONS)) {
      throw new AiError("unexpected");
    }
    vectors.push(...batch);
    tokens += parsed.usage.total_tokens;
  }
  return { vectors, tokens, model: serverEnv.AI_EMBEDDING_MODEL };
}

/** Embeds texts as documents (indexing) or as a query (search). */
export async function embed(texts: string[], inputType: "query" | "document"): Promise<Embeddings> {
  const model = embeddingModel();
  if (!model) throw new AiError("ai_not_configured");
  if (model === "fake-embedding") {
    return {
      vectors: texts.map(fakeEmbedding),
      tokens: texts.reduce((sum, t) => sum + Math.ceil(t.length / 4), 0),
      model,
    };
  }
  return voyage(texts, inputType);
}

/** pgvector's text format, which PostgREST casts to `vector`. */
export function toPgVector(vector: number[]): string {
  return `[${vector.join(",")}]`;
}
