import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import Dashboard from "./Dashboard";
import type { DashboardSummary, Expense } from "../types";

const h = vi.hoisted(() => ({
  getDashboard: vi.fn(),
  getTagSummary: vi.fn(),
  getExpenses: vi.fn(),
  getScheduledSummary: vi.fn(),
  getMyGroup: vi.fn(),
  createExpense: vi.fn(),
  updateExpense: vi.fn(),
  getCategories: vi.fn(),
  getTags: vi.fn(),
  getCreditCardPasivos: vi.fn(),
  getInstallmentsMonthlyLoad: vi.fn(),
  getTopMerchants: vi.fn(),
  getUncategorizedCount: vi.fn(),
  getMe: vi.fn(),
}));

vi.mock("../api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/client")>();
  return {
    ...actual,
    getDashboard: h.getDashboard,
    getTagSummary: h.getTagSummary,
    getExpenses: h.getExpenses,
    getScheduledSummary: h.getScheduledSummary,
    getMyGroup: h.getMyGroup,
    createExpense: h.createExpense,
    updateExpense: h.updateExpense,
    getCategories: h.getCategories,
    getTags: h.getTags,
    getCreditCardPasivos: h.getCreditCardPasivos,
    getInstallmentsMonthlyLoad: h.getInstallmentsMonthlyLoad,
    getTopMerchants: h.getTopMerchants,
    getUncategorizedCount: h.getUncategorizedCount,
    getMe: h.getMe,
  };
});

const SUMMARY: DashboardSummary = {
  total_expenses: 3,
  total_amount: 5000,
  total_by_account: 3000,
  previous_total: 4500,
  previous_mtd_total: 4500,
  is_current_month: true,
  mtd_cutoff_day: 8,
  by_category: [
    {
      category_id: 1,
      category_name: "Comida",
      category_color: "#ff0000",
      total: 3000,
      count: 2,
      previous_total: 2000,
      previous_mtd_total: 2000,
    },
    {
      category_id: 2,
      category_name: "Transporte",
      category_color: "#00ff00",
      total: 2000,
      count: 1,
      previous_total: 2500,
      previous_mtd_total: 2500,
    },
  ],
  by_income: [],
  by_period: [],
  by_currency: [
    {
      currency: "ARS",
      total: 5000,
      count: 3,
      previous_total: 4500,
      previous_mtd_total: 4500,
    },
  ],
  by_card: [],
  recent_expenses: [],
  trend_data: {
    history: [
      { month: "2026-10", total: 4500, count: 3 },
      { month: "2026-11", total: 5000, count: 3 },
    ],
    future_installments: {},
  },
};

function todayDMY(): string {
  const today = new Date();
  return `${String(today.getDate()).padStart(2, "0")}-${String(today.getMonth() + 1).padStart(
    2,
    "0",
  )}-${today.getFullYear()}`;
}

function expense(overrides: Partial<Expense> & Pick<Expense, "id" | "description">): Expense {
  return {
    date: todayDMY(),
    amount: 1500,
    currency: "ARS",
    category_id: 1,
    category_name: "Comida",
    category_color: "#ff0000",
    card: "",
    bank: "",
    person: "",
    notes: "",
    tags: [],
    ...overrides,
  };
}

const EXPENSES = [
  expense({ id: 1, description: "Súper" }),
  expense({
    id: 2,
    description: "Uber",
    category_id: 2,
    category_name: "Transporte",
    category_color: "#00ff00",
  }),
];

function mockBaseData() {
  h.getDashboard.mockResolvedValue(SUMMARY);
  h.getTagSummary.mockResolvedValue([
    {
      tag_id: 1,
      tag_name: "Visa",
      tag_color: "#111111",
      group_name: "cuenta",
      total_amount: 5000,
      count: 3,
      currency: "ARS",
      last_used: null,
      monthly: [{ month: "2026-11", total: 5000 }],
    },
  ]);
  h.getExpenses.mockResolvedValue(EXPENSES);
  h.getScheduledSummary.mockResolvedValue({ installments: [], manual: [] });
  h.getMyGroup.mockResolvedValue(null);
  h.getCategories.mockResolvedValue([]);
  h.getTags.mockResolvedValue([]);
  h.getCreditCardPasivos.mockResolvedValue({ count: 0, pasivos: [] });
  h.getInstallmentsMonthlyLoad.mockResolvedValue([
    {
      month: "2026-11",
      total: 1200,
      by_currency: { ARS: 1200, USD: 0 },
      count: 2,
      is_past: false,
      is_current: true,
    },
  ]);
  h.getTopMerchants.mockResolvedValue([
    {
      description: "Coto",
      total_amount: 1800,
      currency: "ARS",
      count: 2,
      category_name: "Comida",
      category_color: "#ff0000",
    },
  ]);
  h.getUncategorizedCount.mockResolvedValue({ count: 2 });
  h.getMe.mockResolvedValue(null);
}

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/?month=2026-11"]}>
        <Dashboard />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return client;
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
});

describe("Dashboard", () => {
  it("renders one page header and one summary bar with the existing links", async () => {
    mockBaseData();
    renderPage();

    expect(await screen.findByRole("heading", { level: 1, name: "Dashboard" })).toBeInTheDocument();
    const summary = screen.getByRole("region", { name: "Resumen del mes" });
    expect(summary).toHaveTextContent("Total gastado");
    expect(summary).toHaveTextContent("Deuda tarjetas");
    expect(summary).toHaveTextContent("Cuotas este mes");
    expect(summary).toHaveTextContent("vs mismo día mes ant.");

    expect(screen.getByRole("link", { name: /Total gastado/ })).toHaveAttribute(
      "href",
      "/expenses?month=2026-11",
    );
    expect(screen.getByRole("link", { name: /Deuda tarjetas/ })).toHaveAttribute(
      "href",
      "/expenses?card_type=credito&month=2026-11",
    );
    expect(screen.getByRole("link", { name: /Cuotas este mes/ })).toHaveAttribute(
      "href",
      "/expenses?installment=1&date_from=2026-11-01&date_to=2026-11-30",
    );
    expect(await screen.findByRole("link", { name: /2 sin categoría/ })).toHaveAttribute(
      "href",
      "/expenses?uncategorized=1&month=2026-11",
    );

    for (const title of [
      "Evolución del gasto",
      "Gastos por categoría",
      "Medios de pago",
      "Top comercios",
    ]) {
      expect(screen.getAllByRole("heading", { name: title })).toHaveLength(1);
    }
    expect(screen.getAllByRole("heading", { name: "Transacciones" })).toHaveLength(1);
  });

  it("keeps the category selection filtering the transactions", async () => {
    mockBaseData();
    renderPage();

    expect(await screen.findByText("SÚPER")).toBeInTheDocument();
    expect(screen.getByText("UBER")).toBeInTheDocument();

    const categoryButton = screen
      .getAllByRole("button", { name: /Comida/ })
      .find((button) => button.hasAttribute("aria-pressed"));
    expect(categoryButton).toBeDefined();
    fireEvent.click(categoryButton!);

    expect(categoryButton).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("SÚPER")).toBeInTheDocument();
    expect(screen.queryByText("UBER")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Comida ✕/ })).toBeInTheDocument();
  });

  it("does not render zero KPIs while the summary is loading", () => {
    mockBaseData();
    h.getDashboard.mockReturnValue(new Promise(() => {}));
    renderPage();

    expect(screen.getByLabelText("Cargando Dashboard")).toBeInTheDocument();
    expect(screen.queryByText("$ 0,00")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Dashboard" })).not.toBeInTheDocument();
  });
});
