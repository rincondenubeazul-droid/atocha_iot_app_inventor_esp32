import { describe, expect, it } from "vitest";
import { safeNextPath, signUpSchema, resetPasswordSchema } from "./auth";
import { invitationTokenSchema, workspaceSlugSchema } from "./workspace";
import { movePageSchema, positionSchema } from "./page";

describe("auth schemas", () => {
  const valid = {
    fullName: " Ana ",
    email: " Ana@Example.COM ",
    password: "abcdef1234",
    acceptLegal: true,
  };

  it("normalizes sign-up data", () => {
    const parsed = signUpSchema.parse(valid);
    expect(parsed.fullName).toBe("Ana");
    expect(parsed.email).toBe("ana@example.com");
  });

  it("requires letters, digits and a minimum length", () => {
    for (const password of ["short1", "onlyletterspassword", "1234567890123"]) {
      expect(signUpSchema.safeParse({ ...valid, password }).success).toBe(false);
    }
  });

  it("requires accepting the legal documents", () => {
    const result = signUpSchema.safeParse({ ...valid, acceptLegal: false });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe("validation.acceptLegal");
  });

  it("checks that both passwords match", () => {
    const result = resetPasswordSchema.safeParse({
      password: "abcdef1234",
      confirmPassword: "abcdef12345",
    });
    expect(result.error?.issues[0]?.path).toEqual(["confirmPassword"]);
  });

  it("only allows same-site relative redirects", () => {
    expect(safeNextPath("/w/demo")).toBe("/w/demo");
    expect(safeNextPath("/invitacion/abc?x=1")).toBe("/invitacion/abc?x=1");
    for (const evil of [
      "//evil.com",
      "/\\evil.com",
      "https://evil.com",
      "javascript:alert(1)",
      "",
      undefined,
    ]) {
      expect(safeNextPath(evil)).toBe("/w");
    }
  });
});

describe("workspace schemas", () => {
  it("validates slugs like the database constraint", () => {
    expect(workspaceSlugSchema.parse(" Mi-Equipo ")).toBe("mi-equipo");
    for (const slug of ["a", "-abc", "abc-", "con espacio", "ñandú"]) {
      expect(workspaceSlugSchema.safeParse(slug).success).toBe(false);
    }
  });

  it("accepts only well-formed invitation tokens", () => {
    expect(invitationTokenSchema.safeParse("A".repeat(43)).success).toBe(true);
    expect(invitationTokenSchema.safeParse("A".repeat(42)).success).toBe(false);
    expect(invitationTokenSchema.safeParse(`${"A".repeat(42)}/`).success).toBe(false);
  });
});

describe("page schemas", () => {
  it("accepts fractional index keys only", () => {
    expect(positionSchema.safeParse("a0V").success).toBe(true);
    expect(positionSchema.safeParse("a0'; drop").success).toBe(false);
  });

  it("validates move targets", () => {
    const pageId = "0b6f3c9a-6c1e-4f1a-9d0e-3c2b1a0f9e8d";
    expect(
      movePageSchema.safeParse({
        pageId,
        location: { kind: "root", section: "private" },
        beforeId: null,
        afterId: null,
      }).success,
    ).toBe(true);
    expect(
      movePageSchema.safeParse({
        pageId,
        location: { kind: "child", parentId: "x" },
        beforeId: null,
        afterId: null,
      }).success,
    ).toBe(false);
  });
});
