import { test, expect } from "@playwright/test";
import { mockBackend, seedAuth } from "./helpers";
import { LATEST_VERSION } from "../src/data/changes";

const SUMMARY = {
  total_amount: 456_789,
  total_expenses: 2,
  is_current_month: true,
  mtd_cutoff_day: 8,
  previous_mtd_total: 398_000,
  by_category: [
    {
      category_id: 1,
      category_name: "Supermercado",
      category_color: "#e01b24",
      total: 357_329.75,
      previous_total: 64_000,
      count: 4,
    },
    {
      category_id: 2,
      category_name: "Seguro",
      category_color: "#3584e4",
      total: 181_460.56,
      previous_total: 362_000,
      count: 2,
    },
  ],
};

const MOCKS = {
  "/dashboard/summary": SUMMARY,
  "/dashboard/scheduled-summary": { installments: [], manual: [] },
  "/dashboard/credit-card-pasivos": { total_pasivos: 0, count: 0, pasivos: [] },
  "/dashboard/tag-summary": [],
  "/dashboard/installments/monthly-load": [],
  "/dashboard/top-merchants": [],
  "/expenses/uncategorized-count": { count: 0 },
  "/dashboard/category-trend": {
    rows: [
      { month: "2026-11", Supermercado: 130_000, Seguro: 90_000 },
      { month: "2026-12", Supermercado: 180_000, Seguro: 120_000 },
    ],
    categories: [
      { name: "Supermercado", color: "#e01b24" },
      { name: "Seguro", color: "#3584e4" },
    ],
  },
};

async function expectCaptionHidden(page: import("@playwright/test").Page) {
  const caption = page.locator("table.sr-only caption").first();
  await expect(caption).toHaveCount(1);
  const box = await caption.evaluate((el) => {
    const rect = el.getBoundingClientRect();
    return { width: rect.width, height: rect.height, clip: getComputedStyle(el).clipPath };
  });
  expect(box.width).toBeLessThanOrEqual(2);
  expect(box.height).toBeLessThanOrEqual(2);
  expect(box.clip).not.toBe("none");
}

test.describe("chart captions", () => {
  test.beforeEach(async ({ page }) => {
    await seedAuth(page, { whatsNewDismissedVersion: LATEST_VERSION });
    await mockBackend(page, MOCKS);
  });

  test("keeps the Dashboard category caption visually hidden", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("Gastos por categoría").first()).toBeVisible({ timeout: 30_000 });
    await expectCaptionHidden(page);
  });

  test("keeps the Categories chart caption visually hidden", async ({ page }) => {
    await page.goto("/cat-dashboard");
    await expect(
      page.getByRole("heading", { name: "Análisis por categoría", exact: true }),
    ).toBeVisible({
      timeout: 30_000,
    });
    await expectCaptionHidden(page);
  });
});
