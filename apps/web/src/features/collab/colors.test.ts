import { describe, expect, it } from "vitest";
import { CURSOR_COLORS, cursorColor } from "@/features/collab/colors";

function luminance(hex: string) {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

describe("cursorColor", () => {
  it("is stable for a user", () => {
    const id = "6f1f4e1c-3a43-4f6f-9b1e-1d2a3b4c5d6e";
    expect(cursorColor(id)).toBe(cursorColor(id));
    expect(CURSOR_COLORS).toContain(cursorColor(id));
  });

  it("keeps white label text readable (WCAG AA)", () => {
    for (const color of CURSOR_COLORS) {
      expect(1.05 / (luminance(color) + 0.05)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
