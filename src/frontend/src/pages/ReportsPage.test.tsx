import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import ReportsPage from "./ReportsPage";

const h = vi.hoisted(() => ({
  getMonthlyReports: vi.fn(),
  generateMonthlyReport: vi.fn(),
  downloadMonthlyReportHtml: vi.fn(),
}));

vi.mock("../api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/client")>();
  return {
    ...actual,
    getMonthlyReports: h.getMonthlyReports,
    generateMonthlyReport: h.generateMonthlyReport,
    downloadMonthlyReportHtml: h.downloadMonthlyReportHtml,
  };
});

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ReportsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return client;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ReportsPage", () => {
  it("shows a failed month and lets the user retry it", async () => {
    h.getMonthlyReports.mockResolvedValue({
      reports: [
        {
          month: "2026-09",
          status: "FAILED",
          total_expenses: null,
          generated_at: null,
          error_message: "cannot import name MONTHS_ES",
        },
      ],
    });
    h.generateMonthlyReport.mockResolvedValue({ month: "2026-09", status: "PENDING" });

    renderPage();

    expect(await screen.findByText("Septiembre 2026")).toBeInTheDocument();
    expect(screen.getByText("No se pudo generar")).toBeInTheDocument();
    expect(screen.getByText(/cannot import name MONTHS_ES/)).toBeInTheDocument();

    fireEvent.click(screen.getByText("Reintentar"));

    await waitFor(() => expect(h.generateMonthlyReport).toHaveBeenCalled());
    expect(h.generateMonthlyReport.mock.calls[0]?.[0]).toBe("2026-09");
  });

  it("does not show the empty state when the request fails", async () => {
    h.getMonthlyReports.mockRejectedValue(new Error("network"));

    renderPage();

    expect(
      await screen.findByText(
        "No pudimos cargar tus reportes. Revisá tu conexión y volvé a intentar.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText("Todavía no hay reportes")).not.toBeInTheDocument();
  });

  it("downloads a ready report", async () => {
    h.getMonthlyReports.mockResolvedValue({
      reports: [
        {
          month: "2026-08",
          status: "READY",
          total_expenses: 123456,
          generated_at: "2026-09-01T03:00:00Z",
        },
      ],
    });
    h.downloadMonthlyReportHtml.mockResolvedValue(undefined);

    renderPage();

    expect(await screen.findByText("Agosto 2026")).toBeInTheDocument();
    expect(screen.getByText("Listo")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Descargar HTML" }));

    expect(h.downloadMonthlyReportHtml).toHaveBeenCalledWith("2026-08");
  });
});
