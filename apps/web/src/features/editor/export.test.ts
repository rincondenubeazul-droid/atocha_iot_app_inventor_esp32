import { describe, expect, it } from "vitest";
import { buildMarkdownExport, markdownFileName } from "@/features/editor/export";

describe("buildMarkdownExport", () => {
  it("adds the title and makes app links absolute", () => {
    const body = [
      "Texto con [enlace externo](https://example.com/a) y [ancla](#x).",
      "",
      "![foto.png](/api/files/2f1c6a4e-1111-4222-8333-944455556666)",
      "",
      "[Subpágina](/w/equipo/p/2f1c6a4e-1111-4222-8333-944455556666)",
    ].join("\n");
    expect(
      buildMarkdownExport({ title: " Notas ", icon: "🚀", body, origin: "https://app.test" }),
    ).toBe(
      [
        "# 🚀 Notas",
        "",
        "Texto con [enlace externo](https://example.com/a) y [ancla](#x).",
        "",
        "![foto.png](https://app.test/api/files/2f1c6a4e-1111-4222-8333-944455556666)",
        "",
        "[Subpágina](https://app.test/w/equipo/p/2f1c6a4e-1111-4222-8333-944455556666)",
        "",
      ].join("\n"),
    );
  });

  it("leaves protocol-relative links alone", () => {
    expect(
      buildMarkdownExport({
        title: "T",
        icon: null,
        body: "[x](//evil.test/a)",
        origin: "https://app.test",
      }),
    ).toBe("# T\n\n[x](//evil.test/a)\n");
  });
});

describe("markdownFileName", () => {
  it("builds a portable file name", () => {
    expect(markdownFileName("Reunión del lunes: ¿qué hay?", "pagina")).toBe(
      "reunion-del-lunes-que-hay.md",
    );
    expect(markdownFileName("🚀", "pagina")).toBe("pagina.md");
    expect(markdownFileName("a".repeat(200), "pagina")).toHaveLength(83);
  });
});
