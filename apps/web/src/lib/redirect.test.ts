import { describe, expect, it } from "vitest";
import { resolveNextPath } from "./redirect";

const origin = "https://app.example.com";

describe("resolveNextPath", () => {
  it("keeps safe relative paths", () => {
    expect(resolveNextPath("/invitacion/abc", origin)).toBe("/invitacion/abc");
    expect(resolveNextPath("/w/demo/p/1?x=1", origin)).toBe("/w/demo/p/1?x=1");
  });

  it("converts same-origin absolute URLs to paths", () => {
    expect(resolveNextPath("https://app.example.com/invitacion/abc", origin)).toBe(
      "/invitacion/abc",
    );
  });

  it("falls back for the site root and empty values", () => {
    expect(resolveNextPath("https://app.example.com", origin)).toBe("/w");
    expect(resolveNextPath("/", origin)).toBe("/w");
    expect(resolveNextPath("", origin)).toBe("/w");
    expect(resolveNextPath(null, origin)).toBe("/w");
  });

  it("rejects open redirects", () => {
    expect(resolveNextPath("https://evil.example/phish", origin)).toBe("/w");
    expect(resolveNextPath("//evil.example", origin)).toBe("/w");
    expect(resolveNextPath("/\\evil.example", origin)).toBe("/w");
    expect(resolveNextPath("javascript:alert(1)", origin)).toBe("/w");
    expect(resolveNextPath("https://app.example.com.evil.example/x", origin)).toBe("/w");
  });
});
