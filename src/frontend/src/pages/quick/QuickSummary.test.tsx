import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import QuickSummary from "./QuickSummary";
import type { DashboardSummary, Expense } from "../../types";

const h = vi.hoisted(() => ({
  getDashboard: vi.fn(),
  getTagSummary: vi.fn(),
  getExpenses: vi.fn(),
}));

vi.mock("../../api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api/client")>();
  return {
    ...actual,
    getDashboard: h.getDashboard,
    getTagSummary: h.getTagSummary,
    getExpenses: h.getExpenses,
  };
});

const SUMMARY: DashboardSummary = {
  total_expenses: 2,
  total_amount: 5000,
  total_by_account: 0,
  previous_total: 4000,
  previous_mtd_total: 4000,
  is_current_month: true,
  mtd_cutoff_day: 14,
  by_category: [
    {
      category_id: 1,
      category_name: "Comida",
      category_color: "#ff0000",
      total: 3000,
      count: 1,
      previous_total: 2000,
      previous_mtd_total: 2000,
    },
    {
      category_id: 2,
      category_name: "Transporte",
      category_color: "#00ff00",
      total: 2000,
      count: 1,
      previous_total: 2000,
      previous_mtd_total: 2000,
    },
  ],
  by_income: [],
  by_period: [],
  by_currency: [
    {
      currency: "ARS",
      total: 5000,
      count: 2,
      previous_total: 4000,
      previous_mtd_total: 4000,
    },
  ],
  by_card: [],
  recent_expenses: [],
  trend_data: { history: [], future_installments: {} },
};

const EXPENSE: Expense = {
  id: 1,
  date: "2026-12-13",
  description: "Farmacity",
  amount: 3200,
  currency: "ARS",
  category_id: 1,
  category_name: "Salud",
  category_color: "#ff0000",
  card: "",
  bank: "",
  person: "",
  notes: "",
  tags: [],
};

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <QuickSummary />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  h.getDashboard.mockResolvedValue(SUMMARY);
  h.getTagSummary.mockResolvedValue([]);
  h.getExpenses.mockResolvedValue([EXPENSE]);
});

describe("QuickSummary", () => {
  it("keeps the comparison and the transactions visible at the same time", async () => {
    renderPage();

    expect(await screen.findByText("Farmacity")).toBeInTheDocument();
    expect(screen.getByText("Comparativa por categoría")).toBeInTheDocument();
    expect(screen.getByText("Top categorías")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /vs\. mismo día/i })).not.toBeInTheDocument();
  });

  it("uses the ARS-equivalent total for the headline and shows the USD subline", async () => {
    h.getDashboard.mockResolvedValue({
      ...SUMMARY,
      total_amount: 6000,
      by_currency: [
        {
          currency: "ARS",
          total: 5000,
          count: 2,
          previous_total: 4000,
          previous_mtd_total: 4000,
        },
        {
          currency: "USD",
          total: 100,
          count: 1,
          previous_total: 0,
          previous_mtd_total: 0,
        },
      ],
    });

    renderPage();

    expect(await screen.findByText("$ 6.000,00")).toBeInTheDocument();
    expect(screen.getByText(/incluye/)).toBeInTheDocument();
  });

  it("shows a recoverable error when the dashboard query fails", async () => {
    h.getDashboard.mockRejectedValueOnce(new Error("boom"));

    renderPage();

    expect(await screen.findByText("No pudimos cargar el resumen.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });
});
