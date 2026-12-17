import { describe, expect, it } from "vitest";
import { type ExportPage, planPages, relativeLink, safeName, toCsv } from "./export-plan";

const page = (id: string, parent: string | null, title: string, extra: Partial<ExportPage> = {}) =>
  ({
    id,
    parent_id: parent,
    database_id: null,
    private_owner_id: null,
    kind: "page",
    title,
    position: id,
    ...extra,
  }) satisfies ExportPage;

const options = {
  root: "Equipo",
  sharedFolder: "Espacio",
  privateFolder: "Privado",
  untitled: "Sin título",
};

describe("export plan", () => {
  it("sanitizes names", () => {
    expect(safeName('a/b:c*"d"', "x")).toBe("a b c d");
    expect(safeName("  ...  ", "Sin título")).toBe("Sin título");
    expect(safeName("CON", "x")).toBe("x");
    expect(safeName("fin. ", "x")).toBe("fin");
  });

  it("nests children, separates private pages and deduplicates names", () => {
    const plan = planPages(
      [
        page("a", null, "Notas"),
        page("b", null, "notas"),
        page("c", "a", "Hijo"),
        page("d", null, "Diario", { private_owner_id: "u1" }),
        page("e", null, "Tareas", { kind: "database" }),
        page("f", "e", "Fila", { database_id: "e" }),
        page("g", "zzz", "Huérfana"),
      ],
      options,
    );
    expect(plan.get("a")).toEqual({
      file: "Equipo/Espacio/Notas.md",
      folder: "Equipo/Espacio/Notas",
    });
    expect(plan.get("b")!.file).toBe("Equipo/Espacio/notas (2).md");
    expect(plan.get("c")!.file).toBe("Equipo/Espacio/Notas/Hijo.md");
    expect(plan.get("d")!.file).toBe("Equipo/Privado/Diario.md");
    expect(plan.get("e")!.file).toBe("Equipo/Espacio/Tareas.csv");
    expect(plan.get("f")!.file).toBe("Equipo/Espacio/Tareas/Fila.md");
    expect(plan.get("g")!.file).toBe("Equipo/Espacio/Huérfana.md");
  });

  it("builds relative links", () => {
    expect(relativeLink("W/S/A.md", "W/S/A/B.md")).toBe("A/B.md");
    expect(relativeLink("W/S/A/B.md", "W/archivos/x.png")).toBe("../../archivos/x.png");
    expect(relativeLink("W/S/A.md", "W/S/Mi página.md")).toBe("Mi%20p%C3%A1gina.md");
  });

  it("writes CSV with quoting and formula neutralization", () => {
    expect(
      toCsv([
        ["a", 'b "c"'],
        ["=1+1", "x,y"],
      ]),
    ).toBe('﻿a,"b ""c"""\r\n\'=1+1,"x,y"\r\n');
  });
});
