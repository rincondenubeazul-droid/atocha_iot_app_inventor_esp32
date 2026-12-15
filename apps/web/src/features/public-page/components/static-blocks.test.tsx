import type { StoredBlock } from "@repo/editor-schema";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  StaticBlocks,
  type StaticBlocksContext,
} from "@/features/public-page/components/static-blocks";

const SUBPAGE = "11111111-1111-4111-8111-111111111111";
const HIDDEN = "22222222-2222-4222-8222-222222222222";
const FILE = "33333333-3333-4333-8333-333333333333";

const ctx: StaticBlocksContext = {
  fileHref: (id) => `/api/files/${id}?s=token`,
  subpage: (id) =>
    id === SUBPAGE ? { href: "/s/token?p=sub", title: "Hija", kind: "page" } : null,
  labels: { done: "Hecha", pending: "Pendiente", untitled: "Sin título" },
};

const text = (value: string, styles: Record<string, boolean> = {}) => ({
  type: "text" as const,
  text: value,
  styles,
});
const block = (type: StoredBlock["type"], extra: Partial<StoredBlock> = {}): StoredBlock => ({
  id: Math.random().toString(36).slice(2),
  type,
  props: {},
  children: [],
  ...extra,
});

const render = (blocks: StoredBlock[]) =>
  renderToStaticMarkup(<StaticBlocks blocks={blocks} ctx={ctx} />);

describe("StaticBlocks", () => {
  it("groups consecutive list items in one list", () => {
    const html = render([
      block("bulletListItem", { content: [text("uno")] }),
      block("bulletListItem", { content: [text("dos")] }),
      block("paragraph", { content: [text("fin")] }),
    ]);
    expect(html.match(/<ul/g)).toHaveLength(1);
    expect(html.match(/<li/g)).toHaveLength(2);
  });

  it("renders styles and only safe links", () => {
    const html = render([
      block("paragraph", {
        content: [
          text("negrita", { bold: true }),
          { type: "link", href: "https://example.com", content: [text("bien")] },
          { type: "link", href: "javascript:alert(1)", content: [text("mal")] },
        ],
      }),
    ]);
    expect(html).toContain("<strong>negrita</strong>");
    expect(html).toContain('href="https://example.com"');
    expect(html).not.toContain("javascript:");
    expect(html).toContain("mal");
  });

  it("links only the subpages the reader can open", () => {
    const html = render([
      block("subpage", { props: { pageId: SUBPAGE } }),
      block("subpage", { props: { pageId: HIDDEN } }),
    ]);
    expect(html).toContain('href="/s/token?p=sub"');
    expect(html).not.toContain(HIDDEN);
  });

  it("serves images through the reader's file URL and announces tasks", () => {
    const html = render([
      block("image", { props: { url: `/api/files/${FILE}`, caption: "Foto" } }),
      block("image", { props: { url: "https://evil.example/x.png" } }),
      block("checkListItem", { props: { checked: true }, content: [text("tarea")] }),
    ]);
    expect(html).toContain(`src="/api/files/${FILE}?s=token"`);
    expect(html).toContain('alt="Foto"');
    expect(html).not.toContain("evil.example");
    expect(html).toContain("Hecha");
  });
});
