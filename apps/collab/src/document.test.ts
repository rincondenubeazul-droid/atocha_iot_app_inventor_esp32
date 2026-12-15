import { COLLAB_FRAGMENT, EDITOR_BLOCK_TYPES } from "@repo/editor-schema";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { contentFromYDoc, initialStateFromBlocks, serverSchema } from "./document";

const PAGE = "11111111-2222-4333-8444-555555555555";

function docFrom(blocks: unknown): Y.Doc {
  const doc = new Y.Doc();
  const state = initialStateFromBlocks(blocks);
  if (state) Y.applyUpdate(doc, state);
  return doc;
}

describe("server schema", () => {
  it("offers exactly the editor block types", () => {
    expect(Object.keys(serverSchema.blockSpecs).sort()).toEqual([...EDITOR_BLOCK_TYPES].sort());
  });
});

describe("initialStateFromBlocks", () => {
  it("has nothing to migrate for empty or invalid content", () => {
    expect(initialStateFromBlocks(null)).toBeNull();
    expect(initialStateFromBlocks([])).toBeNull();
    expect(initialStateFromBlocks([{ type: "table" }])).toBeNull();
  });

  it("converts saved blocks into the collaborative fragment", () => {
    const doc = docFrom([
      {
        id: "a",
        type: "heading",
        props: { level: 2 },
        content: [{ type: "text", text: "Plan", styles: {} }],
        children: [],
      },
      { id: "b", type: "subpage", props: { pageId: PAGE }, children: [] },
    ]);
    // BlockNote keeps every top-level block inside one blockGroup node.
    expect(doc.getXmlFragment(COLLAB_FRAGMENT).length).toBe(1);
    const content = contentFromYDoc(doc);
    expect(content.ok && content.blocks.map((block) => block.type)).toEqual(["heading", "subpage"]);
  });
});

describe("contentFromYDoc", () => {
  it("round-trips blocks, nesting and subpages", () => {
    const doc = docFrom([
      {
        id: "a",
        type: "checkListItem",
        props: { checked: true },
        content: [{ type: "text", text: "Hecho", styles: { bold: true } }],
        children: [
          {
            id: "b",
            type: "paragraph",
            props: {},
            content: [{ type: "text", text: "Detalle", styles: {} }],
            children: [],
          },
        ],
      },
      { id: "c", type: "subpage", props: { pageId: PAGE }, children: [] },
    ]);
    const content = contentFromYDoc(doc);
    expect(content.ok).toBe(true);
    if (!content.ok) return;
    expect(content.plainText).toBe("Hecho\nDetalle");
    expect(content.blocks[0]).toMatchObject({
      id: "a",
      type: "checkListItem",
      props: { checked: true },
      content: [{ type: "text", text: "Hecho", styles: { bold: true } }],
      children: [{ id: "b", type: "paragraph" }],
    });
    expect(content.blocks[1]).toMatchObject({ type: "subpage", props: { pageId: PAGE } });
  });

  it("removes unsafe links and external images", () => {
    const doc = docFrom([
      {
        id: "a",
        type: "paragraph",
        props: {},
        content: [
          {
            type: "link",
            href: "javascript:alert(1)",
            content: [{ type: "text", text: "x", styles: {} }],
          },
        ],
        children: [],
      },
      { id: "b", type: "image", props: { url: "https://tracker.example/pixel.png" }, children: [] },
    ]);
    const content = contentFromYDoc(doc);
    expect(content.ok).toBe(true);
    if (!content.ok) return;
    expect(content.blocks[0]?.content).toEqual([{ type: "text", text: "x", styles: {} }]);
    expect(content.blocks[1]?.props.url).toBe("");
  });

  it("turns an empty document into no blocks", () => {
    const content = contentFromYDoc(new Y.Doc());
    expect(content).toEqual({ ok: true, blocks: [], plainText: "" });
  });
});
