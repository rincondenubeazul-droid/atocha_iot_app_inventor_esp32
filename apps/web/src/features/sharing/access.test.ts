import { describe, expect, it } from "vitest";
import { hasAccess } from "@/features/sharing/access";

describe("hasAccess", () => {
  it("orders the access levels", () => {
    expect(hasAccess("edit", "comment")).toBe(true);
    expect(hasAccess("comment", "comment")).toBe(true);
    expect(hasAccess("view", "comment")).toBe(false);
    expect(hasAccess("full_access", "edit")).toBe(true);
  });

  it("treats no access as less than any level", () => {
    expect(hasAccess(null, "view")).toBe(false);
  });
});
