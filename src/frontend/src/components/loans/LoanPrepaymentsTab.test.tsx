import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { LoanPrepayment } from "../../types/loans";
import LoanPrepaymentsTab from "./LoanPrepaymentsTab";
import { makeLoan } from "./loanFixtures";

function makePrepayment(overrides: Partial<LoanPrepayment> = {}): LoanPrepayment {
  return {
    id: 1,
    loan_id: 1,
    date: "2026-01-05",
    amount: 500_000,
    amount_ars: 500_000,
    fee: 18_150,
    strategy: "reduce_installment",
    notes: "",
    created_at: "2026-01-05T12:00:00",
    ...overrides,
  };
}

describe("LoanPrepaymentsTab", () => {
  it("lists advances and opens the detail with the total disbursed", () => {
    render(
      <LoanPrepaymentsTab
        loan={makeLoan()}
        prepayments={[makePrepayment()]}
        isLoading={false}
        isError={false}
        onRetry={vi.fn()}
        onRegister={vi.fn()}
      />,
    );

    expect(screen.getByText("05/01/2026")).toBeInTheDocument();
    expect(screen.getAllByText("$ 500.000,00").length).toBeGreaterThan(0);
    expect(screen.getAllByText("$ 18.150,00").length).toBeGreaterThan(0);

    fireEvent.click(
      screen.getByRole("button", { name: "Ver detalle del adelanto del 05/01/2026" }),
    );

    const dialog = screen.getByRole("dialog", { name: "Adelanto del 05/01/2026" });
    expect(within(dialog).getByText("Total desembolsado")).toBeInTheDocument();
    expect(within(dialog).getAllByText("$ 518.150,00").length).toBeGreaterThan(0);
    expect(within(dialog).getByText("Reducir cuota")).toBeInTheDocument();
  });

  it("labels a reduce-term advance", () => {
    render(
      <LoanPrepaymentsTab
        loan={makeLoan()}
        prepayments={[makePrepayment({ strategy: "reduce_term" })]}
        isLoading={false}
        isError={false}
        onRetry={vi.fn()}
        onRegister={vi.fn()}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Ver detalle del adelanto del 05/01/2026" }),
    );
    const dialog = screen.getByRole("dialog", { name: "Adelanto del 05/01/2026" });
    expect(within(dialog).getByText("Reducir plazo")).toBeInTheDocument();
  });

  it("shows the empty state and opens the register action", () => {
    const onRegister = vi.fn();
    render(
      <LoanPrepaymentsTab
        loan={makeLoan()}
        prepayments={[]}
        isLoading={false}
        isError={false}
        onRetry={vi.fn()}
        onRegister={onRegister}
      />,
    );

    expect(screen.getByText("Sin adelantos registrados")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Registrar adelanto" }));
    expect(onRegister).toHaveBeenCalled();
  });

  it("shows the ARS equivalent for a UVA advance", () => {
    render(
      <LoanPrepaymentsTab
        loan={makeLoan({ unit: "UVA" })}
        prepayments={[
          makePrepayment({
            amount: 3_500,
            amount_ars: 7_000_000,
            fee: 254_100,
          }),
        ]}
        isLoading={false}
        isError={false}
        onRetry={vi.fn()}
        onRegister={vi.fn()}
      />,
    );

    expect(screen.getByText("$ 7.000.000,00")).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Ver detalle del adelanto del 05/01/2026" }),
    );
    const dialog = screen.getByRole("dialog", { name: "Adelanto del 05/01/2026" });
    expect(within(dialog).getByText("Equivalente en ARS")).toBeInTheDocument();
    expect(within(dialog).getAllByText("$ 7.000.000,00").length).toBeGreaterThan(0);
  });
});
