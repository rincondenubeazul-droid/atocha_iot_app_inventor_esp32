import { describe, expect, it } from "vitest";
import { addMonths, daysBetween, monthGrid, moveDateValue } from "./dates";

describe("calendar dates", () => {
  it("builds a Monday-first grid of 42 days", () => {
    const grid = monthGrid("2027-02-15");
    expect(grid).toHaveLength(42);
    expect(grid[0]).toBe("2027-02-01"); // 1 Feb 2027 is a Monday
    expect(monthGrid("2027-04-20")[0]).toBe("2027-03-29"); // 1 Apr 2027 is a Thursday
  });

  it("adds months from the first of the month", () => {
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-01");
    expect(addMonths("2027-01-10", -1)).toBe("2026-12-01");
  });

  it("moves a value keeping its duration and time", () => {
    expect(moveDateValue({ start: "2027-02-01", end: "2027-02-03" }, "2027-02-10")).toEqual({
      start: "2027-02-10",
      end: "2027-02-12",
    });
    expect(moveDateValue({ start: "2027-02-01T09:30", end: null }, "2027-02-05")).toEqual({
      start: "2027-02-05T09:30",
      end: null,
    });
    expect(moveDateValue(null, "2027-02-05")).toEqual({ start: "2027-02-05", end: null });
    expect(daysBetween("2027-02-01", "2027-03-01")).toBe(28);
  });
});
