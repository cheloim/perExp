import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import InvestmentsPage from "./InvestmentsPage";
import {
  getCashBalances,
  getInvestments,
  getManualCashBalances,
  getSettings,
  getUsdRate,
  lookupSymbol,
  lookupSymbols,
} from "../api/client";
import type { Investment } from "../types";

vi.mock("../api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/client")>();
  return {
    ...actual,
    getInvestments: vi.fn(),
    getSettings: vi.fn(),
    getCashBalances: vi.fn(),
    getManualCashBalances: vi.fn(),
    lookupSymbols: vi.fn(),
    lookupSymbol: vi.fn(),
    getUsdRate: vi.fn(),
    createInvestment: vi.fn(),
    updateInvestment: vi.fn(),
    deleteInvestment: vi.fn(),
    syncIOL: vi.fn(),
    syncPPI: vi.fn(),
    refreshManualPrices: vi.fn(),
    putSetting: vi.fn(),
    deleteBrokerSettings: vi.fn(),
    getInvestmentHistory: vi.fn(),
  };
});

function investment(overrides: Partial<Investment>): Investment {
  return {
    id: 1,
    ticker: "GGAL",
    name: "Grupo Galicia",
    type: "Bono",
    broker: "InvertirOnline",
    quantity: 10,
    avg_cost: 10,
    current_price: 10,
    currency: "ARS",
    notes: "",
    updated_at: null,
    cost_basis: 100,
    current_value: 100,
    pnl: 0,
    pnl_pct: 0,
    user_name: "Ana",
    ...overrides,
  };
}

const INVESTMENTS: Investment[] = [
  investment({ id: 1, ticker: "GGAL", name: "Grupo Galicia", current_value: 100, pnl: 0 }),
  investment({
    id: 2,
    ticker: "AAPL",
    name: "Apple",
    type: "Acción",
    broker: "Portfolio Personal",
    quantity: 5,
    avg_cost: 20,
    current_price: 40,
    cost_basis: 100,
    current_value: 200,
    pnl: 100,
    pnl_pct: 100,
    user_name: "Beto",
  }),
];

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <InvestmentsPage />
    </QueryClientProvider>,
  );
}

async function waitForTable() {
  await screen.findByRole("table");
  await screen.findByText("GGAL");
}

function firstCellTexts() {
  return screen
    .getAllByRole("row")
    .slice(1)
    .map((row) => within(row).getAllByRole("cell")[0]?.textContent ?? "");
}

beforeEach(() => {
  vi.mocked(getInvestments).mockReset();
  vi.mocked(getSettings).mockReset();
  vi.mocked(getCashBalances).mockReset();
  vi.mocked(getManualCashBalances).mockReset();
  vi.mocked(lookupSymbols).mockReset();
  vi.mocked(lookupSymbol).mockReset();
  vi.mocked(getUsdRate).mockReset();

  vi.mocked(getInvestments).mockResolvedValue(INVESTMENTS);
  vi.mocked(getSettings).mockResolvedValue({
    iol_configured: "true",
    ppi_configured: "true",
  });
  vi.mocked(getCashBalances).mockResolvedValue({
    iol: { ars: 0, usd: 0, configured: false },
    ppi: { ars: 0, usd: 0, configured: false },
  });
  vi.mocked(getManualCashBalances).mockResolvedValue({});
  vi.mocked(lookupSymbols).mockResolvedValue({});
  vi.mocked(lookupSymbol).mockResolvedValue(null);
  vi.mocked(getUsdRate).mockResolvedValue({ rate: 1000, date: "2026-12-07", source: "test" });
});

describe("InvestmentsPage table headers", () => {
  it("sorts by current value and exposes aria-sort on the header", async () => {
    renderPage();
    await waitForTable();

    const valueHeader = screen.getByRole("columnheader", { name: "Valor actual" });
    expect(valueHeader).toHaveAttribute("aria-sort", "descending");
    expect(firstCellTexts()[0]).toContain("AAPL");

    fireEvent.click(within(valueHeader).getByRole("button", { name: "Valor actual" }));

    expect(valueHeader).toHaveAttribute("aria-sort", "ascending");
    expect(firstCellTexts()[0]).toContain("GGAL");

    fireEvent.click(within(valueHeader).getByRole("button", { name: "Valor actual" }));

    expect(valueHeader).toHaveAttribute("aria-sort", "descending");
    expect(firstCellTexts()[0]).toContain("AAPL");
  });

  it("moves aria-sort when another column becomes the sort field", async () => {
    renderPage();
    await waitForTable();

    const valueHeader = screen.getByRole("columnheader", { name: "Valor actual" });
    const nameHeader = screen.getByRole("columnheader", { name: "Activo" });

    fireEvent.click(within(nameHeader).getByRole("button", { name: "Activo" }));

    expect(nameHeader).toHaveAttribute("aria-sort", "descending");
    expect(valueHeader).toHaveAttribute("aria-sort", "none");
    expect(firstCellTexts()[0]).toContain("GGAL");
  });
});

describe("InvestmentsPage filters", () => {
  it("filters by person with a chip that exposes its pressed state", async () => {
    renderPage();
    await waitForTable();

    const ana = screen.getByRole("button", { name: "Ana" });
    expect(ana).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(ana);

    expect(ana).toHaveAttribute("aria-pressed", "true");
    expect(firstCellTexts()).toHaveLength(1);
    expect(firstCellTexts()[0]).toContain("GGAL");

    fireEvent.click(ana);

    expect(ana).toHaveAttribute("aria-pressed", "false");
    expect(firstCellTexts()).toHaveLength(2);
  });

  it("filters by investment type with a chip", async () => {
    renderPage();
    await waitForTable();

    const chips = screen.getAllByRole("button", { name: "Bono" });
    const typeChip = chips.find((chip) => chip.hasAttribute("aria-pressed"))!;
    fireEvent.click(typeChip);

    expect(typeChip).toHaveAttribute("aria-pressed", "true");
    expect(firstCellTexts()).toHaveLength(1);
    expect(firstCellTexts()[0]).toContain("GGAL");
  });
});

describe("InvestmentsPage portfolio summary", () => {
  it("summarizes both currency buckets without adding ARS and USD nominal amounts", async () => {
    renderPage();
    await waitForTable();

    const summary = screen.getByRole("region", { name: "Resumen de la cartera" });

    expect(within(summary).getByText("Valor ARS")).toBeInTheDocument();
    expect(within(summary).getByText("Valor USD")).toBeInTheDocument();
    expect(within(summary).getByText("P&L ARS")).toBeInTheDocument();
    expect(within(summary).getByText("P&L USD")).toBeInTheDocument();
    expect(within(summary).getByText("$ 300,00")).toBeInTheDocument();
    expect(within(summary).getByText("+$ 100,00")).toBeInTheDocument();
    expect(within(summary).getByText("+50.0%")).toBeInTheDocument();
    expect(within(summary).getByText("U$S 0,00")).toBeInTheDocument();
    expect(within(summary).getByText("+U$S 0,00")).toBeInTheDocument();
    expect(within(summary).getAllByText("2 posiciones")).toHaveLength(1);
  });

  it("renders each chart inside one card with a single title", async () => {
    renderPage();
    await waitForTable();

    expect(screen.getAllByRole("heading", { name: "Composición por tipo" })).toHaveLength(1);
    expect(screen.getAllByRole("heading", { name: "Por broker" })).toHaveLength(1);
    expect(screen.getByRole("article", { name: "Composición por tipo" })).toBeInTheDocument();
    expect(screen.getByRole("article", { name: "Por broker" })).toBeInTheDocument();
  });
});

describe("InvestmentsPage query states", () => {
  it("shows the error state and retries the investments query", async () => {
    vi.mocked(getInvestments).mockRejectedValue(new Error("network"));

    renderPage();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("No pudimos cargar las inversiones.");
    expect(screen.getByRole("heading", { name: "Inversiones" })).toBeInTheDocument();

    fireEvent.click(within(alert).getByRole("button", { name: "Reintentar" }));

    await waitFor(() => expect(getInvestments).toHaveBeenCalledTimes(2));
  });

  it("shows the empty state and opens the new-investment dialog from its action", async () => {
    vi.mocked(getInvestments).mockResolvedValue([]);

    renderPage();

    expect(await screen.findByText("Sin inversiones registradas")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Agregar tu primera inversión" }));

    expect(screen.getByRole("dialog", { name: "Nueva inversión" })).toBeInTheDocument();
  });

  it("shows a loading skeleton instead of the empty table", () => {
    vi.mocked(getInvestments).mockReturnValue(new Promise<Investment[]>(() => {}));

    renderPage();

    expect(screen.getByRole("heading", { name: "Inversiones" })).toBeInTheDocument();
    expect(screen.queryByText("Sin inversiones registradas")).not.toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByText("Valor total del portafolio")).not.toBeInTheDocument();
  });
});

describe("InvestmentsPage broker modals", () => {
  it("opens the new-investment form as a modal dialog and closes it with Escape", async () => {
    renderPage();
    await waitForTable();

    fireEvent.click(screen.getByRole("button", { name: /Nueva inversión/ }));

    const dialog = screen.getByRole("dialog", { name: "Nueva inversión" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog.contains(document.activeElement)).toBe(true);

    fireEvent.keyDown(document, { key: "Escape" });

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens broker settings as a modal dialog and exposes the delete actions", async () => {
    renderPage();
    await waitForTable();

    fireEvent.click(screen.getByRole("button", { name: /Config/ }));

    const dialog = screen.getByRole("dialog", { name: "Configuración de brokers" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(
      within(dialog).getByRole("button", { name: "Borrar credenciales de InvertirOnline" }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", { name: "Borrar credenciales de Portfolio Personal" }),
    ).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
