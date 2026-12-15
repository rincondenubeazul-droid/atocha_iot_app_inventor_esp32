import { describe, expect, it } from "vitest";
import {
  blocksToPlainText,
  coverValue,
  isSafeHref,
  normalizeHref,
  parseCover,
  parseFileUrl,
  parseStoredBlocks,
  prepareContent,
  type StoredBlock,
} from "./index";

const FILE_ID = "0b7e8f9a-1c2d-4e5f-8a9b-0c1d2e3f4a5b";
const text = (value: string) => ({ type: "text", text: value, styles: {} });

const sampleDocument = [
  { id: "1", type: "heading", props: { level: 1 }, content: [text("Plan")], children: [] },
  {
    id: "2",
    type: "paragraph",
    props: {},
    content: [
      text("Ver "),
      { type: "link", href: "https://example.com", content: [text("la web")] },
    ],
    children: [
      { id: "3", type: "checkListItem", props: { checked: true }, content: [text("Hecho")] },
    ],
  },
  { id: "4", type: "image", props: { url: `/api/files/${FILE_ID}`, caption: "Portada" } },
  { id: "5", type: "divider", props: {} },
  { id: "6", type: "subpage", props: { pageId: FILE_ID } },
  { id: "7", type: "codeBlock", props: { language: "ts" }, content: [text("const a = 1;")] },
];

describe("prepareContent", () => {
  it("accepts a document with every block type the editor offers", () => {
    const result = prepareContent(sampleDocument);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.blocks).toHaveLength(6);
    expect(result.blocks[1]?.children[0]?.children).toEqual([]);
  });

  it("extracts one line of plain text per block, captions included", () => {
    const result = prepareContent(sampleDocument);
    expect(result.ok && result.plainText).toBe(
      ["Plan", "Ver la web", "Hecho", "Portada", "const a = 1;"].join("\n"),
    );
  });

  it("turns unsafe links into plain text and repairs links without a scheme", () => {
    const result = prepareContent([
      {
        id: "1",
        type: "paragraph",
        props: {},
        content: [
          { type: "link", href: "javascript:alert(1)", content: [text("clic")] },
          { type: "link", href: "example.com/docs", content: [text("docs")] },
        ],
      },
    ]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.blocks[0]?.content).toEqual([
      text("clic"),
      { type: "link", href: "https://example.com/docs", content: [text("docs")] },
    ]);
  });

  it("clears image URLs that the app does not serve and invalid subpage ids", () => {
    const result = prepareContent([
      { id: "1", type: "image", props: { url: "https://tracker.example/p.gif" } },
      { id: "2", type: "subpage", props: { pageId: "../etc" } },
    ]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.blocks[0]?.props.url).toBe("");
    expect(result.blocks[1]?.props.pageId).toBe("");
  });

  it("rejects unknown block types and malformed input", () => {
    expect(prepareContent([{ id: "1", type: "table", props: {} }])).toEqual({
      ok: false,
      error: "invalid_content",
    });
    expect(prepareContent({ type: "paragraph" })).toEqual({ ok: false, error: "invalid_content" });
    expect(prepareContent([{ type: "paragraph" }])).toEqual({
      ok: false,
      error: "invalid_content",
    });
  });

  it("rejects documents nested too deeply without overflowing the stack", () => {
    let node: Record<string, unknown> = { id: "leaf", type: "paragraph", props: {} };
    for (let i = 0; i < 5000; i++) {
      node = { id: `n${i}`, type: "paragraph", props: {}, children: [node] };
    }
    expect(prepareContent([node])).toEqual({ ok: false, error: "invalid_content" });
  });

  it("rejects documents that are too large", () => {
    const big = [{ id: "1", type: "paragraph", props: {}, content: [text("a".repeat(99_999))] }];
    const many = Array.from({ length: 20 }, (_, i) => ({ ...big[0], id: String(i) }));
    expect(prepareContent(many)).toEqual({ ok: false, error: "content_too_large" });
  });

  it("strips unknown keys", () => {
    const result = prepareContent([{ id: "1", type: "paragraph", props: {}, evil: "<script>" }]);
    expect(result.ok && result.blocks[0]).toEqual({
      id: "1",
      type: "paragraph",
      props: {},
      children: [],
    });
  });
});

describe("parseStoredBlocks", () => {
  it("returns null instead of an empty document when the stored JSON is invalid", () => {
    expect(parseStoredBlocks([{ id: "1", type: "mystery" }])).toBeNull();
    expect(parseStoredBlocks([])).toEqual([]);
  });
});

describe("blocksToPlainText", () => {
  it("skips empty blocks", () => {
    const blocks: StoredBlock[] = [
      { id: "1", type: "paragraph", props: {}, content: [], children: [] },
      { id: "2", type: "paragraph", props: {}, content: [text("  ")], children: [] },
    ] as StoredBlock[];
    expect(blocksToPlainText(blocks)).toBe("");
  });
});

describe("urls", () => {
  it("recognises app file URLs only", () => {
    expect(parseFileUrl(`/api/files/${FILE_ID}`)).toBe(FILE_ID);
    expect(parseFileUrl(`/api/files/${FILE_ID}/x`)).toBeNull();
    expect(parseFileUrl(`https://evil.example/api/files/${FILE_ID}`)).toBeNull();
  });

  it("matches the database link rule", () => {
    for (const ok of ["https://a.example", "http://a.example/x", "mailto:a@b.c", "/w/x", "#top"]) {
      expect(isSafeHref(ok)).toBe(true);
    }
    for (const bad of [
      "javascript:alert(1)",
      "//evil.example",
      "/\\evil",
      "https:///x",
      "data:x",
    ]) {
      expect(isSafeHref(bad)).toBe(false);
    }
    expect(normalizeHref("  https://a.example ")).toBe("https://a.example");
    expect(normalizeHref("vbscript:x")).toBeNull();
  });

  it("parses and formats covers", () => {
    expect(parseCover("preset:aurora")).toEqual({ kind: "preset", preset: "aurora" });
    expect(parseCover("preset:neon")).toBeNull();
    expect(parseCover(`/api/files/${FILE_ID}`)).toEqual({ kind: "file", fileId: FILE_ID });
    expect(coverValue({ kind: "preset", preset: "ocean" })).toBe("preset:ocean");
  });
});
