import { describe, expect, it } from "vitest";
import { detectAndroidApp } from "./android-app";

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

describe("detectAndroidApp", () => {
  it("is false in a normal browser tab", () => {
    expect(detectAndroidApp({ search: "" }, "https://www.google.com/", memoryStorage())).toBe(
      false,
    );
  });

  it("detects the launch parameter and remembers it in the tab", () => {
    const storage = memoryStorage();
    expect(detectAndroidApp({ search: "?app=android" }, "", storage)).toBe(true);
    expect(detectAndroidApp({ search: "" }, "", storage)).toBe(true);
  });

  it("detects the android-app referrer set by Chrome after redirects", () => {
    const storage = memoryStorage();
    expect(detectAndroidApp({ search: "?next=%2Fw" }, "android-app://com.example/", storage)).toBe(
      true,
    );
    expect(detectAndroidApp({ search: "" }, "", storage)).toBe(true);
  });

  it("works without storage", () => {
    expect(detectAndroidApp({ search: "?app=android" }, "", null)).toBe(true);
    expect(detectAndroidApp({ search: "" }, "", null)).toBe(false);
  });
});
