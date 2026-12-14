import { describe, expect, it } from "vitest";
import { CONSENT_STORAGE_KEY, readConsent, writeConsent } from "./consent";

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

describe("consent storage", () => {
  it("returns null when the visitor has not decided", () => {
    expect(readConsent(memoryStorage())).toBeNull();
  });

  it("round-trips a decision", () => {
    const storage = memoryStorage();
    writeConsent(storage, true, new Date("2027-01-01T00:00:00Z"));
    expect(readConsent(storage)).toEqual({
      version: 1,
      analytics: true,
      decidedAt: "2027-01-01T00:00:00.000Z",
    });
  });

  it("ignores corrupted or outdated values (asks again)", () => {
    expect(readConsent(memoryStorage({ [CONSENT_STORAGE_KEY]: "{oops" }))).toBeNull();
    expect(
      readConsent(
        memoryStorage({ [CONSENT_STORAGE_KEY]: '{"version":0,"analytics":true,"decidedAt":"x"}' }),
      ),
    ).toBeNull();
  });
});
