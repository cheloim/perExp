import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen } from "@testing-library/react";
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

vi.mock("../components/CategoryTreemap", () => ({
  default: ({ categories }: { categories: unknown[] }) => (
    <div data-testid="treemap">{categories.length} categorías</div>
  ),
}));

vi.mock("../components/CategoryLegend", () => ({
  default: () => null,
}));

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

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <CategoryDashboard />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return client;
}

beforeEach(() => {
  vi.clearAllMocks();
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

  it("names the screen-reader table without adding a visible caption", async () => {
    h.getMyGroup.mockResolvedValue(null);
    h.getDashboard.mockResolvedValue(SUMMARY);
    h.getCategoryTrend.mockResolvedValue({ rows: [], categories: [] });
    h.getTopMerchants.mockResolvedValue([]);

    renderPage();

    expect(await screen.findByRole("table", { name: "Gastos por categoría" })).toBeInTheDocument();
    // Firefox paints a table's <caption> even when the table is clipped by
    // `sr-only`; the accessible name must come from aria-label instead.
    expect(screen.queryByText("Gastos por categoría")).not.toBeInTheDocument();
  });

  it("keeps the previous data and the other cards when a refetch fails", async () => {
    h.getMyGroup.mockResolvedValue(null);
    h.getDashboard.mockResolvedValueOnce(SUMMARY).mockRejectedValueOnce(new Error("network"));
    h.getCategoryTrend.mockResolvedValue({ rows: [], categories: [] });
    h.getTopMerchants.mockResolvedValue([]);

    const client = renderPage();

    expect(await screen.findByText("Comida")).toBeInTheDocument();

    await act(async () => {
      await client.refetchQueries({ queryKey: ["dashboard", "cat-dash"] });
    });

    expect(await screen.findByText("No pudimos actualizar las categorías.")).toBeInTheDocument();
    expect(screen.getByText("Comida")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
    expect(screen.getByText("Sin datos de tendencia")).toBeInTheDocument();
    expect(screen.getByText("Sin comercios")).toBeInTheDocument();
  });
});
