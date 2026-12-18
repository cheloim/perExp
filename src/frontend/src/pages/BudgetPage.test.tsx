import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import BudgetPage from "./BudgetPage";
import type { BudgetOverviewResponse } from "../types";

const h = vi.hoisted(() => ({
  getBudgetOverview: vi.fn(),
  getBudgetEvents: vi.fn(),
  getBudgetSuggestions: vi.fn(),
  getCategories: vi.fn(),
  updateBudgetPlan: vi.fn(),
  createSavingsAssignment: vi.fn(),
  updateSavingsAssignment: vi.fn(),
  deleteSavingsAssignment: vi.fn(),
  getExpenses: vi.fn(),
  getBudgets: vi.fn(),
  createBudgetEvent: vi.fn(),
  deleteBudgetEvent: vi.fn(),
  getEventExpenses: vi.fn(),
  linkExpensesToEvent: vi.fn(),
}));

vi.mock("../api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/client")>();
  return {
    ...actual,
    getBudgetOverview: h.getBudgetOverview,
    getBudgetEvents: h.getBudgetEvents,
    getBudgetSuggestions: h.getBudgetSuggestions,
    getCategories: h.getCategories,
    updateBudgetPlan: h.updateBudgetPlan,
    createSavingsAssignment: h.createSavingsAssignment,
    updateSavingsAssignment: h.updateSavingsAssignment,
    deleteSavingsAssignment: h.deleteSavingsAssignment,
    getExpenses: h.getExpenses,
    getBudgets: h.getBudgets,
    createBudgetEvent: h.createBudgetEvent,
    deleteBudgetEvent: h.deleteBudgetEvent,
    getEventExpenses: h.getEventExpenses,
    linkExpensesToEvent: h.linkExpensesToEvent,
  };
});

const CATEGORIES = {
  supermercado: {
    category_id: 1,
    category_name: "Supermercado",
    category_color: "#3584e4",
    budget_group: "necesidades",
    currency: "ARS",
    budget_amount: 60_000,
    spent_amount: 57_000,
    avg_monthly: 55_000,
    months_with_data: 3,
    percentage: 0.95,
    status: "warning" as const,
    has_budget: true,
    children: [],
  },
  salidas: {
    category_id: 2,
    category_name: "Salidas",
    category_color: "#e01b24",
    budget_group: "gustos",
    currency: "ARS",
    budget_amount: 30_000,
    spent_amount: 33_000,
    avg_monthly: 28_000,
    months_with_data: 3,
    percentage: 1.1,
    status: "exceeded" as const,
    has_budget: true,
    children: [],
  },
  transporte: {
    category_id: 3,
    category_name: "Transporte",
    category_color: "#33d17a",
    budget_group: "necesidades",
    currency: "ARS",
    budget_amount: 0,
    spent_amount: 0,
    avg_monthly: 20_000,
    months_with_data: 2,
    percentage: 0,
    status: "no_budget" as const,
    has_budget: false,
    children: [],
  },
};

function makeOverview(overrides: Partial<BudgetOverviewResponse> = {}): BudgetOverviewResponse {
  const base: BudgetOverviewResponse = {
    month: "2026-12",
    currency: "ARS",
    has_plan: true,
    editable: true,
    cutoff_month: "2026-06",
    fx_rate: null,
    fx_rate_date: null,
    fx_rate_source: null,
    totals: {
      expense_budget: 160_000,
      expense_spent: 90_000,
      expense_percentage: 0.5625,
      expense_remaining: 70_000,
    },
    groups: [
      {
        name: "necesidades",
        display_name: "Necesidades",
        amount: 100_000,
        percentage: 50,
        spent: 57_000,
        status: "ok",
        budgeted_categories: 60_000,
        unassigned: 40_000,
      },
      {
        name: "gustos",
        display_name: "Gustos",
        amount: 60_000,
        percentage: 30,
        spent: 33_000,
        status: "ok",
        budgeted_categories: 30_000,
        unassigned: 30_000,
      },
      {
        name: "ahorro",
        display_name: "Ahorro",
        amount: 40_000,
        percentage: 20,
        spent: 15_000,
        status: "ok",
        budgeted_categories: 0,
        unassigned: 0,
      },
    ],
    savings: {
      target: 40_000,
      assigned: 15_000,
      percentage: 37.5,
      remaining: 25_000,
      met: false,
      ahorro_inversion: { assigned: 10_000, accumulated: 50_000 },
      adelantos: { assigned: 5_000, accumulated: 12_000 },
      accumulated: 62_000,
      cutoff_month: "2026-06",
      manual_assignments: [
        {
          id: 1,
          date: "2026-12-05",
          amount: 10_000,
          currency: "ARS",
          label: "ahorro",
          note: "Fondo",
        },
      ],
      prepayments: [
        { id: 2, loan_id: 9, date: "2026-12-10", amount: 5_000, loan_label: "Préstamo auto" },
      ],
    },
    categories: [CATEGORIES.supermercado, CATEGORIES.salidas, CATEGORIES.transporte],
    trend_6m: [],
  };
  return { ...base, ...overrides };
}

function emptyOverview(): BudgetOverviewResponse {
  return makeOverview({
    has_plan: false,
    editable: true,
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
    categories: [CATEGORIES.transporte],
  });
}

const SUGGESTIONS = [
  {
    category_id: 3,
    category_name: "Transporte",
    category_color: "#33d17a",
    avg_monthly: 20_000,
    months_with_data: 2,
    suggested: 18_000,
    currency: "ARS",
    has_budget: false,
    current_budget: 0,
  },
];

const CATALOG = [
  { id: 1, name: "Supermercado", color: "#3584e4", keywords: "", budget_group: "necesidades" },
  { id: 2, name: "Salidas", color: "#e01b24", keywords: "", budget_group: "gustos" },
  { id: 3, name: "Transporte", color: "#33d17a", keywords: "", budget_group: "necesidades" },
  { id: 4, name: "Cine", color: "#9141ac", keywords: "", budget_group: "gustos" },
];

const EXPENSES = [
  {
    id: 99,
    date: "2026-12-03",
    description: "Compra semanal",
    amount: 15_000,
    currency: "ARS",
  },
];

function renderPage(month = "2026-12") {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/budget?month=${month}`]}>
        <BudgetPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  const overview = makeOverview();
  h.getBudgetOverview.mockResolvedValue(overview);
  h.getBudgetEvents.mockResolvedValue([]);
  h.getBudgetSuggestions.mockResolvedValue({ suggestions: SUGGESTIONS });
  h.getCategories.mockResolvedValue(CATALOG);
  h.updateBudgetPlan.mockResolvedValue(overview);
  h.createSavingsAssignment.mockResolvedValue({
    id: 10,
    date: "2026-12-17",
    amount: 5_000,
    currency: "ARS",
    label: "inversion",
    note: "Extra",
  });
  h.updateSavingsAssignment.mockResolvedValue({
    id: 1,
    date: "2026-12-05",
    amount: 12_000,
    currency: "ARS",
    label: "ahorro",
    note: "Fondo",
  });
  h.deleteSavingsAssignment.mockResolvedValue({ ok: true });
  h.getExpenses.mockResolvedValue(EXPENSES);
  h.getBudgets.mockResolvedValue([]);
  h.createBudgetEvent.mockResolvedValue({});
  h.deleteBudgetEvent.mockResolvedValue({});
  h.getEventExpenses.mockResolvedValue([]);
  h.linkExpensesToEvent.mockResolvedValue({});
});

describe("BudgetPage monthly plan overview", () => {
  it("renders three summary metrics, the three group cards and clean category tabs", async () => {
    renderPage();

    await screen.findByRole("heading", { name: "Presupuesto", level: 1 });
    const summary = screen.getByRole("region", { name: "Resumen del presupuesto" });
    for (const label of ["Gastos del mes", "20% asignado", "20% acumulado"]) {
      expect(within(summary).getByText(label)).toBeInTheDocument();
    }
    expect(screen.queryByText("Promedio diario")).not.toBeInTheDocument();
    expect(screen.queryByText("Presupuesto vs gasto")).not.toBeInTheDocument();

    const groups = screen.getByRole("region", { name: "Grupos del presupuesto" });
    for (const heading of ["Necesidades", "Gustos", "Ahorro · 20%"]) {
      expect(within(groups).getByRole("heading", { name: heading })).toBeInTheDocument();
    }
    expect(within(groups).getByText("Ahorro/Inversión")).toBeInTheDocument();
    expect(within(groups).getByText("Adelantos")).toBeInTheDocument();
    expect(within(groups).getByText(/\$ 62\.000,00/)).toBeInTheDocument();
    expect(within(groups).getByRole("button", { name: "Ver detalle del 20%" })).toBeInTheDocument();

    const tabs = screen.getByRole("tablist", { name: "Categorías por grupo" });
    expect(within(tabs).getByRole("tab", { name: "Necesidades" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByRole("button", { name: "Ver detalle de Supermercado" })).toBeInTheDocument();
    expect(screen.queryByText(/prom/i)).not.toBeInTheDocument();

    fireEvent.click(within(tabs).getByRole("tab", { name: "Gustos" }));
    expect(screen.getByRole("button", { name: "Ver detalle de Salidas" })).toBeInTheDocument();

    fireEvent.click(within(tabs).getByRole("tab", { name: "Sin presupuesto" }));
    expect(screen.getByRole("button", { name: "Ver detalle de Transporte" })).toBeInTheDocument();
  });

  it("validates the envelope live in quick edit and bumps the envelope in the same PUT", async () => {
    renderPage();

    fireEvent.click(
      await screen.findByRole("button", { name: "Editar presupuesto de Supermercado" }),
    );
    const input = screen.getByLabelText("Límite mensual de Supermercado");
    fireEvent.change(input, { target: { value: "120000" } });

    expect(await screen.findByText(/Te pasaste/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Subir sobre y guardar" }));

    await waitFor(() => expect(h.updateBudgetPlan).toHaveBeenCalledTimes(1));
    expect(h.updateBudgetPlan).toHaveBeenCalledWith({
      month: "2026-12",
      groups: { necesidades: 120_000 },
      categories: [{ category_id: 1, group_name: "necesidades", amount: 120_000 }],
    });
  });

  it("saves a quick edit inside the envelope without bumping the group", async () => {
    renderPage();

    await screen.findByRole("heading", { name: "Presupuesto", level: 1 });
    fireEvent.click(
      within(screen.getByRole("tablist", { name: "Categorías por grupo" })).getByRole("tab", {
        name: "Gustos",
      }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Editar presupuesto de Salidas" }));
    const input = await screen.findByLabelText("Límite mensual de Salidas");
    fireEvent.change(input, { target: { value: "25000" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(h.updateBudgetPlan).toHaveBeenCalledTimes(1));
    expect(h.updateBudgetPlan).toHaveBeenCalledWith({
      month: "2026-12",
      categories: [{ category_id: 2, group_name: "gustos", amount: 25_000 }],
    });
  });
});

describe("BudgetPage plan editor", () => {
  it("blocks saving on envelope overflow, offers bumping and persists one PUT", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Editar plan" }));
    let dialog = await screen.findByRole("dialog", { name: "Editar plan" });

    expect(within(dialog).getByLabelText("Necesidades")).toHaveValue("100.000,00");
    expect(within(dialog).getByLabelText("Gustos")).toHaveValue("60.000,00");
    expect(within(dialog).getByLabelText("Ahorro · 20%")).toHaveValue("40.000,00");
    expect(within(dialog).getAllByText("50.0% del total").length).toBe(1);

    fireEvent.change(within(dialog).getByLabelText("Necesidades"), {
      target: { value: "50000" },
    });
    expect(within(dialog).getByText(/Te pasaste/)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Guardar" })).toBeDisabled();

    // Cancel never persists.
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    expect(h.updateBudgetPlan).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog", { name: "Editar plan" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Editar plan" }));
    dialog = await screen.findByRole("dialog", { name: "Editar plan" });
    fireEvent.change(within(dialog).getByLabelText("Necesidades"), {
      target: { value: "50000" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: /Subir sobre a/ }));
    expect(within(dialog).queryByText(/Te pasaste/)).not.toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Guardar" })).not.toBeDisabled();

    fireEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(h.updateBudgetPlan).toHaveBeenCalledTimes(1));
    expect(h.updateBudgetPlan).toHaveBeenCalledWith(
      expect.objectContaining({
        month: "2026-12",
        groups: { necesidades: 60_000, gustos: 60_000, ahorro: 40_000 },
      }),
    );
  });

  it("adds a category budget and removes it in the plan editor", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Editar plan" }));
    const dialog = await screen.findByRole("dialog", { name: "Editar plan" });

    fireEvent.click(within(dialog).getByRole("button", { name: "Agregar categoría a Gustos" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Agregar Cine" }));
    const cine = within(dialog).getByLabelText("Monto de Cine");
    fireEvent.change(cine, { target: { value: "5000" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Quitar presupuesto de Cine" }));
    expect(within(dialog).queryByLabelText("Monto de Cine")).not.toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(h.updateBudgetPlan).toHaveBeenCalledTimes(1));
    const payload = h.updateBudgetPlan.mock.calls[0][0];
    expect(payload.categories).not.toContainEqual(
      expect.objectContaining({ category_id: 4, amount: 5_000 }),
    );
  });
});

describe("BudgetPage 20% savings panel", () => {
  it("shows breakdown, prepayments with credits link, and registers a manual assignment", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Ver detalle del 20%" }));
    const panel = await screen.findByRole("dialog", { name: "Ahorro · 20%" });

    expect(within(panel).getByText("Ahorro/Inversión")).toBeInTheDocument();
    expect(within(panel).getByText("Adelantos")).toBeInTheDocument();
    expect(within(panel).getByText(/Fondo/)).toBeInTheDocument();
    expect(within(panel).getByText("Préstamo auto")).toBeInTheDocument();
    expect(within(panel).getByRole("link", { name: "Ir a Créditos" })).toHaveAttribute(
      "href",
      "/loans",
    );

    fireEvent.click(within(panel).getByRole("button", { name: "Registrar" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Registrar ahorro o inversión",
    });
    const dateInput = within(dialog).getByLabelText(/^Fecha/);
    expect((dateInput as HTMLInputElement).value).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);

    fireEvent.change(within(dialog).getByLabelText(/^Monto/), { target: { value: "5000" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Etiqueta" }));
    fireEvent.click(await screen.findByRole("button", { name: "Inversión" }));
    fireEvent.change(within(dialog).getByLabelText("Nota"), { target: { value: "Extra" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(h.createSavingsAssignment).toHaveBeenCalledTimes(1));
    expect(h.createSavingsAssignment).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 5_000, label: "inversion", note: "Extra" }),
    );
    expect(h.createSavingsAssignment.mock.calls[0][0].date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("edits and deletes a manual assignment", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Ver detalle del 20%" }));
    const panel = await screen.findByRole("dialog", { name: "Ahorro · 20%" });

    fireEvent.click(
      within(panel).getByRole("button", { name: "Editar asignación del 2026-12-05" }),
    );
    const dialog = await screen.findByRole("dialog", { name: "Editar asignación" });
    expect(within(dialog).getByLabelText(/^Monto/)).toHaveValue("10.000,00");
    fireEvent.change(within(dialog).getByLabelText(/^Monto/), { target: { value: "12000" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(h.updateSavingsAssignment).toHaveBeenCalledTimes(1));
    expect(h.updateSavingsAssignment).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ amount: 12_000, label: "ahorro", note: "Fondo" }),
    );

    fireEvent.click(
      within(panel).getByRole("button", { name: "Eliminar asignación del 2026-12-05" }),
    );
    const confirm = await screen.findByRole("dialog", { name: "Eliminar asignación" });
    fireEvent.click(within(confirm).getByRole("button", { name: "Eliminar" }));
    await waitFor(() => expect(h.deleteSavingsAssignment).toHaveBeenCalledWith(1));
  });

  it("rejects an assignment date before the plan cutoff", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Ver detalle del 20%" }));
    const panel = await screen.findByRole("dialog", { name: "Ahorro · 20%" });
    fireEvent.click(within(panel).getByRole("button", { name: "Registrar" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Registrar ahorro o inversión",
    });

    fireEvent.change(within(dialog).getByLabelText(/^Fecha/), {
      target: { value: "01/05/2026" },
    });
    fireEvent.change(within(dialog).getByLabelText(/^Monto/), { target: { value: "3000" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));

    expect(await within(dialog).findByText(/inicio del plan/)).toBeInTheDocument();
    expect(h.createSavingsAssignment).not.toHaveBeenCalled();
  });
});

describe("BudgetPage empty state and frozen months", () => {
  it("opens the plan editor from the empty state with zero envelopes and category suggestions", async () => {
    h.getBudgetOverview.mockResolvedValue(emptyOverview());
    renderPage();

    expect(await screen.findByText("Armá el plan del mes")).toBeInTheDocument();
    expect(screen.queryByText(/ingreso/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Armar plan del mes" }));
    const dialog = await screen.findByRole("dialog", { name: "Editar plan" });

    expect(within(dialog).getByLabelText("Necesidades")).toHaveValue("");
    expect(within(dialog).getByLabelText("Gustos")).toHaveValue("");
    expect(within(dialog).getByLabelText("Ahorro · 20%")).toHaveValue("");
    expect(within(dialog).getByLabelText("Monto de Transporte")).toHaveValue("18.000,00");
    expect(within(dialog).getByText(/Te pasaste/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog", { name: "Editar plan" })).not.toBeInTheDocument();
  });

  it("keeps past months read-only for plan and categories while allowing savings assignments", async () => {
    h.getBudgetOverview.mockResolvedValue(makeOverview({ month: "2026-11", editable: false }));
    renderPage("2026-11");

    expect(await screen.findByText(/Mes de solo lectura/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Editar plan" })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Editar presupuesto de Supermercado" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Editar monto de Necesidades/ }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Ver detalle de Supermercado" }));
    const panel = await screen.findByRole("dialog", { name: "Supermercado" });
    expect(within(panel).getByText("Mes cerrado: solo lectura")).toBeInTheDocument();
    expect(within(panel).queryByLabelText("Límite mensual")).not.toBeInTheDocument();
    expect(
      within(panel).queryByRole("button", { name: "Eliminar presupuesto" }),
    ).not.toBeInTheDocument();
    fireEvent.click(within(panel).getByRole("button", { name: "Cerrar panel de categoría" }));

    fireEvent.click(screen.getByRole("button", { name: "Ver detalle del 20%" }));
    const savingsPanel = await screen.findByRole("dialog", { name: "Ahorro · 20%" });
    fireEvent.click(within(savingsPanel).getByRole("button", { name: "Registrar" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Registrar ahorro o inversión",
    });
    fireEvent.change(within(dialog).getByLabelText(/^Monto/), { target: { value: "3000" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(h.createSavingsAssignment).toHaveBeenCalledTimes(1));
  });
});

describe("BudgetPage category panel", () => {
  it("shows expenses, average and evidence, and saves alert levels and group", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Ver detalle de Supermercado" }));
    const panel = await screen.findByRole("dialog", { name: "Supermercado" });

    expect(await within(panel).findByText("Compra semanal")).toBeInTheDocument();
    expect(h.getExpenses).toHaveBeenCalledWith({ category_ids: "1", month: "2026-12" });
    expect(within(panel).getByText("Promedio mensual")).toBeInTheDocument();
    expect(within(panel).getByText("Meses con datos")).toBeInTheDocument();

    const levels = within(panel).getByLabelText("Niveles de alerta (% del límite)");
    expect(levels).toHaveValue("75, 90, 100");
    fireEvent.change(levels, { target: { value: "80, 95" } });
    fireEvent.change(within(panel).getByLabelText("Límite mensual"), {
      target: { value: "20000" },
    });

    fireEvent.click(within(panel).getByRole("button", { name: "Grupo" }));
    fireEvent.click(await screen.findByRole("button", { name: "Gustos" }));
    fireEvent.click(within(panel).getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(h.updateBudgetPlan).toHaveBeenCalledTimes(1));
    expect(h.updateBudgetPlan).toHaveBeenCalledWith({
      month: "2026-12",
      categories: [
        {
          category_id: 1,
          group_name: "gustos",
          amount: 20_000,
          alert_thresholds: [0.8, 0.95],
        },
      ],
    });
  });

  it("keeps the selected snapshot's alert levels when they are not edited", async () => {
    h.getBudgetOverview.mockResolvedValue(
      makeOverview({
        categories: [
          { ...CATEGORIES.supermercado, alert_thresholds: [0.7, 0.9] },
          CATEGORIES.salidas,
          CATEGORIES.transporte,
        ],
      }),
    );
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Ver detalle de Supermercado" }));
    const panel = await screen.findByRole("dialog", { name: "Supermercado" });

    expect(within(panel).getByLabelText("Niveles de alerta (% del límite)")).toHaveValue("70, 90");
    fireEvent.click(within(panel).getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(h.updateBudgetPlan).toHaveBeenCalledTimes(1));
    expect(h.updateBudgetPlan).toHaveBeenCalledWith({
      month: "2026-12",
      categories: [
        {
          category_id: 1,
          group_name: "necesidades",
          amount: 60_000,
        },
      ],
    });
  });

  it("deletes a category budget with confirmation", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Ver detalle de Supermercado" }));
    const panel = await screen.findByRole("dialog", { name: "Supermercado" });

    fireEvent.click(within(panel).getByRole("button", { name: "Eliminar presupuesto" }));
    const confirm = await screen.findByRole("dialog", { name: "Eliminar presupuesto" });
    fireEvent.click(within(confirm).getByRole("button", { name: "Eliminar" }));

    await waitFor(() => expect(h.updateBudgetPlan).toHaveBeenCalledTimes(1));
    expect(h.updateBudgetPlan).toHaveBeenCalledWith({
      month: "2026-12",
      categories: [{ category_id: 1, amount: null }],
    });
  });
});
