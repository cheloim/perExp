import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import QuickBudget from "./QuickBudget";

const h = vi.hoisted(() => ({
  getBudgetGroups: vi.fn(),
  getBudgetSummary: vi.fn(),
}));

vi.mock("../../api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api/client")>();
  return {
    ...actual,
    getBudgetGroups: h.getBudgetGroups,
    getBudgetSummary: h.getBudgetSummary,
  };
});

function summary(currency: "ARS" | "USD" = "ARS") {
  return {
    month: "2026-12",
    currency,
    total_budget: 1000,
    total_spent: 10,
    total_percentage: 1,
    categories: [],
    trend_6m: [],
  };
}

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <QuickBudget />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  h.getBudgetGroups.mockResolvedValue([]);
  h.getBudgetSummary.mockResolvedValue(summary());
});

describe("QuickBudget", () => {
  it("uses the platform vocabulary: Promedio diario and projection", async () => {
    renderPage();

    expect(await screen.findByText("PROMEDIO DIARIO")).toBeInTheDocument();
    expect(screen.getByText("vas bien")).toBeInTheDocument();
    expect(screen.getByText(/Proyección/)).toBeInTheDocument();
    expect(screen.queryByText("RITMO DIARIO")).not.toBeInTheDocument();
    expect(screen.queryByText("dentro de banda")).not.toBeInTheDocument();
  });

  it("formats amounts with the currency returned by the API", async () => {
    h.getBudgetSummary.mockResolvedValue(summary("USD"));

    renderPage();

    expect(await screen.findByText("PROMEDIO DIARIO")).toBeInTheDocument();
    expect(screen.getAllByText(/U\$S/).length).toBeGreaterThan(0);
  });

  it("shows a recoverable error when the budget query fails", async () => {
    h.getBudgetSummary.mockRejectedValueOnce(new Error("boom"));

    renderPage();

    expect(await screen.findByText("No pudimos cargar el presupuesto.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });
});
