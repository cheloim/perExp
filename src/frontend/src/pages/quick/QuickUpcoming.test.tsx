import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import QuickUpcoming from "./QuickUpcoming";

const h = vi.hoisted(() => ({
  getScheduledSummary: vi.fn(),
  getRecurringExpenses: vi.fn(),
}));

vi.mock("../../api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api/client")>();
  return {
    ...actual,
    getScheduledSummary: h.getScheduledSummary,
    getRecurringExpenses: h.getRecurringExpenses,
  };
});

function localKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")}`;
}

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <QuickUpcoming />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("QuickUpcoming", () => {
  it("excludes no-date recurring items from the total and shows them apart", async () => {
    const today = new Date();
    const soon = new Date(today);
    soon.setDate(soon.getDate() + 5);
    const far = new Date(today);
    far.setDate(far.getDate() + 45);

    h.getScheduledSummary.mockResolvedValue({
      installments: [],
      manual: [
        {
          description: "Alquiler",
          amount: 1000,
          currency: "ARS",
          scheduled_date: localKey(today),
          card: "",
        },
      ],
    });
    h.getRecurringExpenses.mockResolvedValue([
      {
        id: 1,
        description: "Netflix",
        amount: 500,
        currency: "ARS",
        frequency: "monthly",
        next_charge_date: localKey(soon),
      },
      {
        id: 2,
        description: "iCloud",
        amount: 9999,
        currency: "ARS",
        frequency: "monthly",
        next_charge_date: null,
      },
      {
        id: 3,
        description: "Fondo anual",
        amount: 7777,
        currency: "ARS",
        frequency: "yearly",
        next_charge_date: localKey(far),
      },
    ]);

    renderPage();

    expect(await screen.findByText("Sin fecha")).toBeInTheDocument();
    expect(screen.getByText("iCloud")).toBeInTheDocument();
    expect(screen.getByText("No suma al total")).toBeInTheDocument();
    expect(screen.queryByText("Fondo anual")).not.toBeInTheDocument();

    const totalCard = screen.getByText("Total 30 días").parentElement;
    expect(totalCard).toHaveTextContent(/1\.500/);
    expect(totalCard).not.toHaveTextContent(/9\.999/);
    expect(totalCard).not.toHaveTextContent(/7\.777/);

    const countCard = screen.getByText("Pagos").parentElement;
    expect(countCard).toHaveTextContent("2");
  });
});
