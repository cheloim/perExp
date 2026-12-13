import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import BudgetPage from "./BudgetPage";

const h = vi.hoisted(() => ({
  getBudgetSummary: vi.fn(),
  getBudgetGroups: vi.fn(),
  getBudgetEvents: vi.fn(),
  getBudgetConfig: vi.fn(),
  getBudgetSuggestions: vi.fn(),
  getBudgets: vi.fn(),
  getCategories: vi.fn(),
}));

vi.mock("../api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/client")>();
  return {
    ...actual,
    getBudgetSummary: h.getBudgetSummary,
    getBudgetGroups: h.getBudgetGroups,
    getBudgetEvents: h.getBudgetEvents,
    getBudgetConfig: h.getBudgetConfig,
    getBudgetSuggestions: h.getBudgetSuggestions,
    getBudgets: h.getBudgets,
    getCategories: h.getCategories,
  };
});

const SUMMARY = {
  month: "2026-12",
  currency: "ARS",
  fx_rate: null,
  fx_rate_date: null,
  fx_rate_source: null,
  total_budget: 100_000,
  total_spent: 95_000,
  total_percentage: 0.95,
  categories: [
    {
      category_id: 1,
      category_name: "Hogar",
      category_color: "#3584e4",
      budget_group: "necesidades",
      budget_amount: 60_000,
      spent_amount: 57_000,
      avg_monthly: 55_000,
      months_with_data: 3,
      percentage: 0.95,
      status: "warning",
      has_budget: true,
      children: [
        {
          category_id: 11,
          category_name: "Supermercado",
          category_color: "#3584e4",
          budget_group: "necesidades",
          budget_amount: 60_000,
          spent_amount: 57_000,
          avg_monthly: 55_000,
          months_with_data: 3,
          percentage: 0.95,
          status: "warning",
          has_budget: true,
          children: [],
        },
      ],
    },
    {
      category_id: 2,
      category_name: "Salidas",
      category_color: "#e01b24",
      budget_group: "gustos",
      budget_amount: 30_000,
      spent_amount: 33_000,
      avg_monthly: 28_000,
      months_with_data: 3,
      percentage: 1.1,
      status: "exceeded",
      has_budget: true,
      children: [],
    },
    {
      category_id: 3,
      category_name: "Ahorro",
      category_color: "#2ec27e",
      budget_group: "ahorro",
      budget_amount: 10_000,
      spent_amount: 5_000,
      avg_monthly: 5_000,
      months_with_data: 3,
      percentage: 0.5,
      status: "ok",
      has_budget: true,
      children: [],
    },
  ],
  trend_6m: [],
};

const GROUPS = [
  {
    id: 1,
    name: "necesidades",
    display_name: "Necesidades",
    percentage: 50,
    amount: 60_000,
    currency: "ARS",
    spent: 57_000,
    committed: 60_000,
    available: 0,
    alert_thresholds: null,
    categories: [],
    is_active: true,
  },
  {
    id: 2,
    name: "gustos",
    display_name: "Gustos",
    percentage: 30,
    amount: 30_000,
    currency: "ARS",
    spent: 33_000,
    committed: 30_000,
    available: 0,
    alert_thresholds: null,
    categories: [],
    is_active: true,
  },
  {
    id: 3,
    name: "ahorro",
    display_name: "Ahorro",
    percentage: 20,
    amount: 10_000,
    currency: "ARS",
    spent: 5_000,
    committed: 10_000,
    available: 0,
    alert_thresholds: null,
    categories: [],
    is_active: true,
  },
];

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/budget"]}>
        <BudgetPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  h.getBudgetSummary.mockResolvedValue(SUMMARY);
  h.getBudgetGroups.mockResolvedValue(GROUPS);
  h.getBudgetEvents.mockResolvedValue([]);
  h.getBudgetConfig.mockResolvedValue({ ahorro_enabled: true });
  h.getBudgetSuggestions.mockResolvedValue({ suggestions: [] });
  h.getBudgets.mockResolvedValue([]);
  h.getCategories.mockResolvedValue([]);
});

describe("BudgetPage summary and comparison", () => {
  it("opens budget assignment from the primary action and keeps events in the overflow", async () => {
    renderPage();

    await screen.findByRole("heading", { name: "Presupuesto", level: 1 });
    fireEvent.click(screen.getByRole("button", { name: "Asignar presupuesto" }));
    expect(
      await screen.findByRole("dialog", { name: "Todo lo presupuestado" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar diálogo" }));

    fireEvent.click(screen.getByRole("button", { name: "Más acciones de presupuesto" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Nuevo evento" }));
    expect(
      await screen.findByRole("dialog", { name: "Nuevo evento temporal" }),
    ).toBeInTheDocument();
  });

  it("edits a category limit in place from the visible Editar button", async () => {
    renderPage();

    const edit = await screen.findByRole("button", {
      name: "Editar presupuesto de Supermercado",
    });
    fireEvent.click(edit);

    expect(screen.getByLabelText("Límite mensual de Supermercado")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByLabelText("Límite mensual de Supermercado")).not.toBeInTheDocument();
  });

  it("shows the four metrics and compares budget against spend per group", async () => {
    renderPage();

    expect(
      await screen.findByRole("heading", { name: "Presupuesto", level: 1 }),
    ).toBeInTheDocument();
    const summary = screen.getByRole("region", { name: "Resumen del presupuesto" });
    for (const label of ["Presupuestado", "Gastado", "Disponible", "Promedio diario"]) {
      expect(within(summary).getByText(label)).toBeInTheDocument();
    }

    const chart = screen.getByRole("article", { name: "Presupuesto vs gasto" });
    for (const label of ["Necesidades", "Alerta", "Excedido", "Bien"]) {
      expect(within(chart).getAllByText(label).length).toBeGreaterThan(0);
    }
  });
});
