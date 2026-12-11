import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import ReportDetailPage from "./ReportDetailPage";
import type { MonthlyReportData } from "../types/reports";

const h = vi.hoisted(() => ({
  getMonthlyReportDetail: vi.fn(),
  downloadMonthlyReportHtml: vi.fn(),
  fetchMonthlyReportHtml: vi.fn(),
}));

vi.mock("../api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/client")>();
  return {
    ...actual,
    getMonthlyReportDetail: h.getMonthlyReportDetail,
    downloadMonthlyReportHtml: h.downloadMonthlyReportHtml,
    fetchMonthlyReportHtml: h.fetchMonthlyReportHtml,
  };
});

function reportData(overrides: Partial<MonthlyReportData> = {}): MonthlyReportData {
  return {
    version: 2,
    month: "2026-11",
    generated_at: "2026-12-10T12:00:00",
    total_expenses: 1_284_500,
    total_income: 1_950_000,
    savings_rate: 34.1,
    expense_count: 42,
    mom_change: -8.4,
    previous_total: 1_402_000,
    trend_history: [
      { month: "2026-10", expenses: 1_402_000, income: 1_950_000 },
      { month: "2026-11", expenses: 1_284_500, income: 1_950_000 },
    ],
    all_categories: [
      { name: "Supermercado", total: 342_800, count: 8, color: "#1c71d8" },
      { name: "Ocio", total: 142_900, count: 5, color: "#e01b24" },
    ],
    analysis: {
      resume: "Noviembre cerró 8,4% abajo de octubre.",
      highlights: ["Transporte bajó"],
      concern: "Ocio pasó el presupuesto.",
      tip: "Reservá la cuota del notebook.",
    },
    novelty: {
      kind: "budget_cross_100",
      message: "Ocio pasó el presupuesto por primera vez en 3 meses.",
      severity: 3,
    },
    signals: [{ kind: "budget_cross_100", message: "Ocio pasó el presupuesto.", severity: 3 }],
    compare_3m: [
      {
        name: "Supermercado",
        current: 342_800,
        average: 318_000,
        delta: 24_800,
        delta_pct: 7.8,
        trend: "up",
      },
    ],
    next_month: {
      month: "2026-12",
      events: [
        {
          date: "2026-12-08",
          name: "Día de la Inmaculada",
          kind: "holiday",
          note: "Feriado",
          weight: 1,
        },
      ],
      suggested_reserve: 150_000,
      suggested_reserve_display: "$ 150.000,00",
    },
    future_by_month: [{ month: "2026-12", total: 412_300, count: 23 }],
    future_installments: [{ date: "10/12/2026", description: "Notebook", amount: 118_000 }],
    future_installments_count: 23,
    future_installments_total: 386_400,
    budgets: [
      {
        category_name: "Ocio",
        budget_amount: 120_000,
        spent: 142_900,
        percentage: 119.1,
        status: "exceeded",
      },
    ],
    budget_summary: { total_budget: 1_590_000, total_spent: 1_284_000, total_percentage: 81 },
    credits: {
      active_count: 1,
      total_debt: 3_700_000,
      total_debt_display: "$ 3.700.000,00",
      pending_installments: 16,
      next_payment: 309_800,
      next_payment_display: "$ 309.800,00",
      next_due_date: "2026-01-05",
      loans: [
        {
          loan_id: 1,
          type: "Hipotecario",
          entity: "Banco Nación",
          unit: "ARS",
          balance: "$ 3.700.000,00",
          balance_ars: "$ 3.700.000,00",
          balance_ars_raw: 3_700_000,
          balance_raw: 3_700_000,
          payment: "$ 309.800,00",
          payment_ars: "$ 309.800,00",
          payment_ars_raw: 309_800,
          payment_raw: 309_800,
          next_due_date: "05/01/2027",
          next_due_iso: "2027-01-05",
          term_total: 24,
          paid_installments: 6,
          remaining_installments: 16,
          annulled_installments: 2,
          paid_this_month: "$ 0,00",
          paid_this_month_raw: 0,
        },
      ],
      prepayments: [
        {
          loan_id: 1,
          loan_type: "Hipotecario",
          entity: "Banco Nación",
          unit: "ARS",
          date: "03/12/2026",
          amount: "$ 500.000,00",
          amount_ars: "$ 500.000,00",
          fee: "$ 0,00",
          strategy: "reduce_term",
          impact: {
            balance_before: 4_200_000,
            balance_after: 3_700_000,
            payment_before: 309_800,
            payment_after: 309_800,
            next_interest_before: 133_000,
            next_interest_after: 117_200,
            interest_saved_next_period: 15_800,
            remaining_installments_before: 18,
            remaining_installments_after: 16,
            total_interest_saved: 352_000,
          },
        },
      ],
    },
    ...overrides,
  };
}

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/reports/2026-11"]}>
        <Routes>
          <Route path="/reports/:month" element={<ReportDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ReportDetailPage", () => {
  it("renders the summary, novelty and credits tab", async () => {
    h.getMonthlyReportDetail.mockResolvedValue(reportData());
    renderPage();

    expect(await screen.findByText(/Reporte de noviembre/i)).toBeInTheDocument();
    expect(screen.getByText(/Ocio pasó el presupuesto por primera vez/)).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Resumen/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Créditos/ }));

    expect(screen.getByText("Impacto del último adelanto")).toBeInTheDocument();
    expect(screen.getByText("Avance del crédito")).toBeInTheDocument();
    expect(screen.getByText("Reducir plazo")).toBeInTheDocument();
  });

  it("hides the credits tab when the report has no active credits", async () => {
    h.getMonthlyReportDetail.mockResolvedValue(
      reportData({
        credits: {
          active_count: 0,
          total_debt: 0,
          total_debt_display: "$ 0,00",
          pending_installments: 0,
          next_payment: 0,
          next_payment_display: "$ 0,00",
          next_due_date: null,
          loans: [],
          prepayments: [],
        },
      }),
    );
    renderPage();

    expect(await screen.findByText(/Reporte de noviembre/i)).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /Créditos/ })).not.toBeInTheDocument();
  });

  it("downloads the HTML export", async () => {
    h.getMonthlyReportDetail.mockResolvedValue(reportData());
    h.downloadMonthlyReportHtml.mockResolvedValue(undefined);
    renderPage();

    await screen.findByText(/Reporte de noviembre/i);
    fireEvent.click(screen.getByRole("button", { name: "Descargar HTML" }));

    await waitFor(() => expect(h.downloadMonthlyReportHtml).toHaveBeenCalledWith("2026-11"));
  });
});
