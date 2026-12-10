import { describe, expect, it } from "vitest";
import type { Tag } from "../types";
import { matchPaymentTag } from "./paymentMethod";

const tag = (id: number, name: string, group_name = "cuenta"): Tag => ({
  id,
  name,
  color: "#000",
  group_name,
});

describe("matchPaymentTag", () => {
  it("matches a unique cuenta tag from the card hint", () => {
    const tags = [tag(1, "Galicia Visa Crédito"), tag(2, "Santander Mastercard")];

    expect(matchPaymentTag("Visa Galicia", tags)?.id).toBe(1);
  });

  it("prefers an exact name over a partial match", () => {
    const tags = [tag(1, "Visa"), tag(2, "Visa Galicia")];

    expect(matchPaymentTag("Visa", tags)?.id).toBe(1);
  });

  it("does not guess when two cuenta tags tie", () => {
    const tags = [tag(1, "Galicia Visa"), tag(2, "Santander Visa")];

    expect(matchPaymentTag("Visa", tags)).toBeNull();
  });

  it("ignores tags outside the cuenta group", () => {
    const tags = [tag(1, "Visa Galicia", "otros")];

    expect(matchPaymentTag("Visa Galicia", tags)).toBeNull();
  });

  it("drops masked card digits before matching", () => {
    const tags = [tag(1, "Visa Galicia Crédito")];

    expect(matchPaymentTag("Visa ****4521", tags)?.id).toBe(1);
  });

  it("returns null when the hint and tags do not overlap", () => {
    const tags = [tag(1, "Santander Mastercard")];

    expect(matchPaymentTag("Visa Galicia", tags)).toBeNull();
  });
});
