import { describe, expect, it } from "vitest";
import type { StoredBlock } from "./blocks";
import { blocksToMarkdown } from "./markdown";

let n = 0;
const block = (
  type: StoredBlock["type"],
  text = "",
  props: StoredBlock["props"] = {},
  children: StoredBlock[] = [],
): StoredBlock => ({
  id: `b${++n}`,
  type,
  props,
  content: text ? [{ type: "text", text, styles: {} }] : [],
  children,
});

describe("blocksToMarkdown", () => {
  it("renders headings one level below the title, lists and tasks", () => {
    const md = blocksToMarkdown([
      block("heading", "Plan", { level: 1 }),
      block("paragraph", "Hola"),
      block("bulletListItem", "uno", {}, [block("bulletListItem", "uno.a")]),
      block("bulletListItem", "dos"),
      block("numberedListItem", "primero"),
      block("numberedListItem", "segundo"),
      block("checkListItem", "hecho", { checked: true }),
      block("checkListItem", "pendiente", { checked: false }),
      block("divider"),
    ]);
    expect(md).toBe(
      [
        "## Plan",
        "",
        "Hola",
        "",
        "- uno",
        "  - uno.a",
        "- dos",
        "1. primero",
        "2. segundo",
        "- [x] hecho",
        "- [ ] pendiente",
        "",
        "---",
        "",
      ].join("\n"),
    );
  });

  it("applies styles, escapes Markdown and drops unsafe links", () => {
    const md = blocksToMarkdown([
      {
        id: "x",
        type: "paragraph",
        props: {},
        content: [
          { type: "text", text: "negrita ", styles: { bold: true } },
          { type: "text", text: "a*b", styles: {} },
          { type: "text", text: " x()", styles: { code: true } },
          {
            type: "link",
            href: "javascript:alert(1)",
            content: [{ type: "text", text: "mal", styles: {} }],
          },
          {
            type: "link",
            href: "https://example.com",
            content: [{ type: "text", text: "bien", styles: {} }],
          },
        ],
        children: [],
      },
    ]);
    expect(md).toBe("**negrita** a\\*b` x()`mal[bien](<https://example.com>)\n");
  });

  it("rewrites file and page links with the resolvers", () => {
    const fileId = "00000000-0000-4000-8000-000000000001";
    const md = blocksToMarkdown(
      [
        block("image", "", { url: `/api/files/${fileId}`, caption: "Foto" }),
        block("subpage", "", { pageId: "p1" }),
        block("codeBlock", "const a = 1;", { language: "javascript" }),
      ],
      {
        links: { href: (href) => href.replace("/api/files/", "archivos/"), page: () => "Sub.md" },
        titles: new Map([["p1", "Sub"]]),
      },
    );
    expect(md).toBe(
      [
        `![Foto](<archivos/${fileId}>)`,
        "Foto",
        "",
        "📄 [Sub](<Sub.md>)",
        "",
        "```javascript",
        "const a = 1;",
        "```",
        "",
      ].join("\n"),
    );
  });
});
