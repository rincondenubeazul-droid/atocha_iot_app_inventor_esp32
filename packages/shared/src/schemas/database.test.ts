import { describe, expect, it } from "vitest";
import {
  createPropertySchema,
  dateValueSchema,
  FILTER_OPERATORS,
  propertyValueSchema,
  viewConfigSchema,
} from "./database";

const id = "6f1c2b9e-1b7a-4c51-9d0e-3c1f0a2b4d5e";

describe("database schemas", () => {
  it("validates real dates and ranges", () => {
    expect(dateValueSchema.safeParse({ start: "2027-01-15", end: null }).success).toBe(true);
    expect(dateValueSchema.safeParse({ start: "2027-02-30", end: null }).success).toBe(false);
    expect(dateValueSchema.safeParse({ start: "2027-02-10", end: "2027-02-01" }).success).toBe(
      false,
    );
    expect(
      dateValueSchema.safeParse({ start: "2027-02-10T10:00:00Z", end: "2027-02-10" }).success,
    ).toBe(true);
  });

  it("only accepts existing select options", () => {
    const schema = propertyValueSchema("select", { options: [{ id: "a" }] });
    expect(schema.safeParse("a").success).toBe(true);
    expect(schema.safeParse("b").success).toBe(false);
  });

  it("checks the config of a new property against its type", () => {
    expect(
      createPropertySchema.safeParse({ databaseId: id, name: "Estado", type: "select", config: {} })
        .success,
    ).toBe(false);
    expect(
      createPropertySchema.safeParse({
        databaseId: id,
        name: "Estado",
        type: "select",
        config: { options: [{ id: "x", name: "Hecho", color: "green" }] },
      }).success,
    ).toBe(true);
    expect(
      createPropertySchema.safeParse({
        databaseId: id,
        name: "Personas",
        type: "relation",
        config: { target_database_id: id },
      }).success,
    ).toBe(true);
  });

  it("rejects unknown view config keys and too many conditions", () => {
    expect(viewConfigSchema.safeParse({ sql: "drop" }).success).toBe(false);
    const conditions = Array.from({ length: 21 }, () => ({ property: id, op: "is_empty" }));
    expect(viewConfigSchema.safeParse({ filter: { op: "and", conditions } }).success).toBe(false);
  });

  it("offers value-less operators for every type but checkbox", () => {
    for (const [type, ops] of Object.entries(FILTER_OPERATORS)) {
      if (type === "checkbox") continue;
      expect(ops).toContain("is_empty");
    }
  });
});
