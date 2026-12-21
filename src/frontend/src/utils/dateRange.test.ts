import { describe, it, expect } from "vitest";
import { presetRange, toISODate } from "./dateRange";

describe("date ranges with Date inputs", () => {
  it("1m is the current calendar month up to today", () => {
    expect(presetRange("1m", new Date(2026, 9, 15))).toEqual({
      from: "2026-10-01",
      to: "2026-10-15",
    });
  });

  it("3m starts at the first day two months back", () => {
    expect(presetRange("3m", new Date(2026, 9, 31))).toEqual({
      from: "2026-08-01",
      to: "2026-10-31",
    });
  });

  it("12m crosses the year boundary", () => {
    expect(presetRange("12m", new Date(2026, 1, 10))).toEqual({
      from: "2025-03-01",
      to: "2026-02-10",
    });
  });

  it("formats a local date without shifting the day", () => {
    expect(toISODate(new Date(2026, 0, 1))).toBe("2026-01-01");
    expect(toISODate(new Date(2026, 11, 31))).toBe("2026-12-31");
  });
});
