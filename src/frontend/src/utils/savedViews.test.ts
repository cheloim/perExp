import { describe, it, expect, beforeEach } from "vitest";
import { SAVED_VIEWS_KEY, buildSavedView, persistSavedViews, readSavedViews } from "./savedViews";

beforeEach(() => {
  localStorage.clear();
});

describe("saved views storage", () => {
  it("returns an empty list when nothing was stored", () => {
    expect(readSavedViews()).toEqual([]);
  });

  it("ignores corrupt or foreign entries", () => {
    localStorage.setItem(SAVED_VIEWS_KEY, "not json");
    expect(readSavedViews()).toEqual([]);

    localStorage.setItem(
      SAVED_VIEWS_KEY,
      JSON.stringify([
        { id: 1, name: null },
        { name: "ok", params: "", createdAt: 1 },
      ]),
    );
    expect(readSavedViews()).toEqual([]);
  });

  it("round-trips what it persists", () => {
    const view = buildSavedView("Trimestre", "range=3m", 1000)!;
    persistSavedViews([view]);
    expect(readSavedViews()).toEqual([view]);
  });
});
