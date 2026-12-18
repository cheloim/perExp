import { describe, expect, it } from "vitest";
import { CHANGES, LATEST_VERSION, getVersion } from "./changes";

describe("release changelog", () => {
  it("keeps LATEST_VERSION in sync with the newest entry", () => {
    expect(LATEST_VERSION).toBe(CHANGES[0].version);
  });

  it("chains every version back to the one it replaced", () => {
    CHANGES.forEach((version, index) => {
      const older = CHANGES[index + 1];
      expect(version.previous).toBe(older?.version);
    });
  });

  it("does not repeat versions or feature titles", () => {
    expect(new Set(CHANGES.map((version) => version.version)).size).toBe(CHANGES.length);

    for (const version of CHANGES) {
      const titles = version.features.map((feature) => feature.title);
      expect(new Set(titles).size).toBe(titles.length);
    }
  });

  it("ships v1.6 with a summary and the six UX blocks", () => {
    const latest = getVersion("v1.6");

    expect(latest?.summary).toBeTruthy();
    expect(latest?.features).toHaveLength(6);
  });

  it("ships v1.7 with a summary and the seven UX blocks", () => {
    const latest = getVersion("v1.7");

    expect(latest?.summary).toBeTruthy();
    expect(latest?.features).toHaveLength(7);
  });

  it("ships v1.9 with the UI refresh and keeps the credits visible", () => {
    const latest = getVersion("v1.9");
    const credits = getVersion("v1.8");

    expect(latest?.summary).toContain("créditos");
    expect(latest?.features).toHaveLength(6);
    expect(latest?.features.some((feature) => feature.title.includes("Créditos"))).toBe(true);
    expect(credits?.features.some((feature) => feature.title.includes("Créditos"))).toBe(true);
  });

  it("ships v1.10 with the 1.9.x roundup, budget umbrella and loan deletion", () => {
    const latest = getVersion("v1.10");

    expect(latest?.previous).toBe("v1.9");
    expect(latest?.summary).toContain("1.9.x");
    expect(latest?.summary).toContain("paraguas 20%");
    expect(latest?.features).toHaveLength(6);
    expect(latest?.features.some((feature) => feature.title.includes("Presupuesto"))).toBe(true);
    expect(
      latest?.features.some((feature) => feature.description.includes("eliminar un crédito")),
    ).toBe(true);
    expect(latest?.features.some((feature) => feature.title.includes("Reportes"))).toBe(true);
  });
});
