import type { PromptSource } from "@/features/ai/prompts";
import type { ChatSource } from "@/features/ai/schemas";

export const MAX_SOURCES = 5;
const MAX_EXCERPTS_PER_SOURCE = 3;

export type Hit = { pageId: string; title: string; icon: string | null; content: string };

/** Groups hits by page, best first, into numbered sources. */
export function groupSources(hits: Hit[]): { sources: ChatSource[]; prompt: PromptSource[] } {
  const byPage = new Map<string, { source: ChatSource; excerpts: string[] }>();
  for (const hit of hits) {
    let entry = byPage.get(hit.pageId);
    if (!entry) {
      if (byPage.size >= MAX_SOURCES) continue;
      entry = {
        source: { n: byPage.size + 1, pageId: hit.pageId, title: hit.title, icon: hit.icon },
        excerpts: [],
      };
      byPage.set(hit.pageId, entry);
    }
    if (entry.excerpts.length < MAX_EXCERPTS_PER_SOURCE) entry.excerpts.push(hit.content);
  }
  const entries = [...byPage.values()];
  return {
    sources: entries.map((e) => e.source),
    prompt: entries.map((e) => ({ n: e.source.n, title: e.source.title, excerpts: e.excerpts })),
  };
}
