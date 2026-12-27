import { expect, test, type Page } from "@playwright/test";
import { mockBackend, seedAuth } from "./helpers";
import { LATEST_VERSION } from "../src/data/changes";

/**
 * One smoke path per money-critical flow: import, expense creation, budget
 * setup and inviting a family member. Every request is answered by a route
 * handler, so the specs never read or write production data.
 */

const CATEGORIES = [
  { id: 1, name: "Supermercado", color: "#3584e4", keywords: "" },
  { id: 2, name: "Transporte", color: "#33d17a", keywords: "" },
];

const EMPTY_BUDGET_OVERVIEW = {
  month: "2026-12",
  currency: "ARS",
  has_plan: false,
  editable: true,
  cutoff_month: null,
  fx_rate: null,
  fx_rate_date: null,
  fx_rate_source: null,
  totals: {
    expense_budget: 0,
    expense_spent: 0,
    expense_percentage: 0,
    expense_remaining: 0,
  },
  groups: [
    {
      name: "necesidades",
      display_name: "Necesidades",
      amount: 0,
      percentage: 0,
      spent: 0,
      status: "no_budget",
      budgeted_categories: 0,
      unassigned: 0,
    },
    {
      name: "gustos",
      display_name: "Gustos",
      amount: 0,
      percentage: 0,
      spent: 0,
      status: "no_budget",
      budgeted_categories: 0,
      unassigned: 0,
    },
    {
      name: "ahorro",
      display_name: "Ahorro",
      amount: 0,
      percentage: 0,
      spent: 0,
      status: "no_budget",
      budgeted_categories: 0,
      unassigned: 0,
    },
  ],
  savings: {
    target: 0,
    assigned: 0,
    percentage: 0,
    remaining: 0,
    met: false,
    ahorro_inversion: { assigned: 0, accumulated: 0 },
    adelantos: { assigned: 0, accumulated: 0 },
    accumulated: 0,
    cutoff_month: null,
    manual_assignments: [],
    prepayments: [],
  },
  categories: [],
  trend_6m: [],
};

const FILLED_BUDGET_OVERVIEW = {
  ...EMPTY_BUDGET_OVERVIEW,
  has_plan: true,
  cutoff_month: "2026-12",
  totals: {
    expense_budget: 800_000,
    expense_spent: 0,
    expense_percentage: 0,
    expense_remaining: 800_000,
  },
  groups: [
    {
      name: "necesidades",
      display_name: "Necesidades",
      amount: 500_000,
      percentage: 55.6,
      spent: 0,
      status: "ok",
      budgeted_categories: 0,
      unassigned: 500_000,
    },
    {
      name: "gustos",
      display_name: "Gustos",
      amount: 300_000,
      percentage: 33.3,
      spent: 0,
      status: "ok",
      budgeted_categories: 0,
      unassigned: 300_000,
    },
    {
      name: "ahorro",
      display_name: "Ahorro",
      amount: 100_000,
      percentage: 11.1,
      spent: 0,
      status: "ok",
      budgeted_categories: 0,
      unassigned: 0,
    },
  ],
  savings: {
    target: 100_000,
    assigned: 0,
    percentage: 0,
    remaining: 100_000,
    met: false,
    ahorro_inversion: { assigned: 0, accumulated: 0 },
    adelantos: { assigned: 0, accumulated: 0 },
    accumulated: 0,
    cutoff_month: "2026-12",
    manual_assignments: [],
    prepayments: [],
  },
};

async function openApp(page: Page, path: string, overrides: Record<string, unknown> = {}) {
  await seedAuth(page, { whatsNewDismissedVersion: LATEST_VERSION });
  await mockBackend(page, overrides);
  await page.goto(path);
}

test.describe("critical flows smoke", { tag: "@smoke" }, () => {
  test("import: upload a file, review the preview and confirm it", async ({ page, isMobile }) => {
    test.skip(isMobile === true, "the import entry lives in the desktop sidebar");

    const preview = {
      filename: "resumen.pdf",
      status: "READY_PREVIEW",
      created_at: "2026-11-20T10:00:00Z",
      completed_at: null,
      error_message: null,
      preview_data: {
        rows: [
          {
            date: "10-11-2026",
            description: "Supermercado Coto",
            amount: 15_000,
            currency: "ARS",
            card_header: "",
            transaction_id: null,
            installment_number: null,
            installment_total: null,
            installment_group_id: null,
            suggested_category: "Supermercado",
            is_duplicate: false,
          },
        ],
        raw_count: 1,
        summary: {
          card_type: "crédito",
          bank: "Banco Test",
          closing_date: null,
          due_date: null,
          total_ars: 15_000,
          total_usd: null,
          future_charges_ars: null,
        },
        has_missing_data: false,
        detected_cards: [],
      },
    };

    let uploadBody = "";
    let confirmed = false;

    await openApp(page, "/", { "/categories": CATEGORIES, "/tags": [] });
    await page.route(/\/api\/import-jobs$/, async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      uploadBody = route.request().postDataBuffer()?.toString("utf8") ?? "";
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ...preview, status: "PROCESSING" }),
      });
    });
    await page.route(/\/api\/import-jobs\/7$/, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ...preview, id: 7 }),
      }),
    );
    await page.route(/\/api\/import-jobs\/7\/confirm$/, async (route) => {
      confirmed = true;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ imported: 1, scheduled: 0, skipped: 0 }),
      });
    });

    await page.locator('[data-tour="sidebar-import"]').click();
    await page
      .locator('input[type="file"]')
      .first()
      .setInputFiles({
        name: "resumen.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("%PDF-1.4 e2e"),
      });

    await expect.poll(() => uploadBody).toContain('filename="resumen.pdf"');
    await expect(page.getByText(/resumen\.pdf/).first()).toBeVisible();

    await page.goto("/import-jobs/7");
    await expect(page.getByText("Supermercado Coto")).toBeVisible();
    await page.getByRole("main").getByRole("button", { name: "Importar", exact: true }).click();

    await expect(page.getByText("Importación completada")).toBeVisible();
    await expect(page.getByText("Importados")).toBeVisible();
    expect(confirmed).toBe(true);

    await page.getByRole("button", { name: "Ver gastos" }).click();
    await expect(page).toHaveURL(/\/$/);
  });

  test("expense: create one from the modal and send it to the API", async ({ page, isMobile }) => {
    let created: Record<string, unknown> | null = null;

    await openApp(page, "/expenses", {
      "/categories": CATEGORIES,
      "/tags": [],
      "/expenses/stats": { total: 0, count: 0, avg: 0, last_used: null },
    });
    await page.route(/\/api\/expenses$/, async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      created = route.request().postDataJSON();
      await route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({ id: 99, ...created }),
      });
    });

    if (isMobile) {
      // The compact mobile header leaves Nuevo gasto inside the speed dial.
      await page.getByRole("button", { name: "Abrir menú de acciones" }).click();
    }
    await page.getByRole("button", { name: "Nuevo gasto" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Nuevo gasto" });
    await expect(dialog).toBeVisible();

    await dialog.getByLabel("Monto").fill("4321");
    await dialog.getByPlaceholder("Ej: Supermercado Coto").fill("Supermercado Coto");
    await dialog.getByRole("button", { name: "Guardar", exact: true }).click();

    await expect(dialog).toBeHidden();
    expect(created).toMatchObject({
      amount: 4321,
      currency: "ARS",
      description: "Supermercado Coto",
    });
  });

  test("budget: arm the monthly plan from the empty state", async ({ page }) => {
    let saved = false;
    let planBody: Record<string, unknown> | null = null;

    await openApp(page, "/budget", {
      "/budgets/overview": EMPTY_BUDGET_OVERVIEW,
      "/budgets/events": [],
      "/budgets/suggest": { suggestions: [] },
      "/categories": CATEGORIES,
    });
    await page.route(/\/api\/budgets\/overview(\?.*)?$/, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(saved ? FILLED_BUDGET_OVERVIEW : EMPTY_BUDGET_OVERVIEW),
      }),
    );
    await page.route(/\/api\/budgets\/plan$/, async (route) => {
      if (route.request().method() !== "PUT") return route.fallback();
      planBody = route.request().postDataJSON();
      saved = true;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(FILLED_BUDGET_OVERVIEW),
      });
    });

    await expect(page.getByText("Armá el plan del mes")).toBeVisible();
    await page.getByRole("button", { name: "Armar plan del mes" }).click();
    const dialog = page.getByRole("dialog", { name: "Editar plan" });
    await expect(dialog).toBeVisible();

    await dialog.getByLabel("Necesidades", { exact: true }).fill("500000");
    await dialog.getByLabel("Gustos", { exact: true }).fill("300000");
    await dialog.getByLabel("Ahorro · 20%", { exact: true }).fill("100000");
    await dialog.getByRole("button", { name: "Guardar", exact: true }).click();

    await expect.poll(() => planBody).not.toBeNull();
    expect(planBody).toMatchObject({
      groups: { necesidades: 500_000, gustos: 300_000, ahorro: 100_000 },
    });
    await expect(dialog).toBeHidden();
    await expect(page.getByText("Gastos del mes", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Ahorro · 20%" })).toBeVisible();
  });

  test("group: invite a family member with their code", async ({ page }) => {
    let invitation: Record<string, unknown> | null = null;

    await openApp(page, "/");
    await page.route("**/api/groups/invite", async (route) => {
      invitation = route.request().postDataJSON();
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true }),
      });
    });

    await page
      .locator(
        'button[aria-label="Mi cuenta"]:visible, button[data-tour="sidebar-account"]:visible',
      )
      .first()
      .click();

    await expect(page.getByRole("heading", { name: "Mi cuenta" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Grupo Familiar" })).toBeVisible();
    await page.getByPlaceholder("Código de invitación", { exact: true }).fill("FAM-1234");
    await page.getByRole("button", { name: "Crear grupo e invitar" }).click();

    await expect(page.getByText("Invitación enviada")).toBeVisible();
    expect(invitation).toEqual({ invite_code: "FAM-1234" });
  });
});
