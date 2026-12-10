import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import CategoryDashboard from "./CategoryDashboard";
import type { DashboardSummary } from "../types";

const h = vi.hoisted(() => ({
  getDashboard: vi.fn(),
  getCategoryTrend: vi.fn(),
  getTopMerchants: vi.fn(),
  getMyGroup: vi.fn(),
}));

vi.mock("../api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/client")>();
  return {
    ...actual,
    getDashboard: h.getDashboard,
    getCategoryTrend: h.getCategoryTrend,
    getTopMerchants: h.getTopMerchants,
    getMyGroup: h.getMyGroup,
  };
});

const SUMMARY: DashboardSummary = {
  total_expenses: 2,
  total_amount: 1500,
  total_by_account: 0,
  by_category: [
    {
      category_id: 1,
      category_name: "Comida",
      category_color: "#ff0000",
      total: 1500,
      count: 2,
      previous_total: 0,
      previous_mtd_total: 0,
    },
  ],
  by_income: [],
  by_period: [],
  by_currency: [],
  by_card: [],
  recent_expenses: [],
  trend_data: { history: [], future_installments: {} },
};

const HIERARCHY: DashboardSummary = {
  ...SUMMARY,
  total_expenses: 4,
  total_amount: 1000,
  by_category: [
    {
      category_id: 1,
      category_name: "Supermercado",
      category_color: "#f87171",
      parent_id: 10,
      parent_name: "Alimentación",
      parent_color: "#ef4444",
      total: 600,
      count: 2,
      previous_total: 500,
      previous_mtd_total: 500,
    },
    {
      category_id: 2,
      category_name: "Restaurantes",
      category_color: "#fca5a5",
      parent_id: 10,
      parent_name: "Alimentación",
      parent_color: "#ef4444",
      total: 300,
      count: 1,
      previous_total: 200,
      previous_mtd_total: 200,
    },
    {
      category_id: 3,
      category_name: "Transporte",
      category_color: "#f97316",
      total: 100,
      count: 1,
      previous_total: 100,
      previous_mtd_total: 100,
    },
  ],
};

const TREND = {
  rows: [
    { month: "2026-10", Supermercado: 400, Restaurantes: 200, Transporte: 100 },
    { month: "2026-11", Supermercado: 600, Restaurantes: 300, Transporte: 100 },
  ],
  categories: [
    { name: "Supermercado", color: "#f87171" },
    { name: "Restaurantes", color: "#fca5a5" },
    { name: "Transporte", color: "#f97316" },
  ],
};

const MERCHANTS = [
  {
    description: "Coto",
    total_amount: 500,
    currency: "ARS",
    count: 2,
    category_name: "Supermercado",
    category_color: "#f87171",
  },
  {
    description: "YPF",
    total_amount: 100,
    currency: "ARS",
    count: 1,
    category_name: "Transporte",
    category_color: "#f97316",
  },
];

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/cat-dashboard?month=2026-11"]}>
        <CategoryDashboard />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return client;
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
});

describe("CategoryDashboard query states", () => {
  it("does not render zero KPIs while the summary is loading", () => {
    h.getMyGroup.mockResolvedValue(null);
    h.getDashboard.mockReturnValue(new Promise(() => {}));
    h.getCategoryTrend.mockResolvedValue({ rows: [], categories: [] });
    h.getTopMerchants.mockResolvedValue([]);

    renderPage();

    expect(screen.queryByText("$ 0,00")).not.toBeInTheDocument();
    expect(screen.queryByText("Transacciones")).not.toBeInTheDocument();
    expect(document.querySelector('[aria-busy="true"]')).toBeInTheDocument();
  });

  it("keeps the previous data and the other cards when a refetch fails", async () => {
    h.getMyGroup.mockResolvedValue(null);
    h.getDashboard.mockResolvedValueOnce(SUMMARY).mockRejectedValueOnce(new Error("network"));
    h.getCategoryTrend.mockResolvedValue({ rows: [], categories: [] });
    h.getTopMerchants.mockResolvedValue([]);

    const client = renderPage();

    expect((await screen.findAllByText("Comida")).length).toBeGreaterThan(0);

    await act(async () => {
      await client.refetchQueries({ queryKey: ["dashboard", "cat-dash"] });
    });

    expect(await screen.findByText("No pudimos actualizar las categorías.")).toBeInTheDocument();
    expect(screen.getAllByText("Comida").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
    expect(screen.getByText("Sin datos de tendencia")).toBeInTheDocument();
    expect(screen.getByText("Sin comercios")).toBeInTheDocument();
  });
});

describe("CategoryDashboard master-detail", () => {
  it("summarizes the month and drills into a child category", async () => {
    h.getMyGroup.mockResolvedValue(null);
    h.getDashboard.mockResolvedValue(HIERARCHY);
    h.getCategoryTrend.mockResolvedValue(TREND);
    h.getTopMerchants.mockResolvedValue(MERCHANTS);

    renderPage();

    const summary = await screen.findByRole("region", { name: "Resumen de categorías" });
    expect(summary).toHaveTextContent("Total del mes");
    expect(summary).toHaveTextContent("$ 1.000,00");
    expect(summary).toHaveTextContent("Promedio");
    expect(summary).toHaveTextContent("$ 250,00");
    expect(summary).toHaveTextContent("Mayor categoría");
    expect(summary).toHaveTextContent("Alimentación");
    expect(summary).toHaveTextContent("Variación");
    expect(summary).toHaveTextContent("↑ 25,0%");

    // The parent group is selected first and aggregates its children.
    expect(screen.getByRole("heading", { name: "Alimentación" })).toBeInTheDocument();
    expect(screen.getAllByText("$ 900,00").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Ver gastos" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Supermercado/ }));

    expect(screen.getByRole("heading", { name: "Supermercado" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Supermercado/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByText("Tendencia de Supermercado")).toBeInTheDocument();
    expect(screen.getByText("COTO")).toBeInTheDocument();
  });

  it("falls back to the first category when there is no selection", async () => {
    h.getMyGroup.mockResolvedValue(null);
    h.getDashboard.mockResolvedValue(HIERARCHY);
    h.getCategoryTrend.mockResolvedValue(TREND);
    h.getTopMerchants.mockResolvedValue(MERCHANTS);

    renderPage();

    expect(await screen.findByRole("heading", { name: "Alimentación" })).toBeInTheDocument();
    expect(screen.getByText("Tendencia de Alimentación")).toBeInTheDocument();
    expect(screen.getAllByText("$ 900,00").length).toBeGreaterThan(0);
  });
});
