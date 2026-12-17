import { describe, expect, it } from "vitest";
import { toBusinessErrorKey } from "./errors";

describe("toBusinessErrorKey", () => {
  it("passes through known business errors raised by the database", () => {
    expect(toBusinessErrorKey({ code: "P0001", message: "plan_limit_pages" })).toBe(
      "plan_limit_pages",
    );
    expect(toBusinessErrorKey({ code: "P0001", message: "owner_cannot_leave" })).toBe(
      "owner_cannot_leave",
    );
  });

  it("never leaks unknown messages", () => {
    expect(toBusinessErrorKey({ code: "P0001", message: 'relation "x" does not exist' })).toBe(
      "unexpected",
    );
    expect(toBusinessErrorKey({ code: "XX000", message: "internal" })).toBe("unexpected");
    expect(toBusinessErrorKey(null)).toBe("unexpected");
  });

  it("maps permission and uniqueness errors", () => {
    expect(toBusinessErrorKey({ code: "42501", message: "forbidden" })).toBe("forbidden");
    expect(toBusinessErrorKey({ code: "42501", message: "not authenticated" })).toBe(
      "not_authenticated",
    );
    expect(toBusinessErrorKey({ code: "23505", message: "duplicate key" })).toBe("slug_taken");
  });
});
