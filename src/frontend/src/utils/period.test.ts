import { describe, it, expect, beforeEach } from "vitest";
import { PERIOD_MONTH_STORAGE_KEY, currentMonth, persistMonth, readStoredMonth } from "./period";

beforeEach(() => {
  sessionStorage.clear();
});

describe("period helpers with Date and storage", () => {
  it("formats the current month as YYYY-MM", () => {
    expect(currentMonth(new Date(2026, 0, 15))).toBe("2026-01");
    expect(currentMonth(new Date(2026, 11, 1))).toBe("2026-12");
  });

  it("restores the stored month and ignores junk", () => {
    persistMonth("2026-10");
    expect(sessionStorage.getItem(PERIOD_MONTH_STORAGE_KEY)).toBe("2026-10");
    expect(readStoredMonth()).toBe("2026-10");

    sessionStorage.setItem(PERIOD_MONTH_STORAGE_KEY, "not-a-month");
    expect(readStoredMonth()).toBeUndefined();

    persistMonth("junk");
    expect(sessionStorage.getItem(PERIOD_MONTH_STORAGE_KEY)).toBe("not-a-month");
  });
});
