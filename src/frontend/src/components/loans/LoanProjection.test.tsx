import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { LoanPrepaymentPreview } from "../../types/loans";
import LoanProjection from "./LoanProjection";
import { makeLoan, makeSchedule, makeUvaLoan } from "./loanFixtures";

const h = vi.hoisted(() => ({
  previewPrepayment: vi.fn(),
}));

vi.mock("../../api/loans", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api/loans")>();
  return { ...actual, previewPrepayment: h.previewPrepayment };
});

function renderProjection(ui: ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

function previewFor(loan: ReturnType<typeof makeLoan>): LoanPrepaymentPreview {
  return {
    date: "2026-02-01",
    amount: 1_000_000,
    amount_ars: 1_000_000,
    fee: 36_300,
    unit: "ARS",
    new_balance: 9_000_000,
    installments: makeSchedule(loan).installments,
  };
}

describe("LoanProjection", () => {
  it("uses the real schedule and calculates a one-time advance scenario", async () => {
    const loan = makeLoan();
    const schedule = makeSchedule(loan);
    h.previewPrepayment.mockResolvedValue(previewFor(loan));

    renderProjection(<LoanProjection loan={loan} schedule={schedule} />);

    expect(screen.getByRole("img", { name: /Evolución del saldo/ })).toBeInTheDocument();
    expect(screen.getByText("Flujo normal")).toBeInTheDocument();
    expect(screen.queryByText("Adelanto mensual")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Monto del adelanto/), {
      target: { value: "1000000" },
    });
    fireEvent.change(screen.getByLabelText(/Fecha del adelanto/), {
      target: { value: "01/02/2026" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Calcular escenario" }));

    await waitFor(() =>
      expect(h.previewPrepayment).toHaveBeenCalledWith(1, {
        amount: 1_000_000,
        unit: "ARS",
        date: "2026-02-01",
        strategy: "reduce_installment",
      }),
    );
    await screen.findByText("Escenario con adelanto");
    expect(screen.getByText("Ahorro de intereses")).toBeInTheDocument();
    expect(screen.getByText("Saldo después")).toBeInTheDocument();
    expect(screen.getByText(/Comisión estimada/)).toBeInTheDocument();
  });

  it("keeps UVA projections in UVAs", () => {
    const loan = makeUvaLoan();
    renderProjection(<LoanProjection loan={loan} schedule={makeSchedule(loan)} />);

    expect(screen.getByText("Saldo (UVA)")).toBeInTheDocument();
    expect(screen.getByLabelText(/Monto del adelanto \(UVA\)/)).toBeInTheDocument();
  });

  it("asks for the real schedule when it is not available", () => {
    renderProjection(<LoanProjection loan={makeLoan()} />);

    expect(screen.getByText(/Necesitamos el cronograma real/)).toBeInTheDocument();
  });
});
