import { describe, expect, it } from "vitest";
import { scrubBreadcrumb, scrubEvent, scrubUrl } from "./scrub";

describe("scrubUrl", () => {
  it("hides invitation tokens in the path", () => {
    expect(scrubUrl("https://app.test/invitacion/abc_DEF-123?x=1")).toBe(
      "https://app.test/invitacion/[Filtered]?x=1",
    );
  });

  it("hides auth codes and tokens in the query and fragment", () => {
    expect(scrubUrl("/auth/confirm?token_hash=secret&type=email&next=%2Fw")).toBe(
      "/auth/confirm?token_hash=[Filtered]&type=email&next=%2Fw",
    );
    expect(scrubUrl("/auth/callback?code=xyz")).toBe("/auth/callback?code=[Filtered]");
    expect(scrubUrl("/#access_token=a&refresh_token=b")).toBe(
      "/#access_token=[Filtered]&refresh_token=[Filtered]",
    );
  });

  it("leaves ordinary URLs untouched", () => {
    const url = "https://app.test/w/equipo/p/0f8c?view=table";
    expect(scrubUrl(url)).toBe(url);
  });
});

describe("scrubEvent", () => {
  it("drops bodies, cookies and auth headers and scrubs URLs", () => {
    const event = scrubEvent({
      request: {
        url: "https://app.test/invitacion/tok",
        query_string: "code=abc&lang=es",
        cookies: { "sb-auth": "x" },
        data: { password: "hunter2" },
        headers: { Cookie: "a=b", Authorization: "Bearer t", "User-Agent": "UA" },
      },
      transaction: "/invitacion/tok",
      breadcrumbs: [{ data: { url: "/auth/callback?code=abc", method: "GET" } }],
    });
    expect(event.request).toEqual({
      url: "https://app.test/invitacion/[Filtered]",
      query_string: "code=[Filtered]&lang=es",
      headers: { "User-Agent": "UA" },
    });
    expect(event.transaction).toBe("/invitacion/[Filtered]");
    expect(event.breadcrumbs?.[0]?.data).toEqual({
      url: "/auth/callback?code=[Filtered]",
      method: "GET",
    });
  });

  it("scrubs query strings given as objects or pairs", () => {
    expect(scrubEvent({ request: { query_string: { token: "t", q: "1" } } }).request).toEqual({
      query_string: { token: "[Filtered]", q: "1" },
    });
    expect(
      scrubEvent({
        request: {
          query_string: [
            ["code", "c"],
            ["q", "1"],
          ],
        },
      }).request,
    ).toEqual({
      query_string: [
        ["code", "[Filtered]"],
        ["q", "1"],
      ],
    });
  });
});

describe("scrubBreadcrumb", () => {
  it("scrubs navigation breadcrumbs", () => {
    expect(scrubBreadcrumb({ data: { from: "/w", to: "/invitacion/tok" } }).data).toEqual({
      from: "/w",
      to: "/invitacion/[Filtered]",
    });
  });
});
