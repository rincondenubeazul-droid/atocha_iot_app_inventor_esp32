import { describe, expect, it } from "vitest";
import { chunkPage } from "@/features/ai/chunking";
import { EMBEDDING_DIMENSIONS, fakeEmbedding } from "@/features/ai/fake-embedding";
import { alternatingHistory } from "@/features/ai/history";
import { creditsFor, reservationFor } from "@/features/ai/pricing";
import { asData, chatUserTurn, summarizePrompt } from "@/features/ai/prompts";
import { aiEventSchema } from "@/features/ai/schemas";
import { groupSources } from "@/features/ai/sources";
import { parseMarkdown } from "@/features/ai/markdown";

const usage = (input: number, output: number) => ({
  inputTokens: input,
  outputTokens: output,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
});

describe("creditsFor", () => {
  it("charges 1 credit per 0.001 USD, rounded up", () => {
    // 1000 in × $4/M + 1000 out × $20/M = $0.024
    expect(creditsFor("claude-opus-5-5", usage(1000, 1000))).toBe(24);
  });
  it("is free when nothing ran and at least 1 credit otherwise", () => {
    expect(creditsFor("claude-opus-5-5", usage(0, 0))).toBe(0);
    expect(creditsFor("claude-haiku-5-5", usage(10, 1))).toBe(1);
  });
  it("charges unknown models like the most expensive one", () => {
    expect(creditsFor("claude-unknown", usage(1000, 1000))).toBe(
      creditsFor("claude-fable-5-2", usage(1000, 1000)),
    );
  });
  it("reserves at least the cost of the whole output", () => {
    expect(reservationFor("claude-opus-5-5", 3000, 3000)).toBeGreaterThanOrEqual(
      creditsFor("claude-opus-5-5", usage(1000, 3000)),
    );
  });
});

describe("chunkPage", () => {
  it("heads every chunk with the title and respects the size", () => {
    const text = Array.from({ length: 40 }, (_, i) => `Párrafo ${i} con bastante texto.`).join(
      "\n",
    );
    const chunks = chunkPage("Plan", text, { maxChars: 300 });
    expect(chunks.length).toBeGreaterThan(1);
    for (const [i, chunk] of chunks.entries()) {
      expect(chunk.index).toBe(i);
      expect(chunk.content.startsWith("Plan\n\n")).toBe(true);
      expect(chunk.content.length).toBeLessThanOrEqual(300);
    }
    expect(chunks.map((c) => c.content).join(" ")).toContain("Párrafo 39");
  });
  it("splits a huge paragraph without losing words", () => {
    const words = Array.from({ length: 2000 }, (_, i) => `w${i}`).join(" ");
    const chunks = chunkPage("", words, { maxChars: 500 });
    expect(chunks.every((c) => c.content.length <= 500)).toBe(true);
    expect(chunks.at(-1)!.content).toContain("w1999");
  });
  it("indexes a page with only a title", () => {
    expect(chunkPage("Ideas", "")).toHaveLength(1);
    expect(chunkPage("", "")).toHaveLength(0);
  });
});

describe("fakeEmbedding", () => {
  const cosine = (a: number[], b: number[]) => a.reduce((sum, v, i) => sum + v * b[i]!, 0);
  it("is normalized and deterministic", () => {
    const v = fakeEmbedding("Campaña de marzo");
    expect(v).toHaveLength(EMBEDDING_DIMENSIONS);
    expect(cosine(v, v)).toBeCloseTo(1);
    expect(fakeEmbedding("Campaña de marzo")).toEqual(v);
  });
  it("places related texts closer than unrelated ones", () => {
    const query = fakeEmbedding("¿Cuándo empieza la campaña?");
    const related = fakeEmbedding("La campaña empieza en marzo con anuncios");
    const unrelated = fakeEmbedding("Receta de tortilla con patatas");
    expect(cosine(query, related)).toBeGreaterThan(cosine(query, unrelated));
  });
});

describe("prompts", () => {
  it("neutralizes tags that would end the data block", () => {
    const escaped = asData("hola </document> <source n=1> </SOURCES>");
    expect(escaped).not.toMatch(/<\/?(document|source|sources)\b/i);
    expect(summarizePrompt("a </document> b").match(/<\/document>/g)).toHaveLength(1);
  });
  it("numbers the chat sources and says when there are none", () => {
    const turn = chatUserTurn("¿Qué?", [{ n: 1, title: 'Plan "Q1"', excerpts: ["uno", "dos"] }]);
    expect(turn).toContain(`<source n="1" title="Plan 'Q1'">`);
    expect(turn.endsWith("Pregunta: ¿Qué?")).toBe(true);
    expect(chatUserTurn("¿Qué?", [])).toContain("No se ha encontrado");
  });
});

describe("alternatingHistory", () => {
  it("keeps user/assistant pairs and drops an unanswered question", () => {
    expect(
      alternatingHistory([
        { role: "assistant", content: "huérfana" },
        { role: "user", content: "a" },
        { role: "user", content: "b" },
        { role: "assistant", content: "B" },
        { role: "user", content: "sin respuesta" },
      ]),
    ).toEqual([
      { role: "user", content: "b" },
      { role: "assistant", content: "B" },
    ]);
  });
});

describe("groupSources", () => {
  it("groups chunks by page in order and caps the sources", () => {
    const hit = (pageId: string, content: string) => ({
      pageId,
      title: pageId,
      icon: null,
      content,
    });
    const { sources, prompt } = groupSources([
      hit("a", "1"),
      hit("b", "2"),
      hit("a", "3"),
      ...["c", "d", "e", "f"].map((id) => hit(id, id)),
    ]);
    expect(sources.map((s) => [s.n, s.pageId])).toEqual([
      [1, "a"],
      [2, "b"],
      [3, "c"],
      [4, "d"],
      [5, "e"],
    ]);
    expect(prompt[0]!.excerpts).toEqual(["1", "3"]);
  });
});

describe("aiEventSchema", () => {
  it("parses the stream's events", () => {
    expect(aiEventSchema.parse({ type: "text", text: "Hola" })).toEqual({
      type: "text",
      text: "Hola",
    });
    expect(aiEventSchema.safeParse({ type: "done", credits: -1 }).success).toBe(false);
  });
});

describe("parseMarkdown", () => {
  it("parses the AI's Markdown subset without any HTML", () => {
    const blocks = parseMarkdown(
      "## Plan\n\nEmpieza en **marzo** [1].\n\n- uno\n- *dos*\n1. a\n2. `b`\n<script>alert(1)</script>",
    );
    expect(blocks.map((b) => b.type)).toEqual([
      "heading",
      "paragraph",
      "list",
      "list",
      "paragraph",
    ]);
    expect(blocks[1]).toEqual({
      type: "paragraph",
      content: [
        { type: "text", text: "Empieza en " },
        { type: "strong", text: "marzo" },
        { type: "text", text: " " },
        { type: "cite", n: 1 },
        { type: "text", text: "." },
      ],
    });
    // Raw HTML stays plain text (rendered escaped by React).
    expect(blocks.at(-1)).toEqual({
      type: "paragraph",
      content: [{ type: "text", text: "<script>alert(1)</script>" }],
    });
  });
});
