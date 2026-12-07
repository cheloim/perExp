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
});
