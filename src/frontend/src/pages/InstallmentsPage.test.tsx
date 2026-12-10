import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import InstallmentsPage from "./InstallmentsPage";

const h = vi.hoisted(() => ({
  getInstallmentsDashboard: vi.fn(),
  getInstallmentsMonthlyLoad: vi.fn(),
  getRecurringExpenses: vi.fn(),
}));

vi.mock("../api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/client")>();
  return {
    ...actual,
    getInstallmentsDashboard: h.getInstallmentsDashboard,
    getInstallmentsMonthlyLoad: h.getInstallmentsMonthlyLoad,
    getRecurringExpenses: h.getRecurringExpenses,
  };
});

vi.mock("../components/AutoDetectedBanner", () => ({
  default: () => null,
}));

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <InstallmentsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("InstallmentsPage query states", () => {
  it("shows an error with retry and refetches every page query", async () => {
    h.getInstallmentsDashboard.mockRejectedValue(new Error("network"));
    h.getInstallmentsMonthlyLoad.mockRejectedValue(new Error("network"));
    h.getRecurringExpenses.mockRejectedValue(new Error("network"));

    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No pudimos cargar los gastos programados.",
    );

    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));

    await waitFor(() => {
      expect(h.getInstallmentsDashboard).toHaveBeenCalledTimes(2);
      expect(h.getInstallmentsMonthlyLoad).toHaveBeenCalledTimes(2);
      expect(h.getRecurringExpenses).toHaveBeenCalledTimes(2);
    });
  });

  it("distinguishes an empty result from loading and error", async () => {
    h.getInstallmentsDashboard.mockResolvedValue([]);
    h.getInstallmentsMonthlyLoad.mockResolvedValue([]);
    h.getRecurringExpenses.mockResolvedValue([]);

    renderPage();

    expect(await screen.findByText("Sin gastos programados")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("summarises the load and renders one chart per question", async () => {
    h.getInstallmentsDashboard.mockResolvedValue([
      {
        installment_group_id: "group-1",
        description: "Notebook",
        installment_total: 12,
        installments_paid: 4,
        remaining_installments: 8,
        total_amount: 720_000,
        installment_amount: 60_000,
        next_date: "2026-12-22",
        next_dates: ["2026-12-22"],
        category_id: 1,
        category_name: "Tecnología",
        category_color: "#3584e4",
        bank: "Galicia",
        person: "Chelo",
        currency: "ARS",
        card: "Visa",
        card_id: 1,
      },
    ]);
    h.getInstallmentsMonthlyLoad.mockResolvedValue([
      {
        month: "2026-11",
        total: 50_000,
        by_currency: { ARS: 50_000 },
        count: 1,
        is_past: true,
        is_current: false,
      },
      {
        month: "2026-12",
        total: 60_000,
        by_currency: { ARS: 60_000 },
        count: 1,
        is_past: false,
        is_current: true,
      },
    ]);
    h.getRecurringExpenses.mockResolvedValue([
      {
        id: 21,
        merchant_key: "Spotify",
        description: "Spotify",
        amount: 4_500,
        currency: "ARS",
        frequency: "monthly",
        next_charge_date: "2026-12-10",
        alert_days_before: 3,
        is_active: true,
        source: "manual",
        created_at: "2026-01-01T00:00:00Z",
      },
    ]);

    renderPage();

    expect(
      await screen.findByRole("region", { name: "Resumen de pagos programados" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Carga mensual" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Por categoría" })).toBeInTheDocument();
    expect(screen.queryByText("Tendencia mensual")).not.toBeInTheDocument();
  });
});
